/* Lemma — 每一頁的畫面：書架、題目、一張卡（解題的漫畫分格）、複習、設定。讀書那一頁在 read.js。
 * 統整在 topic.js、從圖讀數據在 plot.js。網址：#/shelf #/cards #/topics #/topic/<代號> #/plot/<代號> #/card/<代號> #/review #/read/<書>/<頁> #/settings
 */
(function (root) {
  "use strict";
  var doc = root.document, S = root.LemmaStore, C = root.LemmaCore, K = root.LemmaCheck, A = root.LemmaArt, Y = root.LemmaSync, U = root.LemmaUI, R = root.LemmaRead, T = root.LemmaTopic, P = root.LemmaPlot, D = root.LemmaDemo;
  var h = U.h, btn = U.btn, main = doc.getElementById("main"), reader = null, plot = null, open = {}, filter = "wait", words = "", pickSubject = "", cardSubject = "", session = null, phonePoll = 0;
  var KIND = R.KIND, BY = "手機";

  function today() { return C.day(); }
  function subjects() { return C.subjects(S.all("subj")); }
  function subject(id) { return subjects().filter(function (s) { return s.id === id; })[0] || { id: "ot", name: "其他", art: "ot" }; }
  function artOf(id) { return subject(id).art; }
  function cards(fn) { return S.all("card").filter(fn || function () { return true; }).sort(function (a, b) { return b.c - a.c; }); }
  function solvedIn(bookId) { return cards(function (c) { return c.book === bookId && c.solved; }).length; }
  function to(hash) { if (root.location.hash === hash) render(); else root.location.hash = hash; }
  function subjectBox(value, id) { return h("select", { id: id, "aria-label": "科目" }, subjects().map(function (s) { return h("option", { value: s.id, selected: s.id === value }, s.name); })); }

  // ------------------------------------------------------------ 外框
  var ICON = { shelf: "M4 4h5v16H4zM9 7h5v13H9zM15 8l4-1 3 12-4 1z", cards: "M5 3h11l4 4v14H5zM9 11h7M9 15h7", topics: "M4 4h6v7H4zM14 4h6v4h-6zM14 12h6v8h-6zM4 15h6v5H4z", review: "M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5M12 8v4l3 2", settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4", seek: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14M16.5 16.5L21 21" };
  function icon(d) { var svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg"), p = doc.createElementNS("http://www.w3.org/2000/svg", "path"); svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); svg.appendChild(p); return svg; }
  function nav(where) {
    var el = U.clear(doc.getElementById("nav")), due = C.queue(S.map, today()).length;
    el.appendChild(h("div", { "class": "brand" }, "Lemma"));
    el.appendChild(h("button", { "class": "seek", click: palette, "data-act": "seek" }, icon(ICON.seek), h("span", {}, "找"), h("kbd", {}, /Mac/.test(root.navigator.platform) ? "⌘K" : "Ctrl K")));
    [["shelf", "書架"], ["cards", "題目"], ["topics", "統整"], ["review", "複習"], ["settings", "設定"]].forEach(function (n) {
      el.appendChild(h("a", { href: "#/" + n[0], "aria-current": where === n[0] ? "page" : null }, icon(ICON[n[0]]), h("span", {}, n[1]), n[0] === "review" && due > 0 && h("span", { "class": "n", "aria-label": "有 " + due + " 題" }, due)));
    });
  }
  function banner() { var b = doc.getElementById("banner"), say = S.problem || (S.demo ? "這是示範，內容都是編的，不會存。" : ""); b.hidden = !say; U.clear(b).appendChild(doc.createTextNode(say)); b.classList.toggle("calm", !S.problem); if (S.demo) { b.appendChild(doc.createTextNode(" ")); b.appendChild(h("a", { href: root.location.pathname }, "回到自己的書架")); } }

  function look() {
    var t = S.pref("theme", "auto"), hub = S.info.hubTheme, dark = t === "dark" || (t === "auto" && (hub ? hub === "dark" : root.matchMedia("(prefers-color-scheme: dark)").matches)), tone = S.pref("tone", "rose");
    doc.documentElement.dataset.theme = dark ? "dark" : "light";
    doc.documentElement.dataset.tone = tone;
    doc.querySelector('meta[name="theme-color"]').setAttribute("content", getComputedStyle(doc.documentElement).getPropertyValue("--bg").trim());
  }

  var shown = "";
  function at() { var v = (root.location.hash || "#/shelf").slice(2).split("/")[0]; return { nav: { card: "cards", read: "shelf", topic: "topics" }[v] || v }; }
  function render() {
    var p = (root.location.hash || "#/shelf").slice(2).split("/"), view = VIEWS[p[0]] ? p[0] : "shelf", same = shown === p.join("/"), y = root.scrollY;
    if (reader) { reader.close(); reader = null; }
    if (plot) { plot.close(); plot = null; }
    T.stop();
    root.clearInterval(phonePoll);
    if (view !== "review") session = null;
    doc.body.classList.toggle("reading", view === "read");
    nav({ card: "cards", plot: "cards", read: "shelf", topic: "topics" }[view] || view);
    banner();
    if (S.info.missing) { lost(); doc.title = "Lemma"; doc.documentElement.dataset.ready = "1"; return; }
    var title = VIEWS[view](p[1], p[2]);
    doc.title = (title ? title + "｜" : "") + "Lemma";
    if (view !== "read") { root.scrollTo(0, same ? y : 0); if (shown && !same) main.focus({ preventScroll: true }); }
    shown = p.join("/");
    doc.documentElement.dataset.ready = "1";
  }
  function page(kids) { U.add(U.clear(main), [h("div", { "class": "stack" }, kids)]); }
  function typing() { var a = doc.activeElement; return (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && main.contains(a)) || doc.querySelector("dialog[open]"); }
  /** 別的地方改了資料（手機同步進來、存好了）：正在打字就先不要動畫面。 */
  function refresh() { if (reader) { reader.refresh(); return; } if (plot) return; if (typing()) { nav(at().nav); banner(); } else render(); }

  // ------------------------------------------------------------ 找（Ctrl＋K）：書、題目、公式、動作；「書名 12」直接翻到第 12 頁
  function seek(text) {
    var words = text.trim().toLowerCase().split(/\s+/).filter(Boolean), out = [], no = words.length > 1 && /^\d{1,5}$/.test(words[words.length - 1]) ? +words[words.length - 1] : 0, all = S.all("book").sort(function (a, b) { return b.c - a.c; });
    function has(s, list) { s = s.toLowerCase(); return list.every(function (w) { return s.indexOf(w) >= 0; }); }
    function about(b) { return [b.title, b.author, subject(b.subj).name].join(" "); }
    if (no) all.filter(function (b) { return has(about(b), words.slice(0, -1)) && (!b.pages || no <= b.pages); }).forEach(function (b) { out.push(["第\u00a0" + no + "\u00a0頁", b.title, function () { to("#/read/" + b.id + "/" + no); }]); });
    all.filter(function (b) { return has(about(b), words); }).slice(0, words.length ? 20 : 4).forEach(function (b) { var p = S.get(C.posId(b.id)); out.push(["書", b.title, function () { to("#/read/" + b.id + "/" + (p ? p.page : 1)); }]); });
    [["放一本書進來", "#/shelf", addBooks, !Y.on], ["打一題", "#/cards", function () { typeCard("q"); }, 1], ["貼上解好的題目", "#/cards", pasteSolved, 1], ["寫筆記", "#/cards", function () { typeCard("note"); }, 1], ["開始複習", "#/review", null, 1], ["設定", "#/settings", null, 1]]
      .forEach(function (a) { if (a[3] && has(a[0], words)) out.push(["動作", a[0], function () { to(a[1]); if (a[2]) a[2](); }]); });
    if (words.length) cards(function (c) { return C.find(c, text); }).slice(0, 30).forEach(function (c) { out.push([KIND[c.kind], C.name(c), function () { to("#/card/" + c.id); }]); });
    return out.slice(0, 40);
  }
  function palette() {
    if (doc.querySelector("dialog[open]")) return;
    U.dialog("找", function (close) {
      var q = h("input", { type: "search", placeholder: "書、題目、公式、動作；「書名 12」翻到第 12 頁", "aria-label": "要找什麼", autocomplete: "off" }), list = h("div", { "class": "list found" }), none = h("p", { "class": "sub", role: "status" }), rows = [], at = 0;
      function mark(n) { at = Math.max(0, Math.min(rows.length - 1, n)); [].forEach.call(list.children, function (e, i) { e.classList.toggle("at", i === at); if (i === at) e.scrollIntoView({ block: "nearest" }); }); }
      function run(i) { var r = rows[i]; if (r) { close(); r[2](); } }
      function fill() { rows = seek(q.value); U.clear(list); list.hidden = !rows.length; none.textContent = rows.length ? "" : "沒有找到「" + q.value.trim() + "」"; none.hidden = !!rows.length; rows.forEach(function (r, i) { list.appendChild(h("button", { "class": "item", click: function () { run(i); } }, h("span", { "class": "tag" }, r[0]), h("b", { "class": "grow" }, r[1]))); }); mark(0); }
      q.addEventListener("input", fill);
      q.addEventListener("keydown", function (e) { if (e.isComposing) return; if (e.key === "Escape") { e.preventDefault(); close(); } else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); mark(at + (e.key === "ArrowDown" ? 1 : -1)); } else if (e.key === "Enter") { e.preventDefault(); run(at); } });
      fill();
      return [q, none, list];
    });
  }

  // ------------------------------------------------------------ 書架
  function lastRead() { return S.all("pos").filter(function (p) { return S.get(p.book); }).sort(function (a, b) { return b.u - a.u; })[0]; }
  function cover(book) {
    var box = h("div", { "class": "art" });
    if (book.cover && book.cover !== "art" && book.pic) { var img = U.pic(book.pic, "", "own"); img.onerror = function () { U.clear(box).appendChild(A.cover(artOf(book.subj), 0)); }; box.appendChild(img); }
    else box.appendChild(A.cover(artOf(book.subj), Math.min(1, solvedIn(book.id) / 30)));
    return box;
  }
  function viewShelf() {
    var books = S.all("book").sort(function (a, b) { var x = S.get(C.posId(a.id)), y = S.get(C.posId(b.id)); return (y ? y.u : b.c) - (x ? x.u : a.c); }), last = lastRead(), used = {}, due = C.queue(S.map, today()).length;
    books.forEach(function (b) { used[b.subj || "ot"] = 1; });
    if (pickSubject && !used[pickSubject]) pickSubject = "";
    if (!books.length) {
      page([h("h1", {}, "書架"), h("div", { "class": "panel empty" }, A.face("ot", ""), h("h2", {}, "書架還是空的"), h("p", {}, Y.on ? "在電腦的 Lemma 加的書會出現在這裡。" : "放一本課本或一篇論文進來就可以開始。PDF 只留在這台裝置。"),
        Y.on ? (!Y.paired && btn("和電腦配對", function () { to("#/settings"); }, "hot")) : btn("放第一本書", addBooks, "hot", { "data-add": "1" }), !Y.on && !S.demo && h("a", { "class": "btn quiet", href: "?demo" }, "先看看示範"))]);
      return "書架";
    }
    var wait = cards(function (c) { return c.kind === "q" && C.stage(c) === "wait"; }).length, tiles = (due > 0) + (wait > 0);
    page([h("div", { "class": "row apart" }, h("h1", {}, "書架"), h("button", { "class": "btn seek-phone", "aria-label": "找書、題目、公式", click: palette }, icon(ICON.seek))),
      (last || tiles > 0) && h("div", { "class": "bento n" + tiles + (last ? "" : " solo") }, last && (function () { var b = S.get(last.book); return h("button", { "class": "go-on", click: function () { to("#/read/" + b.id + "/" + last.page); } }, A.face(artOf(b.subj), ""), h("span", { "class": "grow" }, "上次停在這裡", h("b", {}, b.title), h("span", { "class": "sub" }, "第\u00a0" + last.page + "\u00a0頁"))); })(),
        due > 0 && h("a", { "class": "tile mint", href: "#/review", "aria-label": "今天有 " + due + " 題可以複習" }, h("b", {}, due), "題今天複習"),
        wait > 0 && h("a", { "class": "tile sky", href: "#/cards", "aria-label": "有 " + wait + " 題待解", click: function () { filter = "wait"; words = ""; cardSubject = ""; } }, h("b", {}, wait), "題待解")),
      (function () { var e = C.exams(S.map, today())[0]; return e && e.left <= 60 && h("a", { "class": "exam", href: "#/review" }, h("b", {}, e.exam.name), h("span", {}, examLine(e))); })(),
      Object.keys(used).length > 1 && h("div", { "class": "chips", role: "group", "aria-label": "看哪一科" }, [{ id: "", name: "全部" }].concat(subjects().filter(function (s) { return used[s.id]; })).map(function (s) { return h("button", { "class": "chip", "aria-pressed": String(pickSubject === s.id), click: function () { pickSubject = s.id; render(); } }, s.name); })),
      h("div", { "class": "shelf" }, books.filter(function (b) { return !pickSubject || (b.subj || "ot") === pickSubject; }).map(oneBook), !Y.on && h("button", { "class": "book add", click: addBooks, "data-add": "1" }, "＋ 放一本進來", h("span", { "class": "sub" }, "課本、論文、講義（PDF）")))]);
    return "書架";
  }
  function oneBook(b) {
    var pos = S.get(C.posId(b.id)), at = pos ? pos.page : 0, n = solvedIn(b.id), getting = Y.getting[b.id], here = S.here(b.id);
    return h("div", { "class": "book", "data-book": b.id },
      h("a", { href: "#/read/" + b.id + "/" + (at || 1), "aria-label": b.title, css: { color: "inherit", "text-decoration": "none", display: "flex", "flex-direction": "column", flex: "1" }, click: function (e) { if (!here) { e.preventDefault(); if (getting === undefined) getBook(b); } } }, cover(b),
        h("div", { "class": "cap" }, h("b", {}, b.title), h("div", { "class": "sub" }, subject(b.subj).name + (n ? "・解完 " + n + " 題" : "")),
          !here ? h("div", { "class": "sub" }, getting !== undefined ? "下載中 " + getting + "%" : "點一下下載" + (b.size ? "（" + C.size(b.size) + "）" : "")) : b.pages && at > 0 && h("div", { "class": "bar", role: "img", "aria-label": "讀到第 " + at + " 頁，共 " + b.pages + " 頁" }, h("i", { css: { width: Math.round(at / b.pages * 100) + "%" } })))),
      h("button", { "class": "btn more", "aria-label": b.title + " 的選項", click: function () { bookMenu(b.id); } }, "⋯"));
  }
  function getBook(b) { if (!Y.paired) { U.toast("這本書在電腦上，要先和電腦配對"); return; } Y.book(b.id).then(function () { U.toast("「" + b.title + "」下載好了，沒有網路也能讀"); }, function (e) { U.toast(e.message); }); }

  function addBooks() { U.choose("application/pdf,.pdf", true, takeBooks); }
  function takeBooks(files) {
    if (S.demo) { U.toast("這是示範，不會存。回到自己的書架再放。"); return; }
    files.reduce(function (p, f, i) {
      return p.then(function () { U.toast("放進來（" + (i + 1) + "／" + files.length + "）：" + f.name); return takeBook(f, files.length === 1); }).catch(function (e) { U.toast(f.name + "：" + e.message); });
    }, Promise.resolve()).then(function () { if (files.length > 1) U.toast("放好了。點「⋯」可以改名字和科目。"); });
  }
  function takeBook(file, ask) {
    return S.addBook(file).then(function (got) {
      if (S.get(got.id)) { U.toast("「" + S.get(got.id).title + "」已經在書架上了"); return null; }
      return R.open(got.id).then(function (pdf) { return pdf.meta().then(function (m) { var n = pdf.pages; pdf.close(); return { title: m.title, author: m.author, pages: n }; }); }, function (e) { return S.freeBook(got.id).then(function () { throw e; }, function () { throw e; }); }).then(function (m) {
        var name = file.name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").trim(), title = m.title && m.title.length > 3 && !/^(untitled|microsoft word|.*\.(docx?|tex|dvi|indd|pdf))\b/i.test(m.title) ? m.title : name;
        S.put({ id: got.id, t: "book", title: title.slice(0, 200), author: m.author.slice(0, 200), pages: m.pages, size: got.size, subj: C.guess(title + " " + name), kind: m.pages <= 40 ? "paper" : "book", cover: "art" });
        render();
        if (ask) editBook(got.id, "放好了，名字和科目對嗎？");
      });
    });
  }
  function editBook(id, title) {
    var b = S.get(id);
    U.dialog(title || "改這本書的資料", function (close) {
      var name = h("input", { type: "text", value: b.title, id: "bk-title" }), who = h("input", { type: "text", value: b.author || "" }), sub = subjectBox(b.subj || "ot", "bk-subj"), kind = h("select", {}, [["book", "課本"], ["paper", "論文"], ["note", "講義"]].map(function (k) { return h("option", { value: k[0], selected: b.kind === k[0] }, k[1]); }));
      return [h("label", { "class": "field" }, "書名", name), h("label", { "class": "field" }, "作者", who), h("label", { "class": "field" }, "科目", sub), h("label", { "class": "field" }, "種類", kind),
        h("div", { "class": "row end" }, btn("取消", close), btn("存起來", function () { S.put(Object.assign({}, S.get(id), { title: name.value.trim() || b.title, author: who.value.trim(), subj: sub.value, kind: kind.value })); close(); render(); }, "hot"))];
    });
  }
  function bookMenu(id) {
    var b = S.get(id);
    U.dialog(b.title, function (close) {
      function act(label, fn, cls) { return btn(label, function () { close(); fn(); }, cls); }
      return h("div", { "class": "menu" }, act("改名字、科目", function () { editBook(id); }),
        b.cover !== "art" && b.cover && act("封面：用科目的圖案（會跟著解題長出來）", function () { S.put(Object.assign({}, S.get(id), { cover: "art", pic: undefined })); render(); }),
        S.here(id) && act("封面：用這本書的第一頁", function () { R.open(id).then(function (pdf) { return pdf.crop(1, [0, 0, 1, 1]).then(function (x) { pdf.close(); return U.shrink(new File([x], "c.jpg", { type: "image/jpeg" }), 700); }); }).then(function (x) { return S.savePic(x); }).then(function (pid) { S.put(Object.assign({}, S.get(id), { cover: "page", pic: pid })); render(); }).catch(function (e) { U.toast(e.message); }); }),
        act("封面：用自己的圖片…", function () { U.choose("image/*", false, function (f) { U.shrink(f, 900).then(function (x) { return S.savePic(x); }).then(function (pid) { S.put(Object.assign({}, S.get(id), { cover: "pic", pic: pid })); render(); }).catch(function (e) { U.toast(e.message); }); }); }),
        !S.pc && S.here(id) && Y.on && act("從這支手機拿掉（電腦上的還在）", function () { S.freeBook(id).then(render); }),
        act("從書架拿掉…", function () { dropBook(id); }, "bad"), btn("關掉", close, "quiet"));
    });
  }
  function dropBook(id) {
    var b = S.get(id), n = cards(function (c) { return c.book === id; }).length;
    U.dialog("從書架拿掉「" + b.title + "」？", function (close) {
      var also = h("input", { type: "checkbox" });
      return [h("p", {}, n ? "從這本書收的 " + n + " 張筆記和題目會留著。" : "這本書還沒有筆記和題目。"), !Y.on && h("label", { "class": "tick" }, also, "Lemma 裡的 PDF 也刪掉（你原本的檔不會動）"),
        h("div", { "class": "row end" }, btn("先不要", close), btn("拿掉", function () { close(); S.drop(id); S.settled().then(function () { return also.checked ? S.freeBook(id) : null; }).catch(function (e) { U.toast(e.message); }); render(); if (!also.checked) U.toast("拿掉了", "復原", function () { S.put(Object.assign({}, b)); render(); }); }, "hot"))];
    });
  }

  // ------------------------------------------------------------ 題目、筆記的清單
  var FILTERS = [["wait", "待解", function (c) { return c.kind === "q" && C.stage(c) === "wait"; }], ["work", "解題中", function (c) { return c.kind === "q" && /look|work/.test(C.stage(c)); }], ["done", "解完", function (c) { return c.kind === "q" && c.solved; }],
    ["eq", "公式", function (c) { return c.kind === "eq"; }], ["note", "筆記", function (c) { return c.kind === "note"; }], ["fig", "圖", function (c) { return c.kind === "fig"; }]];
  function viewCards() {
    var every = cards(), used = {}, all, counts = {};
    every.forEach(function (c) { used[c.subj || "ot"] = 1; });
    if (cardSubject && !used[cardSubject]) cardSubject = "";
    all = every.filter(function (c) { return !cardSubject || (c.subj || "ot") === cardSubject; });
    FILTERS.forEach(function (f) { counts[f[0]] = all.filter(f[2]).length; });
    if (!counts[filter] && !words) { var first = FILTERS.filter(function (f) { return counts[f[0]]; })[0]; if (first) filter = first[0]; }
    var list = h("div", { "class": "list" }), q = h("input", { type: "search", value: words, placeholder: "找", "aria-label": "找題目、公式、筆記", on: { input: function () { words = q.value; fill(); } } });
    function fill() {
      var rows = words.trim() ? all.filter(function (c) { return C.find(c, words); }) : all.filter(FILTERS.filter(function (f) { return f[0] === filter; })[0][2]);
      U.clear(list); list.hidden = !rows.length; none.hidden = !!rows.length;
      none.textContent = words.trim() ? "沒有找到「" + words.trim() + "」" : "這裡還沒有東西";
      rows.slice(0, 300).forEach(function (c) { list.appendChild(oneCard(c)); });
    }
    var none = h("p", { "class": "sub" });
    page([h("div", { "class": "row apart" }, h("h1", {}, "題目和筆記"), h("div", { "class": "row" }, btn("打一題", function () { typeCard("q"); }, "hot"), btn("貼上解好的題目", function () { pasteSolved(); }), btn("寫筆記", function () { typeCard("note"); }))),
      all.length ? [h("div", { "class": "chips", role: "group", "aria-label": "看哪一種" }, FILTERS.map(function (f) { return h("button", { "class": "chip", "data-f": f[0], "aria-pressed": String(!words && filter === f[0]), click: function () { filter = f[0]; words = ""; render(); } }, f[1] + (counts[f[0]] ? " " + counts[f[0]] : "")); })),
        h("div", { "class": "row" }, Object.keys(used).length > 1 && h("label", { "class": "field" }, h("span", { "class": "sr" }, "看哪一科"), h("select", { "data-subj": "1", on: { change: function (e) { cardSubject = e.target.value; render(); } } }, [h("option", { value: "" }, "全部科目")].concat(subjects().filter(function (s) { return used[s.id]; }).map(function (s) { return h("option", { value: s.id, selected: s.id === cardSubject }, s.name + "（" + every.filter(function (c) { return (c.subj || "ot") === s.id; }).length + "）"); })))), h("div", { "class": "grow" }, q)), none, list]
        : h("div", { "class": "panel empty" }, A.face("em", "think"), h("h2", {}, "還沒有題目"), h("p", {}, S.pc ? "打開一本書，按「框起來」，把題目拖一個框就會收在這裡。" : "在電腦上從書裡框題目，或在這裡自己打一題。"))]);
    if (all.length) fill();
    return "題目";
  }
  function oneCard(c) {
    var b = c.book && S.get(c.book), st = c.kind === "q" ? C.stage(c) : "";
    return h("a", { "class": "item", href: "#/card/" + c.id }, c.pic ? U.pic(c.pic, "", "thumb") : h("span", { "class": "face" }, A.face(artOf(c.subj), "")), h("span", { "class": "grow" }, h("b", {}, C.pieces(C.name(c)).map(function (p) { return p.m ? U.tex(p.m) : p.t; })), h("span", { "class": "sub" }, [subject(c.subj).name, b ? b.title : c.src, c.page && "第\u00a0" + c.page + "\u00a0頁", c.chat && "從對話存的"].filter(Boolean).join("・"))), st && h("span", { "class": "tag " + st }, C.STAGE[st]));
  }
  /** 在別的地方解好的（手機上的 Claude、別的 AI、自己整理的）：整段貼進來，收成一題。 */
  function pasteSolved() {
    U.dialog("貼上解好的題目", function (close) {
      var box = h("textarea", { rows: 9, placeholder: "把整段解答貼在這裡", "aria-label": "解好的題目" }), sub = subjectBox("ot", "ps-subj"), q = h("textarea", { rows: 3, placeholder: "題目（貼的裡面有【題目】就不用寫）", "aria-label": "題目" }), touched = false;
      sub.addEventListener("change", function () { touched = true; });
      box.addEventListener("input", function () { var a = C.answer(box.value); if (!touched) sub.value = a.subj || C.guess(a.name + " " + a.ask + " " + box.value.slice(0, 2000)); if (a.ask && !q.value) q.value = a.ask; });
      return [h("p", { "class": "sub" }, "先複製這一段，貼到你解題的那個對話，AI 會整理好整題（過程、答案、你追問過的）；再把它回的整段貼進來。直接貼原本的解答也可以，只是分得比較粗。"), h("div", { "class": "row" }, btn("複製「請整理成這個格式」", function () { copied(U.copy(C.TIDY), "複製好了，貼到解題的那個對話"); }, "pop", { "data-act": "tidy" })), box, h("label", { "class": "field" }, "題目", q), h("label", { "class": "field" }, "科目", sub),
        h("div", { "class": "row end" }, btn("取消", close), btn("收下", function () {
          var a = C.answer(box.value);
          if (!a.steps.length) { box.focus(); U.toast("讀不出步驟，整段都要貼進來"); return; }
          if (!q.value.trim()) { q.focus(); U.toast("題目也寫一下，之後才找得到"); return; }
          var c = S.put({ id: C.id(), t: "card", kind: "q", title: a.name, text: q.value.trim(), subj: sub.value, known: a.known, assume: a.assume, ok: a.assume.length ? undefined : 1, steps: a.steps, ans: a.ans, anstex: a.anstex, checks: a.checks, asks: a.asks, by_ai: 1, chat: 1 });
          close(); to("#/card/" + c.id); U.toast(a.problems.length ? "收好了。" + a.problems.join("；") : "收好了");
        }, "hot", { "data-act": "keep" }))];
    });
  }
  function typeCard(kind, base) {
    U.dialog(base ? "改" + KIND[kind] : kind === "q" ? "打一題" : "寫筆記", function (close) {
      var b = base || {}, title = h("input", { type: "text", value: b.title || "", placeholder: kind === "eq" ? "例如 London 方程式" : "可以不寫" }), text = h("textarea", { value: b.text || "", rows: 6, placeholder: kind === "q" ? "題目。公式用 $…$ 包起來，例如 $B_0$" : "公式用 $…$ 包起來" }), tex = h("textarea", { value: b.tex || "", rows: 3, placeholder: "\\nabla^2 B = B/\\lambda^2" }), sub = subjectBox(b.subj || "ot"), see = h("div");
      function show() { U.clear(see); if (kind === "eq" && tex.value.trim()) see.appendChild(U.tex(tex.value.trim(), true)); else if (/\$/.test(text.value)) see.appendChild(U.text(text.value)); }
      text.addEventListener("input", show); tex.addEventListener("input", show); show();
      return [h("label", { "class": "field" }, "名字", title), kind === "eq" && h("label", { "class": "field" }, "LaTeX", tex), h("label", { "class": "field" }, kind === "q" ? "題目" : kind === "eq" ? "說明" : "內容", text), see, h("label", { "class": "field" }, "科目", sub),
        h("div", { "class": "row end" }, btn("取消", close), btn("存起來", function () {
          if (!base && !text.value.trim() && !title.value.trim()) { text.focus(); U.toast("先寫一點內容"); return; }
          var c = S.put(Object.assign({}, base ? S.get(base.id) : { id: C.id(), t: "card", kind: kind }, { title: title.value.trim(), text: text.value.trim(), tex: tex.value.trim(), subj: sub.value }));
          close(); if (base) render(); else to("#/card/" + c.id);
        }, "hot"))];
    });
  }

  // ------------------------------------------------------------ 一張卡
  function viewCard(id) {
    var c = S.get(id);
    if (!c) { page([h("h1", {}, "找不到這一張"), h("p", {}, "可能在別的地方刪掉了，或還沒同步過來。"), h("a", { "class": "btn", href: "#/cards" }, "回題目")]); return ""; }
    var b = c.book && S.get(c.book), head = h("div", { "class": "row apart top" }, h("div", { "class": "grow" }, h("nav", { "class": "crumbs", "aria-label": "目前位置" }, h("a", { href: "#/cards" }, "題目"), h("a", { href: "#/cards", click: function () { cardSubject = c.subj || "ot"; } }, subject(c.subj).name), b && h("a", { href: "#/read/" + b.id + "/" + (c.page || 1) }, b.title + (c.page ? " 第 " + c.page + " 頁" : ""))), h("h1", { "class": C.name(c).length > 32 ? "long" : null }, C.pieces(C.name(c)).map(function (p) { return p.m ? U.tex(p.m) : p.t; })), (c.kind !== "q" || c.from || c.chat || (!b && c.src)) && h("div", { "class": "sub" }, (c.from ? "推導" : KIND[c.kind]) + (c.chat ? "・從對話存的" : "") + (!b && c.src ? "・" + c.src + (c.page ? " 第 " + c.page + " 頁" : "") : "") + (c.by_ai && c.kind !== "q" ? "・AI 寫的" : ""))), btn("⋯", function () { cardMenu(c.id); }, "", { "aria-label": "這一張的選項" }));
    page([head, c.of && h("p", { "class": "panel rose" }, "這是手機和電腦同時改過時，沒被留下的那一版。看過之後可以刪掉。"), c.kind === "q" ? solve(c) : plain(c)]);
    return KIND[c.kind];                                       // 視窗標題別的程式也讀得到：不放書名、題目的內容
  }
  function cardMenu(id) {
    var c = S.get(id);
    U.dialog(C.name(c), function (close) {
      function act(label, fn, cls) { return btn(label, function () { close(); fn(); }, cls); }
      return h("div", { "class": "menu" }, act("改名字和內容", function () { typeCard(c.kind, c); }),
        act(c.rv ? "不再複習" : "放進複習", function () { S.put(Object.assign({}, S.get(id), { rv: c.rv ? undefined : 1 })); render(); U.toast(c.rv ? "拿出來了" : "放進複習了"); }),
        c.kind === "q" && c.steps && act("解答不要了，重新解", function () { var keep = Object.assign({}, c); S.put(Object.assign({}, S.get(id), { known: undefined, assume: undefined, ok: undefined, steps: undefined, ans: undefined, anstex: undefined, checks: undefined, solved: undefined })); delete open[id]; render(); U.toast("解答拿掉了", "復原", function () { S.put(keep); render(); }); }),
        c.kind === "q" && act("檢查的式子自己改", function () { editChecks(id); }),
        act("刪掉", function () { S.drop(id); to("#/cards"); U.toast("刪掉了", "復原", function () { S.put(c); to("#/card/" + id); }); }, "bad"), btn("關掉", close, "quiet"));
    });
  }
  function plain(c) {
    return h("div", { "class": "manga" }, h("div", { "class": "panel" }, h("div", { "class": "stack" }, c.pic && figure(c), c.tex && U.tex(c.tex, true), c.text && U.text(c.text), !c.pic && !c.tex && !c.text && h("p", { "class": "sub" }, "還沒有內容"))),
      S.pc && !S.demo && (S.info.ai === "all" || c.ai) && h("label", { "class": "tick" }, h("input", { type: "checkbox", checked: !!c.ai, "data-share": "1", on: { change: function (e) { S.put(Object.assign({}, S.get(c.id), { ai: e.target.checked ? 1 : undefined })); } } }), h("span", {}, "給 Claude 看", h("span", { "class": "sub" }, "（這一張的字、公式、圖，和書名、頁碼）"))),
      h("div", { "class": "row" }, c.kind === "fig" && c.pic && h("a", { "class": "btn hot", href: "#/plot/" + c.id, "data-act": "plot" }, c.curves ? "看讀出來的數據（" + c.curves.length + " 條）" : "讀出數據"), c.kind === "eq" && btn("從這條推到另一條", function () { derive(c.id); }, "hot"), c.kind === "eq" && c.pic && !c.tex && btn("請 AI 轉成 LaTeX", function () { toTex(c.id); }), btn("改", function () { typeCard(c.kind, c); }), c.pic && btn("複製圖", function () { copyPic(c); })));
  }
  function figure(c) { return C.pics(c).map(function (id, n) { return U.pic(id, KIND[c.kind] + "的圖" + (n ? "（第 " + (n + 1) + " 塊）" : c.text ? "：" + c.text.slice(0, 200) : ""), "shot" + (c.kind === "fig" ? " asis" : "")); }); }
  function copied(p, say) { return p.then(function () { U.toast(say); }, function (e) { U.toast(e.message); }); }
  function copyPic(c) { copied(picOf(c).then(U.copyPic), "圖複製好了，到 AI 那邊貼上"); }
  /** 一題的圖：跨頁的好幾塊上下拼成一張；推導題是兩條式子（標甲、乙）。 */
  function picOf(c) {
    var many = C.pics(c);
    if (!c.from && many.length < 2) return S.picBlob(c.pic);
    var two = c.from ? [S.get(c.from), S.get(c.to)].filter(function (x) { return x && x.pic; }) : many.map(function (id) { return { pic: id }; }), left = c.from ? 90 : 10;
    return Promise.all(two.map(function (x) { return S.pic(x.pic).then(function (u) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = u; }); }); })).then(function (im) {
      var w = Math.max.apply(null, im.map(function (i) { return i.naturalWidth; })) + left, y = 0, k = h("canvas", { width: w, height: im.reduce(function (s, i) { return s + i.naturalHeight + 30; }, 0) }), g = k.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, k.width, k.height); g.fillStyle = "#000"; g.font = "40px sans-serif";
      im.forEach(function (i, n) { if (c.from) g.fillText(two[n].id === c.from ? "甲" : "乙", 20, y + 55); g.drawImage(i, left, y + 15); y += i.naturalHeight + 30; });
      return new Promise(function (ok) { k.toBlob(ok, "image/png"); });
    });
  }
  function hasPic(c) { return c.from ? [c.from, c.to].some(function (i) { var x = S.get(i); return x && x.pic; }) : !!c.pic; }
  function pack(c, more) { var b = c.book && S.get(c.book); return C.ask(c, Object.assign({ pic: hasPic(c), book: b && b.title, from: c.from && S.get(c.from), to: c.to && S.get(c.to) }, more || {})); }

  function derive(id) {
    var a = S.get(id), rest = cards(function (c) { return c.kind === "eq" && c.id !== id; });
    U.dialog("從「" + C.name(a) + "」推到哪一條？", function (close) {
      if (!rest.length) return [h("p", {}, "還要有另一條公式：回到書裡，把要推到的那條也框下來。"), h("div", { "class": "row end" }, btn("好", close))];
      return h("div", { "class": "list" }, rest.slice(0, 60).map(function (c) { return h("button", { "class": "item", click: function () { close(); var one = S.put({ id: C.id(), t: "card", kind: "q", from: a.id, to: c.id, book: a.book, page: a.page, subj: a.subj, title: (C.name(a).slice(0, 80) + " → " + C.name(c).slice(0, 80)) }); to("#/card/" + one.id); } }, c.pic && U.pic(c.pic, "", "thumb"), h("span", { "class": "grow" }, h("b", {}, C.name(c)), h("span", { "class": "sub" }, c.page ? "第\u00a0" + c.page + "\u00a0頁" : ""))); }));
    });
  }
  function toTex(id) {
    var c = S.get(id), box = h("textarea", { rows: 3, placeholder: "把 AI 回的 LaTeX 貼在這裡", "aria-label": "LaTeX" });
    U.dialog("把圖裡的公式轉成 LaTeX", function (close) {
      return [h("p", {}, "複製這兩樣，貼到 Claude 或別的 AI，再把它回的那一行貼回來。"), h("div", { "class": "row" }, btn("1 複製圖", function () { copyPic(c); }), btn("2 複製要說的話", function () { copied(U.copy("請把圖裡的公式轉成 LaTeX，只回公式本身，不要加 $ 也不要說明。"), "複製好了"); })), box,
        h("div", { "class": "row end" }, btn("取消", close), btn("收下", function () { var t = box.value.trim().replace(/^```\w*|```$/g, "").replace(/^\s*(\$\$|\\\[|\$)|(\$\$|\\\]|\$)\s*$/g, "").trim(); if (!t) { box.focus(); return; } S.put(Object.assign({}, S.get(id), { tex: t })); close(); render(); }, "hot"))];
    });
  }

  // ------------------------------------------------------------ 解題：漫畫分格
  function solve(c) {
    var stage = C.stage(c), art = artOf(c.subj), out = [], st = open[c.id] || (open[c.id] = { n: 0, all: !!c.solved });
    out.push(h("div", { "class": "panel sky" }, U.bubble(art, stage === "wait" ? "think" : "", false, [c.from ? [eqBox("甲", c.from), eqBox("乙", c.to), h("p", {}, "中間省略了哪些步驟？")] : null, c.pic && figure(c), c.text && !(c.pic && c.book) && U.text(c.text), c.pic && c.book && c.text && h("details", {}, h("summary", { "class": "sub" }, "從 PDF 抽出來的字（公式可能是亂的）"), U.text(c.text)), !c.pic && !c.text && !c.from && h("p", { "class": "sub" }, "這一題還沒有內容，按「⋯」可以改")])));
    out.push(myAnswer(c));
    return h("div", { "class": "solve" }, h("div", { "class": "manga ask" }, out), h("div", { "class": "manga" }, stage === "wait" ? getAnswer(c) : [stepper(c, stage, st), stage === "look" ? assumptions(c) : steps(c, st)]));
  }
  /** 走到哪了：假設 → 步驟 → 驗算 → 解完。 */
  function stepper(c, stage, st) {
    var all = (c.steps || []).length, n = st.all ? all : Math.max(1, st.n), end = stage !== "look" && (st.all || (n >= all && st.end)), j = end ? K.judge(c.checks).state : "", at = stage === "look" ? 0 : !end ? 1 : j !== "ok" && !c.solved ? 2 : 3;
    return h("ol", { "class": "stepper", "aria-label": "解到哪了" }, [["假設", at > 0], [stage === "look" ? "步驟" : "步驟 " + n + "/" + all, end], [j === "bad" ? "沒過" : j === "none" ? "還沒驗" : "驗算", j === "ok"], ["解完", !!c.solved]].map(function (x, i) { return h("li", { "class": (x[1] ? "did" : "") + (i === 2 && j === "bad" ? " bad" : ""), "aria-current": i === at && !x[1] ? "step" : null }, h("i", {}, x[1] ? "✓" : i === 2 && j === "bad" ? "✗" : i + 1), x[0]); }));
  }
  function eqBox(name, id) { var e = S.get(id); return h("div", {}, h("span", { "class": "label" }, name), !e ? h("p", { "class": "sub" }, "這條公式刪掉了") : e.tex ? U.tex(e.tex, true) : e.pic ? U.pic(e.pic, C.name(e), "shot") : U.text(e.text)); }

  function myAnswer(c) {
    var box = h("input", { type: "text", value: c.my || "", placeholder: "例如 B0*exp(-x/L)", "aria-label": "我的答案" }), say = h("p", { role: "status", "class": "sub" });
    function check(loud) {
      var v = box.value.trim();
      if (v !== (c.my || "")) c = S.put(Object.assign({}, S.get(c.id), { my: v }));
      say.textContent = "";
      if (!v || !c.ans || C.stage(c) === "look") { if (loud && v) say.textContent = "記下來了。有解答以後會幫你對。"; return; }
      var r = K.same(v, c.ans);
      say.textContent = r.state === "ok" ? "✓ 和解答一樣（寫法不同也算）" : r.state === "bad" ? "和解答不一樣：" + r.say.replace("左邊", "你的").replace("右邊", "解答") : "沒辦法比：" + r.say;
    }
    var el = h("div", { "class": "panel" }, h("form", { "class": "stack", on: { submit: function (e) { e.preventDefault(); check(true); } } }, h("label", { "class": "field" }, "我的答案（先自己試，寫了才對得到）", box), h("div", { "class": "row" }, btn(c.ans && C.stage(c) !== "look" ? "和解答對一下" : "記下來", undefined, "", { type: "submit" }), h("div", { "class": "grow" }, say))));
    if (c.my && c.ans && C.stage(c) !== "look") check(false);
    return el;
  }

  function getAnswer(c, more) {
    var paste = h("textarea", { rows: 5, placeholder: "把整段回答貼在這裡，格式不用整理", "aria-label": "AI 的回答" });
    var linked = S.pc && S.info.ai === "all" && !c.of;
    return h("div", { "class": "panel" }, h("div", { "class": "stack" }, h("h2", {}, "找 AI 一起解"), linked && h("p", { "data-linked": "1" }, "跟 Claude 說「解 Lemma 裡的題目」就好，解完會自己出現在這裡。" + (c.redo ? "它會照你改過的假設重新解。" : "")), h("p", { "class": "sub" }, linked ? "或自己複製、貼過去：" : "只有你按了複製、自己貼過去的東西會離開這台裝置。沒有網路時先放著，題目會留在「待解」。"),
      h("div", { "class": "row" }, hasPic(c) && btn("1 複製題目的圖", function () { copyPic(c); }), btn((hasPic(c) ? "2 " : "1 ") + "複製要說的話", function () { copied(U.copy(pack(c, more)), "複製好了，到 Claude 或別的 AI 貼上"); }, "pop", { "data-act": "pack" })),
      h("label", { "class": "field" }, "回答貼回來", paste), h("div", { "class": "row" }, btn("讀進來", function () { take(c.id, paste.value); }, "hot", { "data-act": "take" }), btn("我自己寫解答", function () { paste.value = paste.value || "【已知】\n- \n【假設】\n- 無\n【步驟】\n1. \n$$ $$\n【答案】\n$$ $$\n算式：\n【驗算】\n代回："; paste.focus(); }, "quiet"))));
  }
  function take(id, text) {
    if (!text.trim()) { U.toast("先把回答貼進來"); return; }
    var a = C.answer(text);
    if (!a.steps.length) { U.toast("讀不出步驟。整段回答都要貼進來，包括【步驟】那一行。"); return; }
    S.put(Object.assign({}, S.get(id), { known: a.known, assume: a.assume, ok: a.assume.length ? undefined : 1, steps: a.steps, ans: a.ans, anstex: a.anstex, checks: a.checks, by_ai: 1, solved: undefined, redo: undefined }));
    open[id] = { n: 0 };
    render();
    U.toast(a.problems.length ? "讀進來了。" + a.problems.join("；") : "讀進來了，先看看它用了哪些假設");
  }

  function assumptions(c) {
    var box = h("textarea", { value: (c.assume || []).join("\n"), rows: Math.min(8, (c.assume || []).length + 1), "aria-label": "假設，一行一個" }), edit = h("div", { "class": "stack", hidden: true }, h("label", { "class": "field" }, "一行一個", box), h("div", { "class": "row" }, btn("照我改的重新問", function () {
      var one = Object.assign({}, S.get(c.id), { assume: box.value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean) });
      copied(U.copy(pack(one, { fixed: true })), "複製好了。貼給 AI，再把新的回答貼回來");
      S.put(Object.assign(one, { steps: undefined, ans: undefined, anstex: undefined, checks: undefined, ok: undefined, redo: 1 })); render();
    }, "hot"), btn("算了", function () { edit.hidden = true; }, "quiet")));
    return h("div", { "class": "panel pop" }, h("div", { "class": "stack" }, h("h2", {}, "往下看之前，先看它怎麼想的"), c.known && [h("span", { "class": "label" }, "已知"), U.lines(c.known)], h("span", { "class": "label" }, "它用的假設"), U.lines(c.assume), h("p", { "class": "sub" }, "假設錯了，後面算得再對也沒用。題目本來就這樣說的嗎？"),
      h("div", { "class": "row" }, btn("合理，往下解", function () { S.put(Object.assign({}, S.get(c.id), { ok: 1 })); open[c.id] = { n: 1 }; render(); }, "hot", { "data-act": "agree" }), btn("有一個不對，我來改", function () { edit.hidden = false; box.focus(); })), edit));
  }

  function steps(c, st) {
    var list = c.steps || [], out = [], n = st.all ? list.length : Math.max(1, st.n), art = artOf(c.subj), b = c.book && S.get(c.book), TONE = ["", "mint", "", "rose"];
    if (c.assume) out.push(h("details", { "class": "panel" }, h("summary", {}, "已知和假設（看過了）"), h("div", { "class": "stack" }, c.known && U.lines(c.known), h("span", { "class": "label" }, "假設"), U.lines(c.assume))));
    list.slice(0, n).forEach(function (s, i) {
      var kids = [h("div", { "class": "label" }, "第 " + (i + 1) + " 步"), s.say && U.text(s.say), s.tex && U.tex(s.tex, true), s.src && h("div", { "class": "sub" }, "出處：", s.page && b ? h("a", { href: "#/read/" + b.id + "/" + s.page }, s.src) : s.src)];
      out.push(h("div", { "class": "panel " + TONE[i % 4] + (!st.all && i === n - 1 && st.move ? " new" : ""), "data-step": i + 1 }, i % 3 === 1 ? U.bubble(art, "", i % 2 === 1, kids) : kids));
    });
    if (n < list.length || (!st.all && !st.end)) {
      out.push(h("div", { "class": "row" }, btn(n < list.length ? "翻下一格" : "看答案", function () { if (n < list.length) st.n = n + 1; else st.end = true; st.move = true; render(); var a = main.querySelectorAll("[data-step], .fin"); a[a.length - 1].scrollIntoView({ block: "nearest", behavior: root.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, "hot grow", { "data-act": "next" }), list.length > n && h("span", { "class": "sub" }, "還有 " + (list.length - n) + " 步"), btn("全部打開", function () { st.all = true; render(); }, "quiet")));
      return out;
    }
    return out.concat(ending(c, st));
  }
  function ending(c, st) {
    var j = K.judge(c.checks), art = artOf(c.subj), out = [];
    var rows = j.rows.length > 0 && h("ul", { "class": "lines checks" }, j.rows.map(function (r) { return h("li", { "class": r.state }, h("div", {}, h("code", {}, r.line)), h("div", { "class": "sub" }, (r.state === "ok" ? "" : r.state === "bad" ? "沒過：" : "驗不了：") + r.say)); }));
    var answer = (c.anstex || c.ans) && h("div", { "class": "panel" }, h("div", { "class": "label" }, "答案"), c.anstex ? U.tex(c.anstex, true) : h("code", {}, c.ans));
    if (answer) out.push(answer);
    if (c.asks) out.push(h("details", { "class": "panel sky", "data-asks": "1" }, h("summary", {}, "解題時問過的（" + c.asks.length + "）"), h("div", { "class": "stack" }, c.asks.map(function (x) { return h("div", {}, h("div", { "class": "label" }, "問"), x.q && U.text(x.q), h("div", { "class": "label" }, "答"), x.a && U.text(x.a)); }))));
    if (j.state === "ok") out.push(h("div", { "class": "panel pop fin" + (st.move ? " new" : ""), "data-end": "ok" }, h("div", { "class": "cheer" }, A.burst(), h("div", {}, U.who(art, "yay"), "解出來了！")), h("div", { css: { "text-align": "left" } }, rows, h("p", { "class": "sub" }, "驗算只看式子自己對不對；假設合不合理、題目有沒有讀錯，還是要你看。"))));
    else if (j.state === "bad") out.push(h("div", { "class": "panel rose", "data-end": "bad" }, h("div", { "class": "stack" }, U.bubble(art, "oops", false, [h("h2", {}, "有地方對不起來"), h("p", {}, "解答或檢查的式子有一個寫錯了，先不要相信這個答案。")]), rows,
      h("div", { "class": "row" }, btn("把沒過的地方告訴 AI", function () { copied(U.copy(pack(c, { bad: j.rows.filter(function (r) { return r.state === "bad"; }).map(function (r) { return r.line + "（" + r.say + "）"; }) })), "複製好了。貼給 AI，再把新的回答貼回來"); st.again = true; render(); }, "hot"), btn("檢查的式子自己改", function () { editChecks(c.id); })), st.again && getAnswer(c))));
    else out.push(h("div", { "class": "panel", "data-end": "none" }, h("div", { "class": "stack" }, U.bubble(art, "think", false, [h("h2", {}, "還沒驗過"), h("p", {}, j.rows.length ? "這些檢查程式都算不了，所以不能說這個答案是對的。" : "回答裡沒有可以算的檢查，所以不能說這個答案是對的。")]), rows, h("div", { "class": "row" }, btn("自己加一個檢查", function () { editChecks(c.id); }, "hot")))));
    out.push(h("div", { "class": "row" }, c.solved ? h("span", { "class": "tag done" }, "解完了・" + c.solved) : btn("懂了，標成解完", function () { finish(c.id, false); }, "hot", { "data-act": "solved" }), !c.solved && btn("還不太懂，明天再看", function () { finish(c.id, true); }), st.all ? null : btn("收起來，自己再解一次", function () { open[c.id] = { n: 1 }; render(); root.scrollTo(0, 0); }, "quiet")));
    return out;
  }
  function finish(id, hard) {
    var c = S.get(id), old = S.get(C.revId(id)), g = C.grade(old, hard ? 1 : 3, today());
    if (hard) g.due = C.plus(today(), 1);
    S.put([Object.assign({}, c, { rv: 1, solved: hard ? c.solved : today() }), Object.assign({ id: C.revId(id), t: "rev", card: id, c: old ? old.c : undefined }, g)]);
    open[id] = Object.assign(open[id] || {}, { move: false });
    render();
    U.toast(hard ? "好，明天會再出現在複習裡" : "解完一題！" + C.away(g.due, today()) + "再複習");
  }
  function editChecks(id) {
    var c = S.get(id), box = h("textarea", { value: (c.checks || []).join("\n"), rows: 6, "aria-label": "檢查，一行一個" }), out = h("div");
    U.dialog("檢查的式子", function (close) {
      function test() { U.clear(out); var j = K.judge(box.value.split("\n").filter(function (x) { return x.trim(); })); out.appendChild(h("ul", { "class": "lines checks" }, j.rows.map(function (r) { return h("li", { "class": r.state }, h("code", {}, r.line), h("div", { "class": "sub" }, r.say)); }))); }
      return [h("p", { "class": "sub" }, "一行一個。例如「代回：d(sin(x),x) = cos(x)」「極限：lim(式子,x,inf) = 0」「單位：式子 -> T ; B0=T, x=m」「數值：式子 = 3.2 nm ; L=50 nm」。"), box, btn("試算", test), out, h("div", { "class": "row end" }, btn("取消", close), btn("存起來", function () { S.put(Object.assign({}, S.get(id), { checks: box.value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean) })); close(); render(); }, "hot"))];
    });
  }

  // ------------------------------------------------------------ 考試
  function examLine(e) { return [e.left ? "還有 " + e.left + " 天" : "就是今天", e.todo ? "還有 " + e.todo + " 題沒解完" + (e.left > 1 ? "（每天 " + e.each + " 題）" : "") : "題目都解完了", e.extra ? "今天多排 " + e.extra + " 題" : ""].filter(Boolean).join("・"); }
  function exams() {
    var list = C.exams(S.map, today());
    return h("section", { "class": "panel exams", "data-exams": "1" }, h("div", { "class": "stack" }, h("div", { "class": "row apart" }, h("h2", {}, "考試"), btn("＋ 加考試", function () { editExam(""); })),
      list.length ? h("div", { "class": "list" }, list.map(function (e) { return h("button", { "class": "item", click: function () { editExam(e.exam.id); } }, h("span", { "class": "grow" }, h("b", {}, e.exam.name), h("span", { "class": "sub" }, examLine(e))), h("span", { "class": "tag" }, e.exam.date.slice(5).replace("-", "/"))); })) : h("p", { "class": "sub" }, "填了考試日期，考前 30 天會把到時候記不牢的提早再排一次，平均分到每一天。")));
  }
  function editExam(id) {
    var e = id ? S.get(id) : null, pick = {};
    ((e && e.subjs) || []).forEach(function (s) { pick[s] = 1; });
    U.dialog(e ? "改這場考試" : "加一場考試", function (close) {
      var name = h("input", { type: "text", value: e ? e.name : "", placeholder: "例如 資格考" }), date = h("input", { type: "date", value: e ? e.date : "", min: today() }), subs = h("div", { "class": "chips", role: "group", "aria-label": "考哪幾科" });
      subjects().forEach(function (s) { var b = h("button", { type: "button", "class": "chip", "aria-pressed": String(!!pick[s.id]), click: function () { pick[s.id] = !pick[s.id]; b.setAttribute("aria-pressed", String(!!pick[s.id])); } }, s.name); subs.appendChild(b); });
      return [h("label", { "class": "field" }, "名字", name), h("label", { "class": "field" }, "哪一天", date), h("span", { "class": "sub" }, "考哪幾科（都不選就是全部）"), subs,
        h("div", { "class": "row end" }, e && btn("刪掉", function () { S.drop(id); close(); render(); }, "bad"), btn("取消", close), btn("存起來", function () { if (!C.isDay(date.value)) { date.focus(); U.toast("選一個日期"); return; } var chosen = Object.keys(pick).filter(function (s) { return pick[s]; }); S.put(Object.assign({}, e || { id: C.id(), t: "exam" }, { name: name.value.trim() || "考試", date: date.value, subjs: chosen.length ? chosen : undefined })); close(); render(); }, "hot", { "data-act": "save-exam" }))];
    });
  }

  // ------------------------------------------------------------ 複習
  function viewReview() {
    var q = C.queue(S.map, today());
    if (!session) session = { done: 0, open: false, id: q.length ? q[0].card.id : "", said: "" };
    if (session.id && !q.some(function (x) { return x.card.id === session.id; })) { session.id = q.length ? q[0].card.id : ""; session.open = false; }
    if (!session.id) {
      var next = S.all("rev").filter(function (r) { var c = S.get(r.card); return c && c.rv && r.due > today(); }).map(function (r) { return r.due; }).sort()[0], any = cards(function (c) { return c.rv; }).length;
      page([h("h1", {}, "複習"), h("div", { "class": "panel empty mint flash" }, A.face("sm", "yay"), h("h2", {}, session.done ? "今天的看完了，" + session.done + " 題" : any ? "今天沒有要複習的" : "還沒有要複習的"), h("p", {}, next ? "下一題在" + C.away(next, today()) + "。" : any ? "" : "解完一題、或框下一條公式，就會自己排進來。"), h("a", { "class": "btn", href: "#/shelf" }, "回書架")), exams()]);
      return "複習";
    }
    var item = q.filter(function (x) { return x.card.id === session.id; })[0], c = item.card, art = artOf(c.subj), b = c.book && S.get(c.book), front, back;
    if (c.kind === "q") { front = [c.from && [eqBox("甲", c.from), eqBox("乙", c.to)], c.pic ? figure(c) : c.text && U.text(c.text)]; back = [c.anstex ? U.tex(c.anstex, true) : c.ans ? h("code", {}, c.ans) : h("p", { "class": "sub" }, "這一題還沒有解答"), c.steps && h("details", {}, h("summary", {}, "看每一步（" + c.steps.length + " 步）"), h("ul", { "class": "lines" }, c.steps.map(function (s) { return h("li", {}, s.say && U.text(s.say), s.tex && U.tex(s.tex, true)); })))]; }
    else { front = [h("h2", {}, c.title || (c.kind === "eq" ? "這一頁的公式是什麼？" : C.name(c))), h("p", { "class": "sub" }, [b && b.title, c.page && "第\u00a0" + c.page + "\u00a0頁"].filter(Boolean).join("・"))]; back = [c.tex ? U.tex(c.tex, true) : c.pic && figure(c), c.text && (c.kind !== "eq" || !c.pic) && U.text(c.text)]; }
    var today_ = today();
    page([h("div", { "class": "row apart flash" }, h("h1", {}, "複習"), h("span", { "class": "sub" }, "還有 " + q.length + " 題" + (item.exam ? "・為了" + item.exam : ""))), h("div", { "class": "stack flash" }, h("div", { "class": "panel sky" }, U.bubble(art, session.open ? "" : "think", false, front)),
      session.open ? [h("div", { "class": "panel" }, h("div", { "class": "stack" }, back, h("a", { href: "#/card/" + c.id }, "打開這一張"))), h("div", { "class": "grades", role: "group", "aria-label": "記得多少" }, [["忘了", "bad"], ["有點難", ""], ["記得", "hot"], ["很簡單", ""]].map(function (g, i) { return btn([g[0], h("small", {}, i ? C.away(C.grade(item.rev, i + 1, today_).due, today_) : "等一下再看")], function () { rate(i + 1); }, g[1], { "data-grade": i + 1 }); }))]
        : btn("想好了，看答案", function () { session.open = true; render(); }, "hot wide", { "data-act": "flip" })), !session.open && exams()]);
    return "複習";
  }
  function rate(g) {
    var id = session.id, old = S.get(C.revId(id)), r = C.grade(old, g, today());
    S.put(Object.assign({ id: C.revId(id), t: "rev", card: id, c: old ? old.c : undefined }, r));
    if (g > 1) session.done++;
    var q = C.queue(S.map, today()).filter(function (x) { return x.card.id !== id; });       // 剛說忘了的：先看別題，最後再回來
    session.id = q.length ? q[0].card.id : g === 1 ? id : ""; session.open = false;
    render();
  }

  // ------------------------------------------------------------ 設定
  var HOME = "github.com/Yeep112/Lemma";
  var TONES = [["rose", "櫻花", "#fbe3ec"], ["mint", "薄荷", "#ddf3ea"], ["sky", "天空", "#dceefb"], ["lav", "薰衣草", "#ece6fb"], ["lemon", "檸檬", "#fff3d6"]];
  function viewSettings() {
    function choice(label, key, or, list) { return h("div", { "class": "stack" }, h("span", { "class": "sub" }, label), h("div", { "class": "chips", role: "group", "aria-label": label }, list.map(function (o) { return h("button", { "class": "chip", "aria-pressed": String(S.pref(key, or) === o[0]), css: o[2] ? { background: o[2], color: "#2b2440", "box-shadow": S.pref(key, or) === o[0] ? "0 0 0 3px var(--hot)" : "none" } : {}, click: function () { S.setPref(key, o[0]); look(); render(); } }, o[1]); }))); }
    function part(title, kids) { return h("section", { "class": "panel" }, h("div", { "class": "stack" }, h("h2", {}, title), kids)); }
    var face = S.pref("face", ""), space = h("p", { "class": "sub" });
    if (S.pc && !S.demo) S.api("/api/space").then(function (r) { space.textContent = "書 " + r.books.count + " 本，" + C.size(r.books.bytes) + "；圖 " + r.pics.count + " 張，" + C.size(r.pics.bytes) + "。"; }, function () {});
    else if (root.navigator.storage && root.navigator.storage.estimate) root.navigator.storage.estimate().then(function (e) { if (e.usage) space.textContent = "這台裝置上用了大約 " + C.size(e.usage) + "。"; }, function () {});
    page([h("h1", {}, "設定"),
      part("外觀", [choice("顏色", "tone", "rose", TONES), h("div", { "class": "stack" }, h("span", { "class": "sub" }, "深淺"), U.seg("深淺", [["auto", "跟著系統"], ["light", "淺色"], ["dark", "夜空"]], S.pref("theme", "auto"), function (v) { S.setPref("theme", v); look(); render(); })),
        h("div", { "class": "row" }, h("div", { "class": "who", css: { width: "84px" } }, U.who("sc", "").firstChild), h("div", { "class": "grow stack" }, h("p", {}, "解題時說話的角色"), h("div", { "class": "row" }, btn(face ? "換一張" : "用自己的角色圖片", function () { U.choose("image/*", false, function (f) { U.shrink(f, 640).then(function (b) { return S.savePic(b); }).then(function (id) { S.setPref("face", id); render(); }, function (e) { U.toast(e.message); }); }); }), face && btn("用回原本的小角色", function () { S.setPref("face", ""); render(); }, "quiet")), h("p", { "class": "sub" }, "圖片由你自己選，請確認你有權使用。只存在你自己的裝置，Lemma 不會傳給任何人。")))]),
      Y.on ? part("和電腦同步", phoneSide()) : S.pc && !S.demo ? part("手機", pcSide()) : null, S.pc && !S.demo ? part("Claude", aiSide()) : null,
      part("科目", [h("p", { "class": "sub" }, "內建九科，也可以自己加。"), h("div", { "class": "chips" }, subjects().map(function (s) { return s.own ? h("button", { "class": "chip", click: function () { editSubject(s.id); } }, s.name + " ✎") : h("span", { "class": "tag" }, s.name); }), btn("＋ 加一科", function () { editSubject(""); }))]),
      part("資料", [S.pc ? [h("p", {}, "放在這台電腦的 " + S.info.dataDir), S.info.place === "sync" && h("p", { "class": "sub" }, "這個資料夾會同步：那個空間的管理者和一起用的人看得到。"), h("div", { "class": "row" }, btn("打開資料夾", function () { S.api("/api/open-folder", {}); }), btn("換資料夾…", moveFolder, "", { "data-act": "folder" }), !S.info.dataDirIsDefault && btn("搬回原本的位置", function () { askMove({ do: "default" }); }, "quiet"))] : h("p", {}, Y.on ? "這支手機留一份，沒有網路也看得到；電腦上也有一份。" : "只存在這台裝置的瀏覽器裡。移除主畫面的圖示、清除網站資料，內容就不在了，所以請偶爾匯出備份。"), space,
        h("div", { "class": "row" }, btn("匯出備份", function () { S.backup().then(function (b) { U.save(b, "lemma-backup-" + today() + ".json"); }); }), btn("匯入備份", function () { U.choose(".json,application/json", false, function (f) { f.text().then(S.restore).then(function (r) { U.toast("放回 " + r.items + " 項、" + r.pics + " 張圖"); render(); }, function (e) { U.toast(e.message); }); }); })), h("p", { "class": "sub" }, "備份有筆記、題目、解答、複習進度和圖，沒有書的 PDF，也沒有加密。匯入是合併，不會蓋掉比較新的。"),
        S.pc ? h("details", { "data-wipe": "pc" }, h("summary", {}, "怎麼全部刪掉"), U.lines([S.info.ai !== "off" && "先在上面「Claude」那一欄關掉連線。", "把 Lemma 關掉（右下角有小圖示的話，也在那裡結束）。", "刪掉放資料的資料夾：" + S.info.dataDir, !S.info.dataDirIsDefault && "換過資料夾的話，原本那一份還在，也要自己刪。", "刪掉 %LOCALAPPDATA%\\Lemma（設定、每天的備份）。", "和手機同步過的話，手機上那一份要在手機的 Lemma 裡刪。"].filter(Boolean))) : !S.demo && h("div", { "class": "row" }, btn("把這台裝置上的全部刪掉…", wipe, "quiet", { "data-act": "wipe" }))]),
      part("誰看得到我的資料", [U.lines(["書、筆記、題目只在你自己的裝置。頁面被瀏覽器的規則限制成只能連自己，連不到別的網站。", S.pc && S.info.ai === "all" ? "Claude 的連線開著：看得到待解的題目（字和圖）、推導用到的式子、你改過要它重解的假設、它自己那些檢查的結果、你勾了「給 Claude 看」的筆記，和它們的書名、頁碼。送出去的收不回來。" : S.pc && S.info.ai === "in" ? "Claude 的連線只收不給：解好的題目可以存進來，它看不到 Lemma 裡的東西。" : "沒有接 AI。只有你自己按「複製」、自己貼過去的東西，AI 才看得到。", "Yeep Hub 的卡片只有幾題的數字，沒有書名和題目。", S.pc ? (S.info.lock === "on" ? "Windows 防火牆擋著 Lemma 往外的連線。" : "想讓 Windows 直接擋住 Lemma 往外的連線：雙擊資料夾裡的「設定防火牆.bat」（只要一次）。") : "換手機、弄丟手機：拿到你解鎖的手機的人就看得到。"])]),
      part("關於", [h("p", {}, "Lemma v" + root.LEMMA_VERSION + "・Yeep112 做的・免費，不用註冊"), h("p", { "class": "sub" }, "開放原始碼（MIT 授權），不提供擔保：解答和驗算可能有錯，重要的請自己再確認一次。"), h("div", { "class": "stack" }, h("p", {}, "回報問題、隱私的完整說明、授權全文都在 "), h("code", { "class": "path" }, HOME), h("div", { "class": "row" }, btn("複製網址", function () { copied(U.copy(HOME), "複製好了，貼到瀏覽器的網址列"); })), h("p", { "class": "sub" }, "在 Issues 寫的每個人都看得到，請不要貼課本的內容或個人資料。")), h("details", {}, h("summary", {}, "這版有哪些新功能"), (root.LEMMA_NEWS || []).slice(0, 3).map(function (v) { return [h("p", { "class": "label" }, "v" + v.version + "・" + v.date), U.lines(v.notes)]; })), h("details", {}, h("summary", {}, "用到的開源程式和字型"), U.lines(["pdf.js（Mozilla，Apache-2.0）：畫 PDF 的頁面", "KaTeX（MIT）：顯示公式", "jf open 粉圓的部分字集（SIL OFL 1.1）：介面的字型", "FSRS：公開的複習排程方法"]))])]);
    return "設定";
  }
  function wipe() {
    U.dialog("全部刪掉？", function (close) {
      var sure = h("input", { type: "checkbox" }), wait = h("p", { "class": "sub", role: "status" }), go = btn("全部刪掉", function () {
        go.disabled = true; wait.textContent = "刪除中…";
        S.wipe().then(function () { root.location.hash = ""; root.location.reload(); }, function (e) { wait.textContent = e.message; go.disabled = !sure.checked; });
      }, "", { disabled: true, "data-act": "wipe-go" });
      sure.addEventListener("change", function () { go.disabled = !sure.checked; });
      return [h("p", {}, "這台裝置上的書、筆記、題目、解答、複習進度和設定都會不見，救不回來。" + (Y.on ? "和電腦的配對也會拿掉；電腦上的那一份不會動。" : "")), h("p", { "class": "sub" }, "想留著的話，先按「匯出備份」（沒有書的 PDF）。"), h("label", { "class": "row" }, sure, "我知道刪掉就沒有了"), wait, h("div", { "class": "row end" }, btn("先不要", close, "hot"), go)];
    });
  }
  /** 換資料夾：先選，說清楚會怎樣，按了才搬（電腦那邊也只搬到剛剛選的那一個）。 */
  function moveFolder() { askMove({ do: "pick" }); }
  function askMove(body) {
    U.toast(body.do === "pick" ? "在跳出來的視窗選資料夾" : "看一下…");
    S.api("/api/folder", body).then(function (p) {
      if (p.say) { U.toast(p.say); return; }
      if (!p.folder) return;
      U.dialog("搬到這個資料夾？", function (close) {
        var go = btn("搬過去", start, "hot", { "data-act": "move" }), wait = h("p", { "class": "sub", role: "status" }), timer = 0;
        function start() {
          go.disabled = true; wait.textContent = "開始搬…";
          timer = root.setInterval(function () { S.api("/api/folder").then(function (n) { if (n.total) wait.textContent = "搬了 " + C.size(n.done) + "／" + C.size(n.total) + "，先不要關掉 Lemma"; }, function () {}); }, 700);
          S.api("/api/folder", { do: "move" }).then(function (r) { root.clearInterval(timer); close(); if (r.info) { S.info = r.info; S.rev = r.rev; } render(); U.toast(r.say || "搬好了。原本那一份還留著，確定沒問題再自己刪。"); }, function (e) { root.clearInterval(timer); go.disabled = false; wait.textContent = e.message; });
        }
        return [h("p", { "class": "path" }, p.folder), p.place === "sync" && h("p", { "class": "panel rose", "data-warn": "1" }, "這個資料夾會同步。你的書、筆記、解答、複習進度都會放進去，那個空間的管理者和一起用的人看得到，而且沒有加密。"), h("p", {}, p.has ? "裡面已經有 Lemma 的資料，會合在一起：同一題留比較新的那一版。" : "書、筆記、解答、圖全部放過去，之後都存在那裡。"), h("p", { "class": "sub" }, "要搬 " + C.size(p.bytes) + "，那裡還有 " + C.size(p.free) + "。原本那一份不會刪。"), wait, h("div", { "class": "row end" }, btn("先不要", close), go)];
      });
    }, function (e) { U.toast(e.message); });
  }
  /** 選的資料夾不見了（外接硬碟沒插、同步還沒好）：不能當作書架是空的。 */
  function lost() {
    page([h("h1", {}, "找不到放書的資料夾"), h("div", { "class": "panel rose" }, h("div", { "class": "stack" }, h("p", { "class": "path" }, S.info.dataDir), h("p", {}, "可能是外接硬碟沒有插，或同步的程式還沒開。找到之前先不要存東西，免得變成兩份。"),
      h("div", { "class": "row" }, btn("再找一次", function () { S.api("/api/folder", { do: "retry" }).then(function (r) { if (r.ok) root.location.reload(); else U.toast("還是找不到"); }); }, "hot"), btn("改用原本的位置", function () { S.api("/api/folder", { do: "forget" }).then(function () { root.location.reload(); }); }))))]);
  }
  function editSubject(id) {
    var s = id && S.get(id), pick = (s && s.art) || "ot";
    U.dialog(s ? "改這一科" : "加一科", function (close) {
      var name = h("input", { type: "text", value: s ? s.name : "", placeholder: "例如 半導體物理" }), arts = h("div", { "class": "chips" });
      function fill() { U.clear(arts); A.NAMES.forEach(function (a) { arts.appendChild(h("button", { type: "button", "class": "chip", "aria-pressed": String(a === pick), "aria-label": "圖案：" + (C.SUBJECTS.filter(function (x) { return x[0] === a; })[0] || ["", a])[1], css: { width: "64px", height: "76px", padding: "4px", "border-radius": "14px" }, click: function () { pick = a; fill(); } }, A.face(a, ""))); }); }
      fill();
      return [h("label", { "class": "field" }, "名字", name), h("span", { "class": "sub" }, "用哪一種圖案"), arts, h("div", { "class": "row end" }, s && btn("刪掉", function () { S.drop(id); close(); render(); }, "bad"), btn("取消", close), btn("存起來", function () { if (!name.value.trim()) { name.focus(); return; } S.put(Object.assign({}, s || { id: C.id(), t: "subj" }, { name: name.value.trim(), art: pick })); close(); render(); }, "hot"))];
    });
  }
  function pcSide() {
    var box = h("div", { "class": "stack" }, h("div", { "class": "bones", role: "status", "aria-label": "讀取中" })), last = "";
    function show(p) {
      var key = JSON.stringify([p.on, p.url, p.problem, p.link, p.code, p.devices.map(function (d) { return d.id; })]);
      if (key === last) return;
      last = key;
      function act(what, id) { return function () { S.api("/api/phone", { do: what, id: id }).then(show, function (e) { U.toast(e.message); }); }; }
      U.add(U.clear(box), [h("p", {}, p.on ? "手機連得到這台電腦了（Lemma 開著的時候）。" : "手機可以看書、看解答、複習，走你自己的 Tailscale，不經過別人的伺服器。"), p.problem && h("p", { css: { color: "var(--bad)" } }, p.problem), p.link && btn("打開網頁", act("link")),
        p.on ? [p.url && qr(p.url), h("p", { "class": "sub" }, "手機掃這個 QR code（手機也要開著 Tailscale），加到主畫面，再從主畫面打開，輸入配對碼。"), p.code ? h("p", { css: { "font-size": "30px", "letter-spacing": "4px" } }, p.code.slice(0, 4) + " " + p.code.slice(4)) : btn("產生配對碼", act("code"), "hot"), p.devices.map(function (d) { return h("div", { "class": "row apart" }, h("span", {}, d.name + "（" + d.since + " 配對）"), btn("移除", act("remove", d.id), "quiet")); }), S.info.canStay && h("label", { "class": "tick" }, h("input", { type: "checkbox", checked: !!S.info.stay, "data-stay": "1", on: { change: function (e) { S.api("/api/stay", { on: e.target.checked }).then(function (r) { S.info.stay = r.stay; }, function (x) { U.toast(x.message); }); } } }), h("span", {}, "關掉視窗也能同步", h("span", { "class": "sub" }, "（留在右下角的小圖示，登入 Windows 時自己在背景打開；這時 Claude 只能存題目進來，看不到東西）"))), btn("關掉手機連線", act("off"), "quiet")] : btn("打開手機連線", act("on"), "hot")]);
    }
    S.api("/api/phone").then(show, function () {});
    phonePoll = root.setInterval(function () { if (!doc.hidden) S.api("/api/phone").then(show, function () {}); }, 4000);
    return box;
  }
  var DID = { save_solution: "存進一題", list_questions: "看了待解的有哪些", get_question: "看了", submit_answer: "放回解答", list_notes: "看了勾選的筆記", get_picture: "看了圖", submit_tex: "補上公式", add_note: "存進筆記" };
  function aiSide() {
    var box = h("div", { "class": "stack" }, h("div", { "class": "bones", role: "status", "aria-label": "讀取中" })), last = "";
    function show(p) {
      var key = JSON.stringify([p.mode, p.added, p.log, p.say, Math.floor(p.seen / 60000)]), n = cards(function (c) { return c.ai && c.kind !== "q"; }).length;
      if (key === last) return;
      last = key;
      if (S.info.ai !== p.mode) S.info.ai = p.mode;
      function act(body) { return function () { S.api("/api/ai", body).then(show, function (e) { U.toast(e.message); }); }; }
      U.add(U.clear(box), [U.seg("Claude 的連線", [["off", "關掉"], ["in", "只收解好的題目"], ["all", "也可以看題目"]], p.mode, function (m) { act({ do: "mode", mode: m })(); }, "ai"),
        h("p", {}, { off: "打開之後，你在任何 Claude 對話裡解的題目，過程和詳解都可以存進來。", "in": "在任何 Claude 對話裡解的題目會存進來。Claude 看不到 Lemma 裡的任何東西。", all: "除了收題目，Claude 還看得到這些：" }[p.mode]),
        p.mode === "all" && U.lines(["待解的題目：字、圖，推導題的兩條式子；你按「照我改的重新問」的那一題，還有你改過的假設", "你勾了「給 Claude 看」的筆記和公式" + (n ? "（現在有 " + n + " 張）" : "（現在沒有）"), "它們的書名和頁碼"]),
        p.mode === "all" && h("p", { "class": "sub" }, "它放回解答後，會知道自己寫的檢查哪幾條沒過，可以馬上重解。看不到：整本書、沒勾的筆記、解過的題目、你自己寫的答案、從圖讀出來的數據。送出去的收不回來；你另外叫 AI 讀資料夾或看螢幕，Lemma 擋不了。"),
        p.mode !== "off" && [h("div", { "class": "row" }, p.added ? h("span", { "class": "tag done" }, "Claude Desktop 已經加好") : btn("加進 Claude Desktop", act({ do: "add" }), "hot", { "data-act": "add-claude" }), n > 0 && p.mode === "all" && btn("全部取消勾選", function () { S.put(cards(function (c) { return c.ai; }).map(function (c) { return Object.assign({}, c, { ai: undefined }); })); last = ""; show(p); }, "quiet")),
          h("p", { "class": "sub" }, p.added ? "加好之後要把 Claude 重新打開一次。" + (p.seen ? "上次連進來：" + when(p.seen) : "還沒連進來過。") : "只會在 Claude Desktop 的設定裡加 lemma 這一項，其他的不動。"), p.say && h("p", { role: "status", css: { color: "var(--bad)" } }, p.say),
          p.log.length > 0 && h("details", {}, h("summary", {}, "Claude 做過什麼（最近 " + p.log.length + " 次）"), h("ul", { "class": "lines" }, p.log.map(function (r) { var c = r.id && S.get(r.id); return h("li", {}, when(r.at) + "　" + (DID[r.do] || r.do) + (c ? "：" + C.name(c).slice(0, 60) : "")); })), btn("清掉紀錄", act({ do: "forget" }), "quiet"))]]);
    }
    function look() { S.api("/api/ai").then(function (p) { show(Object.assign({ say: "" }, p)); }, function () {}); }
    look();
    root.addEventListener("focus", look, { once: true });
    return box;
  }
  function when(t) { var d = new Date(t); return (C.day(d) === today() ? "今天" : (d.getMonth() + 1) + "/" + d.getDate()) + " " + d.toTimeString().slice(0, 5); }
  function qr(url) { var m = root.LemmaQR.path(root.LemmaQR.matrix(url)), s = doc.createElementNS("http://www.w3.org/2000/svg", "svg"), p = doc.createElementNS("http://www.w3.org/2000/svg", "path"); s.setAttribute("viewBox", "0 0 " + m.size + " " + m.size); s.setAttribute("role", "img"); s.setAttribute("aria-label", "手機要掃的 QR code"); s.style.width = "190px"; s.style.background = "#fff"; p.setAttribute("d", m.d); p.setAttribute("fill", "#000"); s.appendChild(p); return s; }
  function phoneSide() {
    if (!Y.paired) {
      var code = h("input", { type: "text", inputmode: "numeric", autocomplete: "off", placeholder: "8 位數字", "aria-label": "配對碼" }), say = h("p", { role: "status", css: { color: "var(--bad)" } });
      return h("form", { "class": "stack", on: { submit: function (e) { e.preventDefault(); say.textContent = ""; Y.pair(code.value, /iPad/.test(root.navigator.userAgent) ? "iPad" : /iPhone/.test(root.navigator.userAgent) ? "iPhone" : BY).then(function () { U.toast("配對好了，正在同步"); to("#/shelf"); }, function (x) { say.textContent = x.message; }); } } }, h("p", {}, "在電腦的 Lemma「設定 → 手機」按「產生配對碼」，輸入這裡。"), code, btn("配對", undefined, "hot", { type: "submit" }), say);
    }
    return [h("p", {}, Y.busy ? "同步中…" : Y.problem ? "還沒同步：" + Y.problem : Y.last ? "同步好了（" + new Date(Y.last).toTimeString().slice(0, 5) + "）" : "等著同步"), btn("現在同步", function () { Y.run(); })];
  }

  function viewPlot(id) {
    var c = S.get(id);
    if (!c || !c.pic) { root.setTimeout(function () { to(c ? "#/card/" + id : "#/cards"); }, 0); return ""; }
    plot = P.show(main, id, to);
    return "圖";
  }

  // ------------------------------------------------------------ 讀書
  function viewRead(id, no) {
    var b = S.get(id);
    if (!b) { root.setTimeout(function () { to("#/shelf"); }, 0); return ""; }
    reader = R.show(main, b, Math.max(1, parseInt(no, 10) || 1), { leave: function () { to("#/shelf"); }, card: function (cid) { to("#/card/" + cid); } });
    return "讀書";
  }

  var VIEWS = { shelf: viewShelf, cards: viewCards, card: viewCard, review: viewReview, settings: viewSettings, read: viewRead, plot: viewPlot,
    topics: function () { return T.list(ctx); }, topic: function (id) { return T.view(ctx, id); } };
  var ctx = { page: page, to: to, cards: cards };

  // ------------------------------------------------------------ 打開
  doc.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "k" || e.key === "K")) { e.preventDefault(); palette(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || !session || doc.querySelector("dialog[open]") || !/^#\/review/.test(root.location.hash)) return;
    if (!session.open && session.id && (e.key === " " || e.key === "Enter") && !/^(A|BUTTON)$/.test(doc.activeElement.tagName)) { e.preventDefault(); session.open = true; render(); } else if (session.open && /^[1-4]$/.test(e.key)) rate(+e.key);
  });
  var overs = 0;
  function files(e) { return e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0; }
  doc.addEventListener("dragenter", function (e) { if (files(e)) { overs++; doc.body.classList.add("drop"); } });
  doc.addEventListener("dragleave", function (e) { if (files(e) && --overs <= 0) { overs = 0; doc.body.classList.remove("drop"); } });
  doc.addEventListener("dragover", function (e) { if (files(e)) e.preventDefault(); });
  doc.addEventListener("drop", function (e) { if (!files(e)) return; e.preventDefault(); overs = 0; doc.body.classList.remove("drop"); if (Y.on) return; if (reader) to("#/shelf"); takeBooks([].slice.call(e.dataTransfer.files)); });
  root.addEventListener("hashchange", render);
  root.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", look);

  function start() {
    var demo = /[?&]demo\b/.test(root.location.search) && !Y.on;
    (demo ? D.open(S) : S.open()).then(function () {
      if (S.pc) S.judge = function (list) {            // Claude 剛放回來的解答：這裡算檢查（算式只有畫面會算），把那一題的結果交回去
        list.forEach(function (x) { S.api("/api/ai-checked", { id: x.id, u: x.u, rows: K.judge(x.checks).rows.map(function (r) { return { check: r.line, result: r.state, why: r.say }; }) }).catch(function () {}); });
      };
      S.on = function (what, go) { if (what === "go") { if (go.view && VIEWS[go.view]) to("#/" + go.view); return; } if (what === "save") { banner(); if (Y.on) Y.soon(); return; } look(); refresh(); };
      look(); render();
      Y.tell = function (what) { if (what === "book" && !reader && !doc.querySelector("dialog[open]") && /^(#\/shelf)?$/.test(root.location.hash)) render(); else if ((what === "done" || what === "pic") && /^#\/settings/.test(root.location.hash) && !typing()) render(); };
      if (!demo) Y.start().then(function () { if (Y.on && !Y.paired && !S.all("book").length) render(); });
      if (!S.pc && !demo && "serviceWorker" in root.navigator && /^https?:$/.test(root.location.protocol)) root.navigator.serviceWorker.register("sw.js").then(function () { var had = !!root.navigator.serviceWorker.controller; root.navigator.serviceWorker.addEventListener("controllerchange", function () { if (had) U.toast("Lemma 有新版", "換過去", function () { root.location.reload(); }); had = true; }); }).catch(function () {});
    }).catch(function (e) { page([h("h1", {}, "打不開"), h("p", {}, e.message || String(e)), h("p", { "class": "sub" }, "私密瀏覽、或關掉網站資料的瀏覽器不能存東西；換一般視窗再開。")]); doc.documentElement.dataset.ready = "1"; });
  }
  start();
})(self);
