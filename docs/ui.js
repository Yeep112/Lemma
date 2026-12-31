/* Lemma — 畫面共用的小工具：做元素、顯示公式、小視窗、下面的提示。字一律當純文字放進去，不把文字當成網頁。 */
(function (root) {
  "use strict";
  var doc = root.document, S = root.LemmaStore, C = root.LemmaCore, A = root.LemmaArt, U = {};

  U.h = function h(tag, at) {
    var el = doc.createElement(tag);
    Object.keys(at || {}).forEach(function (k) {
      var v = at[k];
      if (v === undefined || v === null || v === false) return;
      if (k === "on") Object.keys(v).forEach(function (n) { el.addEventListener(n, v[n]); });
      else if (k === "click") el.addEventListener("click", v);
      else if (k === "value" || k === "checked" || k === "disabled" || k === "selected" || k === "hidden") el[k] = v;
      else if (k === "css") Object.keys(v).forEach(function (n) { el.style.setProperty(n, v[n]); });
      else el.setAttribute(k, v === true ? "" : v);
    });
    if (tag === "button" && !(at && at.type)) el.type = "button";
    if (tag === "textarea" || tag === "input") { el.setAttribute("spellcheck", "false"); el.setAttribute("writingsuggestions", "false"); }
    U.add(el, [].slice.call(arguments, 2));
    return el;
  };
  U.add = function (el, kids) { kids.forEach(function (k) { if (Array.isArray(k)) U.add(el, k); else if (k !== null && k !== undefined && k !== false && k !== "") el.appendChild(typeof k === "object" ? k : doc.createTextNode(String(k))); }); return el; };
  U.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  var h = U.h;
  U.btn = function (label, click, cls, more) { return h("button", Object.assign({ "class": "btn" + (cls ? " " + cls : ""), click: click }, more || {}), label); };

  // ------------------------------------------------------------ 公式
  /** LaTeX → 元素。寫錯的就照原文顯示，不會讓畫面壞掉。trust 關著：公式裡不能放連結、圖片、樣式。 */
  U.tex = function (tex, block) {
    var el = h(block ? "div" : "span", { "class": block ? "math" : "" });
    if (block) U.fade(el);
    try { root.katex.render(tex, el, { displayMode: !!block, throwOnError: true, trust: false, strict: "ignore", maxSize: 20, maxExpand: 500 }); } catch (e) { U.clear(el); el.appendChild(h("code", {}, tex)); el.title = "這條公式的寫法讀不懂，照原文顯示"; }
    return el;
  };
  U.text = function (text, cls) {
    var list = C.pieces(text), out = [];
    list.forEach(function (p, i) {                              // 公式後面的標點跟著公式走，不會跑到下一行的開頭
      if (!p.m) { out.push(p.t); return; }
      var el = U.tex(p.m, p.d), next = list[i + 1], m = !p.d && next && next.t && /^[，。、；：！？）」』,.;:!?)]+/.exec(next.t);
      if (m) { next = list[i + 1] = { t: next.t.slice(m[0].length) }; out.push(h("span", { css: { "white-space": "nowrap" } }, el, m[0])); } else out.push(el);
    });
    return h("div", { "class": "words" + (cls ? " " + cls : "") }, out);
  };
  U.lines = function (list) { return h("ul", { "class": "lines" }, list.map(function (x) { return h("li", {}, U.text(x)); })); };

  /** 放不下、要左右滑的東西：還有內容的那一邊淡出（data-edge 是 l、r），看得出可以滑。 */
  var watch = root.ResizeObserver ? new root.ResizeObserver(function (list) { list.forEach(function (x) { if (x.target.isConnected) edge(x.target); else watch.unobserve(x.target); }); }) : null;
  function edge(el) { var more = el.scrollWidth - el.clientWidth, at = (el.scrollLeft > 4 ? "l" : "") + (more > 2 && el.scrollLeft < more - 4 ? " r" : ""); if (at.trim()) el.dataset.edge = at.trim(); else delete el.dataset.edge; }
  U.fade = function (el) { if (watch) { watch.observe(el); el.addEventListener("scroll", function () { edge(el); }, { passive: true }); } return el; };
  /** 只能選一個的：連在一起的按鈕。list：[[值, 字]] */
  U.seg = function (label, list, now, pick, key) { return h("div", { "class": "seg", role: "group", "aria-label": label }, list.map(function (o) { var at = { "aria-pressed": String(o[0] === now), click: function () { pick(o[0]); } }; if (key) at["data-" + key] = o[0]; return h("button", at, o[1]); })); };

  // ------------------------------------------------------------ 圖
  U.pic = function (id, alt, cls) {
    var img = h("img", { "class": cls || "shot", alt: alt || "", decoding: "async" });
    S.pic(id).then(function (u) { img.src = u; }, function (e) { img.alt = e.message; });
    return img;
  };
  /** 說話的角色：自己放的圖，沒有就用那一科的小角色。 */
  U.who = function (subject, mood) { var mine = S.pref("face", ""); return h("div", { "class": "who" }, mine ? U.pic(mine, "", "mine") : A.face(subject, mood)); };
  U.bubble = function (subject, mood, right, kids) { return h("div", { "class": "say" + (right ? " right" : "") }, U.who(subject, mood), h("div", { "class": "bubble" }, kids)); };
  /** 選的照片 → 縮小、重畫一次（拍攝地點這些資訊就不在了）→ Blob。 */
  U.shrink = function (file, edge) {
    return new Promise(function (ok, no) {
      var img = new root.Image(), url = root.URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight)), c = h("canvas", { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) }), clear = /png|webp|gif/.test(file.type), g = c.getContext("2d");
        g.drawImage(img, 0, 0, c.width, c.height);
        root.URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b) ok(b); else no(new Error("這張圖讀不了")); }, clear ? "image/png" : "image/jpeg", 0.88);
      };
      img.onerror = function () { root.URL.revokeObjectURL(url); no(new Error("這張圖讀不了，換 JPG 或 PNG 試試")); };
      img.src = url;
    });
  };

  // ------------------------------------------------------------ 選檔案、存檔、複製
  U.choose = function (accept, many, got) { var i = h("input", { type: "file", accept: accept, multiple: many, hidden: true, "data-pick": "1" }); i.addEventListener("change", function () { var f = [].slice.call(i.files); i.remove(); if (f.length) got(many ? f : f[0]); }); i.addEventListener("cancel", function () { i.remove(); }); doc.body.appendChild(i); i.click(); };
  U.save = function (blob, name) { var a = h("a", { href: root.URL.createObjectURL(blob), download: name }); doc.body.appendChild(a); a.click(); a.remove(); root.setTimeout(function () { root.URL.revokeObjectURL(a.href); }, 60000); };
  U.copy = function (text) {
    if (root.navigator.clipboard && root.navigator.clipboard.writeText) return root.navigator.clipboard.writeText(text).catch(function () { return old(text); });
    return old(text);
  };
  function old(text) { var t = h("textarea", { value: text, "class": "sr" }), ok; doc.body.appendChild(t); t.select(); ok = doc.execCommand("copy"); t.remove(); return ok ? Promise.resolve() : Promise.reject(new Error("複製不了")); }
  U.copyPic = function (blob) {
    if (!root.ClipboardItem || !root.navigator.clipboard || !root.navigator.clipboard.write) return Promise.reject(new Error("這個瀏覽器不能複製圖片，請改用「存圖」。"));
    return root.navigator.clipboard.write([new root.ClipboardItem({ "image/png": blob })]);
  };

  // ------------------------------------------------------------ 提示、小視窗
  var toastTimer = 0;
  U.toast = function (text, act, run) {
    var t = doc.getElementById("toast");
    root.clearTimeout(toastTimer);
    U.clear(t).appendChild(doc.createTextNode(text));
    if (act) t.appendChild(U.btn(act, function () { t.hidden = true; run(); }));
    t.hidden = false;
    toastTimer = root.setTimeout(function () { t.hidden = true; }, act ? 9000 : 4200);
  };
  /** 小視窗：make(關掉) → 內容。按 Esc、按外面都會關。 */
  U.dialog = function (title, make, gone) {
    var box = h("dialog", { "aria-label": title }), close = function () { if (box.open) box.close(); };
    U.add(box, [h("div", { "class": "stack" }, h("h2", {}, title), make(close))]);
    box.addEventListener("close", function () { box.remove(); if (gone) gone(); });
    box.addEventListener("click", function (e) { if (e.target === box) { var r = box.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(); } });
    doc.body.appendChild(box);
    box.showModal();
    return close;
  };
  U.sure = function (title, text, yes, run) { U.dialog(title, function (close) { return [h("p", {}, text), h("div", { "class": "row end" }, U.btn("先不要", close), U.btn(yes, function () { close(); run(); }, "hot"))]; }); };

  // 每個文字框：點進去時游標放在文字最後，不全選（使用者 2026-12-11，所有 Yeep 的軟體都一樣）
  doc.addEventListener("focusin", function (e) {
    var el = e.target;
    if (!(el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && /^(text|search)$/.test(el.type)))) return;
    root.setTimeout(function () { try { var n = el.value.length, a = el.selectionStart, b = el.selectionEnd; if (doc.activeElement === el && n && (b === 0 || b - a === n)) el.setSelectionRange(n, n); } catch (x) { /* 這種框沒有游標位置 */ } }, 0);
  });
  root.LemmaUI = U;
})(self);
