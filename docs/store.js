/* Lemma — 資料放哪。兩種：
 *   電腦版：頁面由這台電腦上的 Lemma 送來（meta lemma-pc 是通行碼），資料存在電腦的資料夾，這裡用 /api 讀寫。
 *   手機、網站：資料只在這台裝置的瀏覽器裡（IndexedDB）。和電腦配對過的，另外由 sync.js 送。
 * 畫面只用這裡的函式，不用管是哪一種。資料的規則在 core.js。
 */
(function (root) {
  "use strict";
  var C = root.LemmaCore, doc = root.document;
  function meta(name) { var m = doc.querySelector('meta[name="' + name + '"]'), v = m ? m.getAttribute("content") : ""; return /^__LEMMA_/.test(v) ? "" : v; }
  var KEY = meta("lemma-pc"), WIN = Math.random().toString(36).slice(2, 12);
  var S = { map: {}, pc: !!KEY, synced: meta("lemma-sync") === "1", info: {}, rev: 0, device: "", problem: "", on: function () {}, held: {} };
  var PART = 1048576, prefs = {}, urls = {}, db = null, opening = null, unsent = Object.create(null), queue = Promise.resolve();

  // ------------------------------------------------------------ 電腦
  function api(path, body, opt) {
    opt = opt || {};
    var head = Object.assign({ "X-Lemma-Key": KEY }, opt.head || {}), init = { method: body === undefined ? "GET" : "POST", headers: head, cache: "no-store", keepalive: !!opt.last };
    if (body !== undefined) { init.body = opt.raw ? body : JSON.stringify(body); head["Content-Type"] = opt.raw ? "application/octet-stream" : "application/json"; }
    return root.fetch(path, init).then(function (r) {
      if (opt.blob && r.ok) return r.blob();
      return r.json().catch(function () { return {}; }).then(function (d) { if (r.ok) return d; var e = new Error(d.say || "Lemma 沒有收下，請再試一次。"); e.code = r.status; throw e; });
    }, function () { throw new Error("連不到 Lemma 的程式：可能剛更新或被關掉了。請關掉這個視窗，再從圖示打開。"); });
  }
  S.api = api;

  // ------------------------------------------------------------ 手機、網站
  function wrap(req) { return new Promise(function (ok, no) { req.onsuccess = function () { ok(req.result); }; req.onerror = function () { no(req.error); }; }); }
  /** iPhone 的 Safari 偶爾打開儲存空間卻一直不回應，或打得開、第一次讀沒回應：等一下就再開一次，誰先好用誰（Daybook v0.10.0 遇過）。 */
  function open() {
    if (db) return Promise.resolve(db);
    return opening || (opening = new Promise(function (ok, no) {
      var tries = 0, over = false, timer = 0;
      function end(fn, v) { over = true; opening = null; root.clearTimeout(timer); fn(v); }
      (function again() {
        if (over) return;
        if (tries++ === 4) { end(no, new Error("儲存空間沒有回應，請把 Lemma 關掉再開一次。")); return; }
        openOnce().then(function (d) { if (over) { d.close(); return; } db = d; d.onversionchange = function () { d.close(); db = null; }; end(ok, d); }, function (e) { if (!over) end(no, e); });
        timer = root.setTimeout(again, 2500);
      })();
    }));
  }
  function openOnce() {
    if (!root.indexedDB) return Promise.reject(new Error("這個瀏覽器沒有地方可以存。"));
    var req = root.indexedDB.open("lemma", 1);
    req.onupgradeneeded = function () { ["items", "pics", "books", "parts", "meta"].forEach(function (n) { if (!req.result.objectStoreNames.contains(n)) req.result.createObjectStore(n); }); };
    return wrap(req).then(function (d) { return wrap(d.transaction("meta", "readonly").objectStore("meta").get("device")).then(function () { return d; }); });
  }
  function tx(name, mode, fn) {
    return open().then(function (d) {
      return new Promise(function (ok, no) {
        var t = d.transaction(name, mode), out;
        t.oncomplete = function () { ok(out && out.result !== undefined ? out.result : undefined); };
        t.onerror = t.onabort = function () { no(t.error && t.error.name === "QuotaExceededError" ? new Error("這台裝置的空間不夠了。") : t.error || new Error("存不進這台裝置")); };
        out = fn(t.objectStore(name));
      });
    });
  }
  S.meta = function (k, v) { return arguments.length > 1 ? tx("meta", "readwrite", function (s) { return s.put(v, k); }) : tx("meta", "readonly", function (s) { return s.get(k); }); };

  // ------------------------------------------------------------ 打開
  S.open = function () {
    if (S.pc) {
      try { prefs = JSON.parse(meta("lemma-ui") || "{}") || {}; } catch (e) { prefs = {}; }
      return api("/api/items").then(function (r) { S.info = r.info; S.rev = r.rev; S.device = r.device; C.merge(S.map, r.items, Date.now()); beat(); });
    }
    try { prefs = JSON.parse(root.localStorage.getItem("lemma-ui") || "{}") || {}; } catch (e) { prefs = {}; }
    return open().then(function () { return Promise.all([S.meta("device"), tx("items", "readonly", function (s) { return s.getAll(); }), tx("books", "readonly", function (s) { return s.getAllKeys(); })]); }).then(function (r) {
      S.device = r[0] || "phone-" + C.id().slice(-6);
      (r[2] || []).forEach(function (id) { S.held[id] = 1; });
      tidy();
      C.merge(S.map, r[1], Date.now());
      if (root.navigator.storage && root.navigator.storage.persist) root.navigator.storage.persist().catch(function () {});      // 請瀏覽器不要自己清掉
      return r[0] ? null : S.meta("device", S.device);
    });
  };

  // ------------------------------------------------------------ 存
  S.get = function (id) { var it = S.map[id]; return it && !it.x ? it : null; };
  S.all = function (t) { return Object.keys(S.map).map(function (k) { return S.map[k]; }).filter(function (it) { return !it.x && (!t || it.t === t); }); };
  function write(items) {
    if (S.pc) return api("/api/put", { items: items }).then(function (r) { S.rev = Math.max(S.rev, r.rev); });
    return tx("items", "readwrite", function (s) { items.forEach(function (it) { s.put(it, it.id); }); });
  }
  /** 還沒存進去的一次寫完；寫不進去的留著，下一次存的時候再試。 */
  function flush() {
    var list = Object.keys(unsent).map(function (id) { return unsent[id]; });
    return list.length ? write(list).then(function () { list.forEach(function (it) { if (unsent[it.id] === it) delete unsent[it.id]; }); }) : Promise.resolve();
  }
  /** 剛改完就關掉視窗、重新整理：排著隊的趁關掉之前送出去（瀏覽器最多讓它帶 64 KB）。 */
  function lastWords() {
    var room = 60000, list = Object.keys(unsent).map(function (id) { return unsent[id]; }).sort(function (a, b) { return b.u - a.u; }).filter(function (it) { var n = JSON.stringify(it).length * 3; if (n > room) return false; room -= n; return true; });
    if (list.length) api("/api/put", { items: list }, { last: 1 }).catch(function () {});
  }
  /** 存一項或好幾項：畫面馬上是新的，後面再寫進去；寫不進去會說。回傳整理好的第一項。 */
  S.put = function (list) {
    var now = Date.now(), items = (Array.isArray(list) ? list : [list]).map(function (it) {
      var old = S.map[it.id];
      return C.clean(Object.assign({ c: now }, it, { u: Math.max(now, old ? old.u + 1 : 0), by: S.device }));
    }).filter(Boolean);
    C.merge(S.map, items, now);
    items.forEach(function (it) { unsent[it.id] = it; });
    queue = queue.then(flush).then(function () { S.problem = ""; }, function (e) { S.problem = "剛剛的還沒存進去：" + e.message; }).then(function () { S.on("save"); });
    return items[0];
  };
  S.drop = function (id) { var it = S.map[id]; if (it) S.put({ id: id, t: it.t, c: it.c, x: 1 }); };
  S.settled = function () { return queue; };
  /** 別的地方來的（同步、匯入）：照「誰比較新」合併。回傳真的換上去的。 */
  S.take = function (items) {
    var done = C.merge(S.map, items, Date.now());
    if (!done.length) return Promise.resolve(done);
    return write(done).then(function () { S.on("items"); return done; });
  };

  // ------------------------------------------------------------ 偏好
  /** 這台裝置上的全部刪掉（網站版；電腦版的在資料夾裡，由使用者自己刪）。 */
  S.wipe = function () {
    return queue.then(function () {
      if (db) { db.close(); db = null; }
      return new Promise(function (ok, no) { var r = root.indexedDB.deleteDatabase("lemma"); r.onsuccess = ok; r.onerror = function () { no(r.error); }; r.onblocked = function () { no(new Error("Lemma 還開在別的分頁，先把那些關掉再試一次。")); }; });
    }).then(function () { prefs = {}; try { root.localStorage.removeItem("lemma-ui"); } catch (e) { /* 本來就沒有 */ } });
  };
  S.pref = function (k, or) { return prefs[k] === undefined ? or : prefs[k]; };
  S.setPref = function (k, v) {
    prefs[k] = String(v);
    if (S.pc) return api("/api/prefs", { k: k, v: prefs[k] }).catch(function () {});
    try { root.localStorage.setItem("lemma-ui", JSON.stringify(prefs)); } catch (e) { /* 私密瀏覽：記不住就算了 */ }
    return Promise.resolve();
  };

  // ------------------------------------------------------------ 圖
  S.picBlob = function (id) { return S.pc ? api("/api/pic?id=" + id, undefined, { blob: 1 }) : tx("pics", "readonly", function (s) { return s.get(id); }).then(function (b) { if (b) return new root.Blob([b.data], { type: b.type }); throw new Error("這張圖還沒傳到這台裝置"); }); };
  S.pic = function (id) { return urls[id] || (urls[id] = S.picBlob(id).then(function (b) { return root.URL.createObjectURL(b); }, function (e) { delete urls[id]; throw e; })); };
  S.savePic = function (blob, id) {
    id = id || C.id();
    return (S.pc ? api("/api/pic", blob, { raw: 1, head: { "X-Lemma-Id": id } }) : blob.arrayBuffer().then(function (b) { return tx("pics", "readwrite", function (s) { return s.put({ data: b, type: blob.type || "image/png" }, id); }); })).then(function () { return id; });
  };
  S.picIds = function () { return tx("pics", "readonly", function (s) { return s.getAllKeys(); }); };

  // ------------------------------------------------------------ 書的原檔
  S.addBook = function (file) {
    if (S.pc) return api("/api/book", file, { raw: 1 });
    if (file.size > 300 * 1048576) return Promise.reject(new Error("這本超過 300 MB，手機放不下。請在電腦上加，再同步過來。"));
    return file.arrayBuffer().then(function (buf) {
      var head = String.fromCharCode.apply(null, new Uint8Array(buf, 0, Math.min(1024, buf.byteLength)));
      if (head.indexOf("%PDF-") < 0) throw new Error("這不是 PDF。目前只收 PDF 的書和論文。");
      return root.crypto.subtle.digest("SHA-256", buf);
    }).then(function (h) {
      var id = [].map.call(new Uint8Array(h), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("").slice(0, 32), same = !!S.held[id];
      return S.keepBook(id, file).then(function () { return { id: id, size: file.size, same: same }; });
    });
  };
  /** 書切成一塊一塊存（ArrayBuffer，不是 Blob）：iPhone 的瀏覽器引擎存 Blob 不穩，私密瀏覽直接不給存；下載和翻頁也不用把整本放進記憶體。
   *  add(一段) → Promise；end() → 整本都在了才登記，中途斷掉的不算有這本書；drop() 把放到一半的拿掉。 */
  S.bookWriter = function (id) {
    var held = [], size = 0, no = 0, total = 0;
    function flush() {
      var buf = new Uint8Array(size), at = 0;
      held.forEach(function (x) { buf.set(x, at); at += x.length; });
      held = []; size = 0;
      return tx("parts", "readwrite", function (s) { return s.put(buf.buffer, id + "/" + no); }).then(function () { no++; });
    }
    function add(x) {
      if (!x.length) return Promise.resolve();
      var n = Math.min(x.length, PART - size);
      held.push(x.subarray(0, n)); size += n; total += n;
      return (size === PART ? flush() : Promise.resolve()).then(function () { return add(x.subarray(n)); });
    }
    return { add: add, drop: function () { return dropParts(id); }, end: function () {
      return (size ? flush() : Promise.resolve()).then(function () { return tx("books", "readwrite", function (s) { return s.put({ size: total, part: PART }, id); }); }).then(function () { S.held[id] = 1; });
    } };
  };
  /** 上次下載到一半就關掉的：沒登記的那幾塊拿掉，不佔位置。 */
  function tidy() {
    return tx("parts", "readonly", function (s) { return s.getAllKeys(); }).then(function (keys) {
      var left = {};
      keys.forEach(function (k) { var id = String(k).split("/")[0]; if (!S.held[id]) left[id] = 1; });
      return Object.keys(left).reduce(function (p, id) { return p.then(function () { return dropParts(id); }); }, Promise.resolve());
    }).catch(function () { /* 下次打開再清 */ });
  }
  function dropParts(id) { return tx("parts", "readwrite", function (s) { return s.delete(root.IDBKeyRange.bound(id + "/", id + "/\uffff")); }); }
  S.keepBook = function (id, file) {
    var w = S.bookWriter(id);
    function next(at) { return at >= file.size ? w.end() : file.slice(at, at + PART).arrayBuffer().then(function (b) { return w.add(new Uint8Array(b)); }).then(function () { return next(at + PART); }); }
    return S.held[id] ? Promise.resolve() : next(0).catch(function (e) { return w.drop().then(function () { throw e; }, function () { throw e; }); });
  };
  S.freeBook = function (id) {
    if (S.pc) return api("/api/book-drop", { id: id });
    return tx("books", "readwrite", function (s) { return s.delete(id); }).then(function () { delete S.held[id]; return dropParts(id); });
  };
  /** 給讀 PDF 的程式：電腦版一段一段拿，手機從存著的那幾塊拿。 */
  S.book = function (id) {
    if (S.pc) return Promise.resolve({ url: "/api/book?id=" + id, head: { "X-Lemma-Key": KEY } });
    return tx("books", "readonly", function (s) { return s.get(id); }).then(function (b) {
      if (!b) { var e = new Error("這本書還沒下載到這台裝置"); e.code = "away"; throw e; }
      var near = {}, order = [];
      function part(no) {
        if (!near[no]) {
          near[no] = tx("parts", "readonly", function (s) { return s.get(id + "/" + no); }).then(function (x) { if (!x) throw new Error("這本書少了一段，請拿掉再下載一次。"); return new Uint8Array(x); });
          near[no].catch(function () { delete near[no]; });
          order.push(no); if (order.length > 6) delete near[order.shift()];
        }
        return near[no];
      }
      return { size: b.size, read: function (from, to) {
        var first = Math.floor(from / b.part), list = [];
        for (var n = first; n * b.part < to; n++) list.push(part(n));
        return Promise.all(list).then(function (got) {
          var out = new Uint8Array(to - from), at = 0;
          got.forEach(function (x, i) { var y = x.subarray(i ? 0 : from - first * b.part, to - (first + i) * b.part); out.set(y, at); at += y.length; });
          return out;
        });
      } };
    });
  };
  S.here = function (id) { return S.pc || !!S.held[id]; };

  // ------------------------------------------------------------ 電腦版：視窗還在、有沒有新的
  function beat() {
    function pull(go) {
      return api("/api/changes?rev=" + S.rev).then(function (r) {
        var first = JSON.stringify(S.info);
        S.info = r.info; S.rev = r.rev;
        if (C.merge(S.map, r.items, Date.now()).length || JSON.stringify(r.info) !== first) S.on("items");
        if (r.go && go) S.on("go", r.go);
      }).catch(function () {});
    }
    function alive() { return api("/api/alive", { w: WIN }).then(function (r) { if (r.judge && r.judge.length && S.judge) S.judge(r.judge); if (r.rev > S.rev) pull(false); }, function () {}); }
    alive(); pull(true);
    root.setInterval(alive, 5000);
    root.setInterval(function () { if (S.info.ai === "all") alive(); }, 1500);      // Claude 在等驗算的結果時不用等到五秒
    doc.addEventListener("visibilitychange", function () { if (!doc.hidden) pull(true); });
    root.addEventListener("focus", function () { pull(true); });
    root.addEventListener("pagehide", function () { lastWords(); api("/api/bye", { w: WIN }, { last: 1 }).catch(function () {}); });
    root.addEventListener("pageshow", function (e) { if (e.persisted) alive(); });
  }

  // ------------------------------------------------------------ 備份
  /** 全部的字和圖（書的原檔不放：太大，自己本來就有）→ Blob。 */
  S.backup = function () {
    var items = Object.keys(S.map).map(function (k) { return S.map[k]; }), ids = {}, pics = {};
    items.forEach(function (it) { C.pics(it).forEach(function (id) { ids[id] = 1; }); });
    var mine = S.pref("face", ""); if (mine) ids[mine] = 1;
    return Object.keys(ids).reduce(function (p, id) {
      return p.then(function () { return S.picBlob(id); }).then(function (b) { return new Promise(function (ok) { var r = new root.FileReader(); r.onload = function () { pics[id] = r.result; ok(); }; r.readAsDataURL(b); }); }).catch(function () {});
    }, Promise.resolve()).then(function () { return new root.Blob([JSON.stringify({ lemma: C.SPEC.format, at: new Date().toISOString(), items: items, pics: pics })], { type: "application/json" }); });
  };
  /** 放回來：合併，不會蓋掉比較新的。→ {items: 換了幾項, pics: 幾張} */
  S.restore = function (text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    if (!data || !data.lemma || !Array.isArray(data.items)) return Promise.reject(new Error("這不是 Lemma 的備份檔。"));
    if (data.lemma > C.SPEC.format) return Promise.reject(new Error("這個備份是比較新的 Lemma 做的，請先更新再匯入。"));
    var list = Object.keys(data.pics || {}).filter(function (id) { return C.isId(id) && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(data.pics[id]); }), n = 0;
    return list.reduce(function (p, id) { return p.then(function () { return S.savePic(toBlob(data.pics[id]), id); }).then(function () { n++; }); }, Promise.resolve())
      .then(function () { return S.take(data.items); }).then(function (done) { return { items: done.length, pics: n }; });
  };
  function toBlob(url) { var p = url.split(","), s = root.atob(p[1]), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new root.Blob([b], { type: p[0].slice(5).split(";")[0] }); }

  root.LemmaStore = S;
})(self);
