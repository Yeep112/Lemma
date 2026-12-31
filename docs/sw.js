/* Lemma 離線快取（只給手機／瀏覽器版；電腦版不用）。
 * 第一次打開時把畫面需要的檔都存起來，之後沒有網路也打得開。資料不在這裡：書、筆記在 IndexedDB（store.js）。
 * 版本號和 release.json、version.js 一樣（tests/test_repo.py 會檢查）；換版本 = 換一個快取、舊的刪掉。 */
"use strict";
var VERSION = "0.1.0";
var CACHE = "lemma-" + VERSION;
var FILES = [
  "./", "index.html", "style.css", "version.js", "spec.js", "terms.js", "core.js", "check.js", "art.js", "store.js", "sync.js", "qr.js", "demo.js", "ui.js", "read.js", "topic.js", "digit.js", "plot.js", "app.js", "pdf.mjs", "manifest.webmanifest",
  "icons/favicon.png", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"
];
// 別人的程式庫和字型：放在自己的快取、照它們的版本編號，Lemma 換版本時不用重新下載（約 4 MB）。
var VENDOR_CACHE = "lemma-vendor-pdfjs-6.5.438-katex-0.19.6";
var VENDOR = [
  "vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs", "vendor/katex/katex.min.js", "vendor/katex/katex.min.css", "fonts/tallomi-round.woff",
  "vendor/katex/fonts/KaTeX_Main-Regular.woff2", "vendor/katex/fonts/KaTeX_Main-Bold.woff2", "vendor/katex/fonts/KaTeX_Main-Italic.woff2", "vendor/katex/fonts/KaTeX_Math-Italic.woff2", "vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2",
  "vendor/katex/fonts/KaTeX_AMS-Regular.woff2", "vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2", "vendor/katex/fonts/KaTeX_Script-Regular.woff2", "vendor/katex/fonts/KaTeX_Size1-Regular.woff2", "vendor/katex/fonts/KaTeX_Size2-Regular.woff2", "vendor/katex/fonts/KaTeX_Size3-Regular.woff2", "vendor/katex/fonts/KaTeX_Size4-Regular.woff2"
];

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(FILES.map(function (f) { return new Request(f, { cache: "reload" }); }));
  }).then(function () {
    return caches.open(VENDOR_CACHE).then(function (cache) {          // 已經有的就不再下載
      return Promise.all(VENDOR.map(function (f) { return cache.match(f).then(function (hit) { return hit || cache.add(new Request(f, { cache: "reload" })); }); }));
    });
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf("lemma-") === 0 && k !== CACHE && k !== VENDOR_CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (event) {
  var req = event.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.indexOf("/sync/") >= 0 || /\.pdf$/.test(url.pathname)) return;
  event.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req.mode === "navigate" ? "index.html" : req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return caches.open(VENDOR_CACHE).then(function (vc) {
        return vc.match(req, { ignoreSearch: true }).then(function (v) {
          if (v) return v;
          return fetch(req).then(function (r) {                       // 中文書的對照表、掃描書的解碼器、少用的公式字型：用到才拿，拿過就留著
            if (r.ok && r.status === 200 && url.pathname.indexOf("/vendor/") >= 0) vc.put(req, r.clone());
            return r;
          });
        });
      });
    });
  }));
});
