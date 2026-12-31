/* Lemma — 手機 ↔ 自己的電腦。只有「從自己電腦的 Lemma 打開的那一份」才有（meta lemma-sync 是 1）；公開網站上這個檔什麼都不做。
 * 只連送這一頁的那台電腦（CSP 也只准這樣），走使用者自己的 Tailscale。電腦沒開照樣能用，連上再補。
 * 記得「電腦那邊每一項是哪一版」（pc），和自己的不一樣就送；所以中途斷掉、送兩次都不會怎樣。書要使用者選了才下載。
 */
(function (root) {
  "use strict";
  var S = root.LemmaStore, C = root.LemmaCore, mem = null, timer = 0, again = false;
  var Y = { on: S.synced, paired: false, busy: false, last: 0, problem: "", getting: {}, tell: function () {} };

  function fail(kind, say) { var e = new Error(say); e.kind = kind; return e; }
  function away() { return fail("away", root.navigator.onLine === false ? "現在沒有網路，連上之後會自己同步。" : "連不到電腦：電腦的 Lemma 沒開、電腦在睡眠，或手機的 Tailscale 沒開。"); }
  function call(path, body, opt) {
    opt = opt || {};
    var init = { method: body === undefined ? "GET" : "POST", cache: "no-store", headers: { "X-Lemma-Phone": (mem && mem.token) || "pair" } }, ctl = new root.AbortController(), t = root.setTimeout(function () { ctl.abort(); }, opt.wait || 30000);
    init.signal = ctl.signal;
    if (body !== undefined) { init.body = opt.raw ? body : JSON.stringify(body); init.headers["Content-Type"] = opt.raw ? "application/octet-stream" : "application/json"; }
    if (opt.id) init.headers["X-Lemma-Id"] = opt.id;
    return root.fetch(path, init).then(function (r) {
      if (r.ok && opt.blob) return opt.blob(r, function () { root.clearTimeout(t); });
      root.clearTimeout(t);
      return r.json().catch(function () { throw fail("away", "電腦有回應，但 Lemma 沒有在執行。請在電腦上打開 Lemma。"); }).then(function (d) {
        if (r.ok) return d;
        if (r.status === 403) throw fail("pair", "這支手機已經不在電腦的清單上了，要重新配對。");
        throw fail("say", d.say || "電腦沒有收下，稍後會再試。");
      });
    }, function () { root.clearTimeout(t); throw away(); });
  }
  function keep() { return S.meta("sync", mem); }

  function items(round) {
    var list = [], size = 0, sent = {}, base = {};
    Object.keys(S.map).some(function (id) { var it = S.map[id]; if (mem.pc[id] === C.ver(it)) return false; list.push(it); size += JSON.stringify(it).length; return size > 1500000; });
    list.forEach(function (it) { sent[it.id] = it; if (mem.pc[it.id]) base[it.id] = mem.pc[it.id]; });
    return call("sync/run", { epoch: mem.epoch, rev: mem.rev, items: list, base: base }, { wait: 60000 }).then(function (got) {
      if (got.full) mem.pc = {};                                // 電腦重開過：以它現在有的重新對一次
      list.forEach(function (it) { mem.pc[it.id] = C.ver(it); });
      (got.items || []).forEach(function (raw) { var it = C.clean(raw); if (it && !(sent[it.id] && it.u < sent[it.id].u)) mem.pc[it.id] = C.ver(it); });
      mem.epoch = got.epoch; mem.rev = got.rev;
      return S.take(got.items).then(keep).then(function () { return round < 40 && Object.keys(S.map).some(function (id) { return mem.pc[id] !== C.ver(S.map[id]); }) ? items(round + 1) : null; });
    });
  }
  /** 圖：手機有、電腦沒有的送過去；電腦有、手機沒有的拿回來（圖不大，全部都拿，離線才看得到）。 */
  function pics() {
    return S.picIds().then(function (have) {
      var mine = {}, want = {};
      have.forEach(function (id) { mine[id] = 1; });
      S.all().forEach(function (it) { C.pics(it).forEach(function (id) { want[id] = 1; }); });
      var ids = Object.keys(want), up = ids.filter(function (id) { return mine[id] && !mem.pics[id]; });
      return (up.length ? call("sync/have", { pics: up }) : Promise.resolve({ missing: [] })).then(function (r) {
        var miss = {};
        r.missing.forEach(function (id) { miss[id] = 1; });
        return ids.reduce(function (p, id) {
          return p.then(function () {
            if (mine[id]) return miss[id] ? S.picBlob(id).then(function (b) { return call("sync/pic", b, { raw: 1, id: id, wait: 90000 }); }).then(function () { mem.pics[id] = 1; }) : void (mem.pics[id] = 1);
            return call("sync/pic?id=" + id, undefined, { wait: 90000, blob: function (r, end) { return r.blob().then(function (b) { end(); return b; }); } })
              .then(function (b) { return S.savePic(b, id); }).then(function () { mem.pics[id] = 1; Y.tell("pic"); }, function (e) { if (e.kind !== "say") throw e; });
          });
        }, Promise.resolve());
      });
    }).then(keep);
  }

  Y.run = function () {
    if (!Y.on || !mem || !mem.token) return Promise.resolve();
    if (Y.busy) { again = true; return Promise.resolve(); }
    Y.busy = true; Y.tell("busy");
    return items(0).then(pics).then(function () { Y.last = Date.now(); Y.problem = ""; }, function (e) { Y.problem = e.message; if (e.kind === "pair") { Y.paired = false; mem.token = ""; return keep(); } }).then(function () {
      Y.busy = false; Y.tell("done");
      if (again) { again = false; return Y.run(); }
    });
  };
  Y.soon = function () { root.clearTimeout(timer); timer = root.setTimeout(Y.run, 1500); };
  Y.pair = function (code, name) {
    return call("sync/pair", { code: code, name: name }).then(function (r) { mem = { token: r.token, epoch: "", rev: 0, pc: {}, pics: {} }; Y.paired = true; return keep(); }).then(function () { Y.run(); });
  };
  /** 下載一本書到手機（有進度）。 */
  Y.book = function (id) {
    if (Y.getting[id] !== undefined) return Promise.resolve();
    Y.getting[id] = 0; Y.tell("book");
    return call("sync/book?id=" + id, undefined, { wait: 1800000, blob: function (r, end) {
      var total = +r.headers.get("Content-Length") || 0, got = 0, w = S.bookWriter(id), reader = r.body && r.body.getReader ? r.body.getReader() : null, cut = function () { throw fail("away", "下載到一半斷了，再按一次就好。"); };
      if (!reader) return r.blob().then(function (b) { end(); return S.keepBook(id, b); }, cut);
      function next() {                                       // 收到一段存一段，不把整本留在記憶體
        return reader.read().then(null, cut).then(function (x) {
          if (x.done) { end(); if (total && got !== total) cut(); return w.end(); }
          got += x.value.length;
          var p = total ? Math.floor(got / total * 100) : 0;
          if (p !== Y.getting[id]) { Y.getting[id] = p; Y.tell("book"); }
          return w.add(x.value).then(next);
        });
      }
      return next().catch(function (e) { end(); return w.drop().then(function () { throw e; }, function () { throw e; }); });
    } }).then(function () { delete Y.getting[id]; Y.tell("book"); }, function (e) { delete Y.getting[id]; Y.tell("book"); throw e; });
  };
  Y.start = function () {
    if (!Y.on) return Promise.resolve();
    return S.meta("sync").then(function (m) {
      mem = m || null; Y.paired = !!(m && m.token);
      root.document.addEventListener("visibilitychange", function () { if (!root.document.hidden) Y.run(); });
      root.addEventListener("online", Y.run);
      root.setInterval(function () { if (!root.document.hidden) Y.run(); }, 60000);
      Y.run();
    });
  };
  root.LemmaSync = Y;
})(self);
