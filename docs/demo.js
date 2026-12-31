/* Lemma — 示範（網址加 ?demo）：內容都是編的，只放在記憶體，不會存、不會碰到使用者自己的書架。書是 demo.pdf（自己寫的四頁小講義）。 */
(function (root) {
  "use strict";
  var C = root.LemmaCore, D = {}, BOOK = "demo0000000000000000000000000001", OTHER = "demo0000000000000000000000000002";
  function item(o) { o.u = o.c = o.c || 1; o.by = "demo"; return C.clean(o); }
  D.items = function (today) {
    var ok = ["代回：d(B0*exp(-x/L),x,2) = B0*exp(-x/L)/L^2 ; x>0", "邊界：B0*exp(-0/L) = B0", "極限：lim(B0*exp(-x/L),x,inf) = 0", "單位：B0*exp(-x/L) -> T ; B0=T, x=m, L=m"];
    return [
      { id: BOOK, t: "book", title: "超導小講義（示範）", subj: "sc", kind: "note", pages: 3, cover: "art", c: 5 },
      { id: OTHER, t: "book", title: "電磁學筆記（示範）", subj: "em", kind: "book", pages: 3, cover: "art", c: 4 },
      { id: "p" + BOOK, t: "pos", book: BOOK, page: 2, c: 9 },
      { id: "democard000000001", t: "card", kind: "q", book: BOOK, subj: "sc", page: 2, title: "習題 1.1：半無限超導體裡的磁場", c: 8,
        text: "超導體佔滿 $x>0$ 的半個空間，表面的磁場大小是 $B_0$，方向平行表面。求超導體裡面的磁場 $B(x)$。",
        known: ["表面 $x=0$ 的磁場是 $B_0$，平行表面", "超導體佔滿 $x>0$"], assume: ["磁場只跟 $x$ 有關（表面無限大、磁場均勻）", "磁場弱，用 London 方程式就好，沒有渦旋"],
        steps: [{ say: "磁場只跟 $x$ 有關，London 方程式變成一個變數的微分方程。", tex: "\\frac{d^2B}{dx^2}=\\frac{B}{\\lambda^2}", src: "London 方程式，式 (1.2)", page: 1 },
          { say: "通解是兩個指數：一個往裡面長大，一個往裡面變小。", tex: "B(x)=C_1e^{-x/\\lambda}+C_2e^{x/\\lambda}" },
          { say: "超導體很深的地方磁場不能發散，所以 $C_2=0$。" }, { say: "用表面的條件決定剩下的常數。", tex: "B(0)=C_1=B_0" }],
        anstex: "B(x)=B_0\\,e^{-x/\\lambda}", ans: "B0*exp(-x/L)", checks: ok, by_ai: 1 },
      { id: "democard000000002", t: "card", kind: "q", book: BOOK, subj: "sc", page: 2, title: "習題 1.2：超導薄片中央的磁場", text: "一片厚度 $d$ 的超導薄片放在平行表面的磁場 $B_0$ 裡，兩面的磁場都是 $B_0$。求中央的磁場。", c: 7 },
      { id: "democard000000003", t: "card", kind: "q", book: OTHER, subj: "em", title: "無限長直導線的磁場", text: "無限長直導線的電流是 $I$。求距離 $r$ 的磁場大小。", solved: C.plus(today, -3), ok: 1, rv: 1, c: 3,
        known: ["電流 $I$，導線無限長"], assume: ["繞著導線對稱，磁場只跟 $r$ 有關"], steps: [{ say: "沿著半徑 $r$ 的圓用安培定律。", tex: "\\oint\\mathbf{B}\\cdot d\\boldsymbol{\\ell}=B\\,2\\pi r=\\mu_0I", src: "安培定律" }], anstex: "B=\\frac{\\mu_0I}{2\\pi r}", ans: "mu0*I/(2*pi*r)", checks: ["代回：int(mu0*I/(2*pi*r)*r,t,0,2*pi) = mu0*I", "單位：mu0*I/(2*pi*r) -> T ; I=A, r=m"] },
      { id: "democard000000004", t: "card", kind: "eq", book: BOOK, subj: "sc", page: 1, title: "穿透深度", tex: "\\lambda=\\sqrt{\\frac{m}{\\mu_0ne^2}}", text: "電子越多，磁場進得越淺。", rv: 1, c: 6 },
      { id: "rdemocard000000003", t: "rev", card: "democard000000003", s: 3.2, d: 5.3, due: today, last: C.plus(today, -3), reps: 1, c: 3 }
    ].map(item);
  };
  D.open = function (S) {
    S.demo = true;
    var alive = S.pc ? function () { return S.api("/api/alive", { w: "demo" }).catch(function () {}); } : null;
    if (alive) { alive(); root.setInterval(alive, 5000); root.addEventListener("pagehide", function () { S.api("/api/bye", { w: "demo" }, { last: 1 }).catch(function () {}); }); }
    var prefs = {}, pics = {}, n = 0;
    S.device = "demo"; S.pc = false;
    S.pref = function (k, or) { return prefs[k] === undefined ? or : prefs[k]; };
    S.setPref = function (k, v) { prefs[k] = String(v); return Promise.resolve(); };
    S.put = function (list) { var now = Date.now() + (++n), items = (Array.isArray(list) ? list : [list]).map(function (it) { return C.clean(Object.assign({ c: now }, it, { u: now, by: "demo" })); }).filter(Boolean); C.merge(S.map, items, now); return items[0]; };
    S.drop = function (id) { var it = S.map[id]; if (it) S.put({ id: id, t: it.t, x: 1 }); };
    S.savePic = function (blob) { var id = C.id(); pics[id] = blob; return Promise.resolve(id); };
    S.picBlob = function (id) { return pics[id] ? Promise.resolve(pics[id]) : Promise.reject(new Error("示範沒有這張圖")); };
    S.pic = function (id) { return S.picBlob(id).then(function (b) { return root.URL.createObjectURL(b); }); };
    S.book = function () { return Promise.resolve({ url: "demo.pdf" }); };
    S.here = function () { return true; };
    S.freeBook = function () { return Promise.resolve(); };
    S.restore = function () { return Promise.reject(new Error("這是示範，不會存。")); };
    C.merge(S.map, D.items(C.day()), Date.now());
    return Promise.resolve();
  };
  root.LemmaDemo = D;
})(self);
