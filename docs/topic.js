/* Lemma — 統整：一個主題，各本書並排。每本書有三塊：目錄裡的章節、框下來的公式、筆記、題目，再按一下才翻整本書的內文。都在這台裝置上找，不接 AI。
 * 網址：#/topics、#/topic/<代號>。ctx 是 app.js 給的共用函式。 */
(function (root) {
  "use strict";
  var doc = root.document, S = root.LemmaStore, C = root.LemmaCore, U = root.LemmaUI, R = root.LemmaRead, h = U.h, btn = U.btn, T = {}, tocs = {}, run = null;

  /** 打了一種說法 → 其他書可能用的說法。 */
  T.alike = function (words) {
    var low = String(words || "").toLowerCase(), out = [];
    (root.LEMMA_TERMS || []).forEach(function (g) { if (g.some(function (w) { return low.indexOf(w) >= 0; })) g.forEach(function (w) { if (low.indexOf(w) < 0 && out.indexOf(w) < 0) out.push(w); }); });
    return out.slice(0, 8);
  };
  T.words = function (t) { return t.words || t.name; };
  T.stop = function () { if (run) { run.stop(); run = null; } };

  T.list = function (ctx) {
    var all = S.all("topic").sort(function (a, b) { return b.u - a.u; }), name = h("input", { type: "text", placeholder: "例如 穿透深度", "aria-label": "主題" });
    function add() { var v = name.value.trim(), t; if (!v) { name.focus(); return; } t = S.put({ id: C.id(), t: "topic", name: v.slice(0, 80), words: [v].concat(T.alike(v)).join("、").slice(0, 400) }); ctx.to("#/topic/" + t.id); }
    ctx.page([h("h1", {}, "統整"), h("div", { "class": "panel" }, h("form", { "class": "stack", on: { submit: function (e) { e.preventDefault(); add(); } } }, h("label", { "class": "field" }, "想把哪個主題放在一起看？", name), h("div", { "class": "row" }, btn("各本書並排", undefined, "hot", { type: "submit", "data-act": "topic" }), h("span", { "class": "sub" }, "中文、英文的說法會一起找")))),
      all.length ? h("div", { "class": "list" }, all.map(function (t) { var g = C.terms(T.words(t)), n = ctx.cards(function (c) { return C.about(c, g); }).length; return h("a", { "class": "item", href: "#/topic/" + t.id }, h("span", { "class": "grow" }, h("b", {}, t.name), h("span", { "class": "sub" }, n ? n + " 張筆記、公式、題目" : "還沒有相關的筆記，可以翻書的內文"))); }))
        : h("p", { "class": "sub" }, "把散在好幾本書裡、講同一件事的公式、筆記、題目排在一起看，準備資格考最有用。")]);
    return "統整";
  };

  T.view = function (ctx, id) {
    var t = S.get(id);
    T.stop();
    if (!t) { ctx.page([h("h1", {}, "找不到這個主題"), h("a", { "class": "btn", href: "#/topics" }, "回統整")]); return "統整"; }
    var terms = C.terms(T.words(t)), hits = ctx.cards(function (c) { return !c.of && C.about(c, terms); }), books = S.all("book"), by = {}, ORDER = { eq: 0, note: 1, q: 2, fig: 3 };
    hits.forEach(function (c) { var k = c.book && S.get(c.book) ? c.book : ""; (by[k] = by[k] || []).push(c); });
    var cols = books.filter(function (b) { return by[b.id] || S.here(b.id); }).sort(function (a, b) { return (by[b.id] || []).length - (by[a.id] || []).length || a.c - b.c; }), grid = h("div", { "class": "cols" }), more = {}, note = h("p", { "class": "sub", role: "status" });
    function card(c) {
      return h("a", { "class": "one " + c.kind, href: "#/card/" + c.id }, h("span", { "class": "label" }, { eq: "公式", note: "筆記", q: "題目", fig: "圖" }[c.kind] + (c.page ? "・第 " + c.page + " 頁" : "")), h("b", {}, C.pieces(C.name(c)).map(function (p) { return p.m ? U.tex(p.m) : p.t; })), c.kind === "eq" && c.tex ? U.tex(c.tex, true) : c.kind === "eq" && c.pic ? U.pic(c.pic, C.name(c), "shot") : c.kind === "q" && c.anstex ? U.tex(c.anstex, true) : c.kind === "fig" && c.pic ? U.pic(c.pic, C.name(c), "shot asis") : c.text && c.title && U.text(c.text.length > 220 ? c.text.slice(0, 220).replace(/\$[^$]*$/, "") + "…" : c.text, "clip"));
    }
    function column(b) {
      var list = (by[b ? b.id : ""] || []).sort(function (x, y) { return ORDER[x.kind] - ORDER[y.kind] || (x.page || 0) - (y.page || 0); }), toc = h("div", { "class": "found-in" }), body = h("div", { "class": "found-in" });
      if (b) more[b.id] = { toc: toc, body: body, n: 0 };
      return h("section", { "class": "col", "data-col": b ? b.id : "none" }, h("h2", {}, b ? b.title : "沒有綁書的"), toc, list.map(card), body);
    }
    function jump(b, no, text) { return h("a", { "class": "spot", href: "#/read/" + b.id + "/" + no }, h("span", { "class": "grow" }, text), h("span", { "class": "sub" }, "第\u00a0" + no + "\u00a0頁")); }
    function has(s) { s = s.toLowerCase(); return terms.some(function (g) { return g.every(function (w) { return s.indexOf(w) >= 0; }); }); }
    function chapters() {      // 目錄：每本書讀一次就記著
      return cols.reduce(function (p, b) {
        return p.then(function () { if (!S.here(b.id)) return []; return tocs[b.id] || R.open(b.id).then(function (pdf) { return pdf.outline().then(function (rows) { pdf.close(); return (tocs[b.id] = rows); }); }); }).then(function (rows) {
          rows.filter(function (r) { return r.page && has(r.title); }).slice(0, 6).forEach(function (r, i) { if (!i) more[b.id].toc.appendChild(h("div", { "class": "label" }, "目錄")); more[b.id].toc.appendChild(jump(b, r.page, r.title)); });
        }).catch(function () {});
      }, Promise.resolve());
    }
    function inside() {        // 內文：一本一本翻，邊找邊列；可以停
      var dead = false, live = null, left = cols.filter(function (b) { return S.here(b.id); });
      T.stop();
      run = { stop: function () { dead = true; if (live) live.stop(); } };
      bRead.disabled = true;
      left.forEach(function (b) { U.clear(more[b.id].body); more[b.id].n = 0; });
      left.reduce(function (p, b, i) {
        return p.then(function () {
          if (dead) return null;
          note.textContent = "翻《" + b.title + "》（" + (i + 1) + "／" + left.length + "）…";
          return R.open(b.id).then(function (pdf) {
            return terms.reduce(function (q, g) {
              return q.then(function () { if (dead) return 0; live = pdf.find(g.join(" "), function (x) { var m = more[b.id]; if (dead || m.n >= 8 || m.body.querySelector('[href$="/' + x.page + '"]')) return; if (!m.n++) m.body.appendChild(h("div", { "class": "label" }, "內文")); m.body.appendChild(jump(b, x.page, x.near)); if (m.n >= 8) live.stop(); }); return live.done; });
            }, Promise.resolve()).then(function () { pdf.close(); }, function () { pdf.close(); });
          });
        }).catch(function () {});
      }, Promise.resolve()).then(function () { if (dead) return; var n = left.reduce(function (s, b) { return s + more[b.id].n; }, 0); note.textContent = n ? "翻完了，每本書先列前面 8 個地方。" : "翻完了，書的內文裡沒有找到。掃描的書裡面沒有字，找不到是正常的。"; bRead.disabled = false; run = null; });
    }
    function edit() {
      U.dialog("改這個主題", function (close) {
        var name = h("input", { type: "text", value: t.name }), words = h("textarea", { rows: 4, value: T.words(t) }), like = h("div", { "class": "chips" });
        function fill() { U.clear(like); T.alike(words.value).forEach(function (w) { like.appendChild(h("button", { type: "button", "class": "chip", click: function () { words.value = words.value.trim() + "、" + w; fill(); } }, "＋ " + w)); }); }
        words.addEventListener("input", fill); fill();
        return [h("label", { "class": "field" }, "名字", name), h("label", { "class": "field" }, "要找的字（用「、」分開，有一個就算）", words), like, h("div", { "class": "row end" }, btn("刪掉主題", function () { S.drop(id); close(); ctx.to("#/topics"); U.toast("刪掉了，筆記都還在", "復原", function () { S.put(t); ctx.to("#/topic/" + id); }); }, "bad"), btn("取消", close), btn("存起來", function () { S.put(Object.assign({}, S.get(id), { name: name.value.trim() || t.name, words: words.value.trim() || t.name })); close(); ctx.to("#/topic/" + id); }, "hot"))];
      });
    }
    /** 整理成一則筆記：照書分開列，附頁碼和連得回去的名字。只是排在一起，不替使用者下結論。 */
    function merge() {
      var lines = cols.concat(by[""] ? [null] : []).map(function (b) { var l = by[b ? b.id : ""] || []; return l.length ? "【" + (b ? b.title : "其他") + "】\n" + l.map(function (c) { return "・" + C.name(c) + (c.page ? "（第 " + c.page + " 頁）" : "") + (c.tex ? "\n$$" + c.tex + "$$" : c.anstex ? "\n$$" + c.anstex + "$$" : c.kind === "note" && c.text && c.title ? "\n" + c.text : ""); }).join("\n") : ""; }).filter(Boolean).join("\n\n"), c = S.put({ id: C.id(), t: "card", kind: "note", title: "統整：" + t.name, text: lines, subj: hits[0] && hits[0].subj });
      ctx.to("#/card/" + c.id); U.toast("排成一則筆記了，接著寫自己的話");
    }
    var bRead = btn("翻書的內文", inside, "", { "data-act": "inside" });
    ctx.page([h("div", { "class": "row apart top" }, h("div", { "class": "grow" }, h("nav", { "class": "crumbs", "aria-label": "目前位置" }, h("a", { href: "#/topics" }, "統整")), h("h1", {}, t.name)), btn("改", edit)),
      h("p", { "class": "sub" }, "找：" + terms.map(function (g) { return g.join(" "); }).join("、")), h("div", { "class": "row" }, cols.length > 0 && bRead, hits.length > 0 && btn("排成一則筆記", merge), note), grid,
      !hits.length && h("p", { "class": "sub" }, cols.length ? "還沒有相關的筆記、公式、題目。先翻書的內文，再到書裡把重要的框下來。" : "書架上還沒有書。")]);
    U.add(grid, cols.map(column)); if (by[""]) grid.appendChild(column(null));
    chapters();
    return "統整";
  };
  root.LemmaTopic = T;
})(self);
