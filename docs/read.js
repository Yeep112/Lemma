/* Lemma — 讀書的那一頁：一頁一頁往下捲、目錄、找字、夜讀、把題目和公式框下來。只畫看得到的那幾頁，幾百頁的書也不重。
 *   LemmaRead.show(放哪, 書, 第幾頁, {leave, card}) → {close(), refresh()}
 */
(function (root) {
  "use strict";
  var doc = root.document, S = root.LemmaStore, C = root.LemmaCore, U = root.LemmaUI, h = U.h, R = {}, lib = null;
  var KIND = { q: "題目", eq: "公式", fig: "圖", note: "筆記" };

  R.load = function () { return root.LemmaPdf ? Promise.resolve(root.LemmaPdf) : lib || (lib = import("./pdf.mjs").then(function () { return root.LemmaPdf; }, function () { lib = null; throw new Error("讀 PDF 的程式載入不了。沒有網路的話，請先在有網路時打開一次書。"); })); };
  R.open = function (id) { return Promise.all([R.load(), S.book(id)]).then(function (r) { return r[0].open(r[1]); }); };

  R.show = function (main, book, start, to) {
    var pdf = null, dead = false, sheets = [], live = {}, zoom = +S.pref("zoom", "1") || 1, now = start || 1, side = "", framing = false, finder = null, hand = null, saver = 0, jumping = 0, toc = null, touch = root.matchMedia("(max-width: 760px)").matches;
    var night = S.pref("night", "") === "" ? doc.documentElement.dataset.theme === "dark" : S.pref("night") === "1";
    var num = h("input", { type: "text", inputmode: "numeric", "class": "num", "aria-label": "第幾頁", value: now }), total = h("span", { "class": "sub" }, "/ " + (book.pages || "…"));
    var pages = h("div", { "class": "pages", tabindex: "0", "aria-label": "書的內容" }), panel = h("aside", { "class": "side", hidden: true, "aria-label": "目錄、找字、筆記" });
    var bFrame = U.btn("框起來", function () { frame(!framing); }, "pop", { "aria-pressed": "false", title: "把題目、公式、圖框下來（F）。用鍵盤：Enter 放一個框，方向鍵移動，Shift＋方向鍵改大小，再按 Enter" });
    var bNight = U.btn("夜讀", function () { night = !night; S.setPref("night", night ? "1" : "0"); look(); }, "", { "aria-pressed": String(night) });
    var tabs = [["toc", "目錄"], ["find", "找字"], ["mine", "筆記"]].map(function (t) { return U.btn(t[1], function () { open(side === t[0] ? "" : t[0]); }, "", { "aria-pressed": "false", "data-side": t[0] }); });
    var box = h("div", { "class": "reader" }, h("div", { "class": "tools" }, U.btn("←", to.leave, "", { "aria-label": "回書架", title: "回書架" }), h("h1", {}, book.title), touch && h("span", { "class": "gap" }), num, total,
      !touch && U.btn("−", function () { scale(zoom / 1.15); }, "", { "aria-label": "縮小" }), !touch && U.btn("＋", function () { scale(zoom * 1.15); }, "", { "aria-label": "放大" }), tabs, bNight, !touch && bFrame), pages, panel);
    U.clear(main).appendChild(box);
    U.fade(box.firstChild);
    pages.appendChild(h("div", { "class": "empty" }, "正在打開…"));

    // ------------------------------------------------------------ 頁面
    function width() { var w = pages.clientWidth - (touch ? 0 : 32); return Math.max(200, Math.round(touch ? w * Math.max(1, zoom) : Math.min(w, 860) * zoom)); }
    function look() { box.classList.toggle("night", night); bNight.setAttribute("aria-pressed", String(night)); bNight.classList.toggle("on", night); if (night) Object.keys(live).forEach(function (n) { if (!live[n].kept) redraw(+n); }); }
    function fit(sheet) { var w = width(); sheet.el.style.width = w + "px"; sheet.el.style.height = Math.round(w * sheet.ratio) + "px"; }
    function top(n) { return sheets[n - 1].el.offsetTop - (touch ? 0 : 8); }
    function go(n, y) { n = Math.min(sheets.length, Math.max(1, Math.round(n) || 1)); now = n; num.value = n; jumping = Date.now(); pages.scrollTop = top(n) + (y || 0) * sheets[n - 1].el.offsetHeight; see(); }
    function scale(z) { var s = sheets[now - 1], y = s ? (pages.scrollTop - top(now)) / s.el.offsetHeight : 0; zoom = Math.min(3, Math.max(0.5, z)); S.setPref("zoom", zoom.toFixed(3)); sheets.forEach(fit); Object.keys(live).forEach(function (n) { drop(+n); }); go(now, y); }

    function see() {
      if (dead || !sheets.length) return;
      var a = pages.scrollTop, b = a + pages.clientHeight, lo = 0, hi = sheets.length - 1, mid;
      while (lo < hi) { mid = (lo + hi) >> 1; if (sheets[mid].el.offsetTop + sheets[mid].el.offsetHeight < a) lo = mid + 1; else hi = mid; }
      var first = lo, last = lo;
      while (last + 1 < sheets.length && sheets[last + 1].el.offsetTop < b) last++;
      for (var n = first; n <= last; n++) draw(n + 1);                        // 先畫看得到的，再畫上下各一頁
      if (last + 2 <= sheets.length) draw(last + 2);
      if (first >= 1) draw(first);
      Object.keys(live).forEach(function (k) { if (+k < first - 1 || +k > last + 3) drop(+k); });
      var mark = a + pages.clientHeight * 0.35, at = first;
      while (at < last && sheets[at + 1].el.offsetTop < mark) at++;
      if (at + 1 !== now && Date.now() - jumping > 250) { now = at + 1; if (doc.activeElement !== num) num.value = now; }
      root.clearTimeout(saver); saver = root.setTimeout(keep, 1500);
    }
    function keep() {
      if (dead || !sheets[now - 1]) return;
      var s = sheets[now - 1].el, y = Math.min(1, Math.max(0, (pages.scrollTop - top(now)) / s.offsetHeight)), old = S.get(C.posId(book.id));
      if (!old || old.page !== now || Math.abs((old.y || 0) - y) > 0.05) S.put({ id: C.posId(book.id), t: "pos", book: book.id, page: now, y: y, c: old ? old.c : undefined });
    }
    function drop(n) { var l = live[n]; if (!l) return; l.job.stop(); U.clear(sheets[n - 1].el).appendChild(h("div", { "class": "wait" }, n)); delete live[n]; }
    function redraw(n) { drop(n); draw(n); }
    function draw(n) {
      if (live[n] || !pdf) return;
      var sheet = sheets[n - 1], c = h("canvas", { "class": "main" }), one = live[n] = { kept: night };
      one.job = pdf.draw(n, c, sheet.el.clientWidth * Math.min(root.devicePixelRatio || 1, 2.5), night);
      pdf.size(n).then(function (z) {                                        // 真的多高：和猜的不一樣就改，上面的頁變高時捲動位置跟著補
        var r = z.h / z.w;
        if (dead || Math.abs(r - sheet.ratio) < 0.002) return;
        var was = sheet.el.offsetHeight; sheet.ratio = r; fit(sheet);
        if (sheet.el.offsetTop + was < pages.scrollTop) pages.scrollTop += sheet.el.offsetHeight - was;
      }, function () {});
      one.job.done.then(function (pics) {
        if (dead || live[n] !== one) return;
        U.clear(sheet.el).appendChild(c);
        if (pics && pics.length) { var k = h("canvas", { "class": "keep", width: c.width, height: c.height }), g = k.getContext("2d"); pics.forEach(function (p) { var x = p[0] * c.width, y = p[1] * c.height, w = p[2] * c.width, t = p[3] * c.height; g.drawImage(c, x, y, w, t, x, y, w, t); }); sheet.el.appendChild(k); }
        marks(n);
      }, function (e) { if (!dead && live[n] === one && !/cancel/i.test((e && e.name) + (e && e.message))) { U.clear(sheet.el).appendChild(h("div", { "class": "wait" }, "這一頁畫不出來")); } });
    }
    function mine() { return S.all("card").filter(function (c) { return c.book === book.id; }).sort(function (a, b) { return (a.page || 0) - (b.page || 0) || ((a.rect || [0, 0])[1] - (b.rect || [0, 0])[1]); }); }
    function marks(n) {
      var el = sheets[n - 1].el;
      [].slice.call(el.querySelectorAll(".mark")).forEach(function (m) { m.remove(); });
      mine().forEach(function (c) { [c].concat(c.more || []).forEach(function (m, i) { if (m.page === n && m.rect) el.appendChild(h("button", { "class": "mark " + c.kind, "data-n": KIND[c.kind] + (i ? " 續" : ""), "aria-label": KIND[c.kind] + (i ? "（接續）" : "") + "：" + C.name(c), click: function () { to.card(c.id); }, css: { left: m.rect[0] * 100 + "%", top: m.rect[1] * 100 + "%", width: m.rect[2] * 100 + "%", height: m.rect[3] * 100 + "%" } })); }); });
    }

    // ------------------------------------------------------------ 框起來
    function frame(on) { framing = on; box.classList.toggle("framing", on); bFrame.classList.toggle("on", on); bFrame.setAttribute("aria-pressed", String(on)); clearPick(); if (on) pages.focus({ preventScroll: true }); if (on && !S.pref("frame-tip", "")) { U.toast("在頁面上拖一個框，再選它是什麼。用鍵盤：Enter 放一個框，方向鍵移動"); S.setPref("frame-tip", "1"); } }
    function clearPick() { hand = null; [].slice.call(pages.querySelectorAll(".frame, .pick")).forEach(function (e) { e.remove(); }); }
    pages.addEventListener("pointerdown", function (e) {
      if (!framing || e.button || e.target.closest(".pick")) return;
      var el = e.target.closest(".page"), n = sheets.findIndex(function (s) { return s.el === el; }) + 1;
      if (!n) return;
      e.preventDefault(); clearPick();
      var b = el.getBoundingClientRect(), x0 = (e.clientX - b.left) / b.width, y0 = (e.clientY - b.top) / b.height, f = h("div", { "class": "frame" }), r = null;
      el.appendChild(f); el.setPointerCapture(e.pointerId);
      function move(m) {
        var x = Math.min(1, Math.max(0, (m.clientX - b.left) / b.width)), y = Math.min(1, Math.max(0, (m.clientY - b.top) / b.height));
        r = [Math.min(x0, x), Math.min(y0, y), Math.abs(x - x0), Math.abs(y - y0)];
        place(f, r);
      }
      function up() {
        el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
        if (!r || r[2] < 0.02 || r[3] < 0.008) { f.remove(); return; }
        ask(el, n, r);
      }
      el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    });
    function place(f, r) { f.style.left = r[0] * 100 + "%"; f.style.top = r[1] * 100 + "%"; f.style.width = r[2] * 100 + "%"; f.style.height = r[3] * 100 + "%"; }
    /** 框好了：這一塊是什麼。回傳那一排按鈕。 */
    function ask(el, n, r) {
      var low = r[1] + r[3] > 0.88, b = el.getBoundingClientRect();
      return el.appendChild(h("div", { "class": "pick", role: "group", "aria-label": "這一塊是什麼", css: { left: Math.min(r[0], Math.max(0, 1 - 404 / b.width)) * 100 + "%", top: low ? "auto" : "calc(" + (r[1] + r[3]) * 100 + "% + 8px)", bottom: low ? "calc(" + (1 - r[1]) * 100 + "% + 8px)" : "auto" } },
        Object.keys(KIND).map(function (k) { return U.btn(KIND[k], function () { take(k, n, r); }, k === "q" ? "hot" : "", { "data-kind": k }); }), lastQ(n) && U.btn("接在上一題後面", function () { take("more", n, r); }, "pop", { "data-kind": "more" }), U.btn("不要", clearPick, "quiet")));
    }
    /** 不用滑鼠也能框：Enter 在看得到的地方放一個框，方向鍵移動，Shift＋方向鍵改大小，再按 Enter 選它是什麼。回傳「這一下是給框用的」。 */
    function byHand(e) {
      var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], on = doc.activeElement;
      if (!framing || (e.key !== "Enter" && !(d && hand)) || (on && on !== pages && /^(BUTTON|A|SUMMARY)$/.test(on.tagName))) return false;
      if (!hand) {
        var s = sheets[now - 1];
        if (!s) return false;
        var b = s.el.getBoundingClientRect(), v = pages.getBoundingClientRect(), mid = ((Math.max(b.top, v.top) + Math.min(b.bottom, v.bottom)) / 2 - b.top) / b.height;
        clearPick();
        hand = { el: s.el, n: now, r: [0.1, Math.min(0.88, Math.max(0, mid - 0.06)), 0.8, 0.12], f: h("div", { "class": "frame" }) };
        s.el.appendChild(hand.f);
      } else if (d) {
        var r = hand.r, k = 0.01;
        if (e.shiftKey) { r[2] = Math.min(1 - r[0], Math.max(0.03, r[2] + d[0] * k)); r[3] = Math.min(1 - r[1], Math.max(0.02, r[3] + d[1] * k)); }
        else { r[0] = Math.min(1 - r[2], Math.max(0, r[0] + d[0] * k)); r[1] = Math.min(1 - r[3], Math.max(0, r[1] + d[1] * k)); }
      } else { var box_ = hand; hand = null; ask(box_.el, box_.n, box_.r).querySelector("button").focus(); return true; }
      place(hand.f, hand.r); hand.f.scrollIntoView({ block: "nearest" });
      return true;
    }
    /** 跨頁、跨欄的題目：這本書最近框的那一題（還沒有解答、在這一頁或前兩頁）可以再接一塊。 */
    function lastQ(n) { var q = S.all("card").filter(function (c) { return c.book === book.id && c.kind === "q" && c.pic && C.stage(c) === "wait"; }).sort(function (a, b) { return b.c - a.c; })[0], end = q && (q.more || []).reduce(function (p, m) { return Math.max(p, m.page || 0); }, q.page || 0); return q && (q.more || []).length < 8 && n >= end && n - end <= 2 ? q : null; }
    function take(kind, n, r) {
      var on = kind === "more" ? lastQ(n) : null;
      clearPick();
      Promise.all([pdf.crop(n, r).then(function (b) { return S.savePic(b); }), pdf.textIn(n, r).catch(function () { return ""; })]).then(function (got) {
        if (on) {
          var o = S.get(on.id);
          if (!o) return;
          S.put(Object.assign({}, o, { more: (o.more || []).concat({ page: n, rect: r, pic: got[0] }), text: [o.text, got[1]].filter(Boolean).join("\n") }));
          marks(n); open("mine"); U.toast("接上去了，這一題現在有 " + (2 + (o.more || []).length) + " 塊", "去解這題", function () { to.card(o.id); });
          return;
        }
        var c = S.put({ id: C.id(), t: "card", kind: kind, book: book.id, subj: book.subj, page: n, rect: r, pic: got[0], text: got[1], rv: kind === "eq" ? 1 : undefined });
        marks(n); open("mine");
        U.toast(KIND[kind] + "收好了", kind === "q" ? "去解這題" : "打開", function () { to.card(c.id); });
      }, function (e) { U.toast(e.message); });
    }

    // ------------------------------------------------------------ 旁邊那一塊
    function open(which) {
      side = which; panel.hidden = !which;
      tabs.forEach(function (b) { var on = b.dataset.side === which; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
      if (finder) { finder.stop(); finder = null; }
      fill();
      root.requestAnimationFrame(function () { if (!dead && !touch) { var s = sheets[now - 1]; if (s && Math.abs(s.el.offsetWidth - width()) > 2) scale(zoom); } });
    }
    function jump(n) { go(n); if (touch) open(""); }
    function fill() {
      U.clear(panel);
      if (!side) return;
      panel.appendChild(h("div", { "class": "row apart" }, h("h2", {}, { toc: "目錄", find: "在這本書裡找", mine: "這本書的筆記" }[side]), U.btn("關", function () { open(""); }, "quiet")));
      if (side === "toc") {
        var at = h("div", { "class": "list toc" }, h("p", { "class": "item" }, "讀目錄…"));
        panel.appendChild(at);
        (toc || (toc = pdf.outline())).then(function (rows) { U.clear(at); if (!rows.length) { at.replaceWith(h("p", { "class": "sub" }, "這個 PDF 裡面沒有附目錄。可以用上面的頁碼，或「找字」。")); return; } rows.forEach(function (r) { at.appendChild(h("button", { "class": "item d" + r.deep, disabled: !r.page, click: function () { jump(r.page); } }, h("span", { "class": "grow" }, r.title), h("span", { "class": "sub" }, r.page || ""))); }); });
      } else if (side === "find") {
        var q = h("input", { type: "search", placeholder: "例如 penetration depth", "aria-label": "要找的字" }), note = h("p", { "class": "sub", role: "status" }), hits = h("div", { "class": "list", hidden: true });
        panel.appendChild(h("form", { "class": "stack", on: { submit: function (e) { e.preventDefault(); search(q.value, note, hits); } } }, q, U.btn("找", undefined, "hot", { type: "submit" }), note, hits));
        if (!touch) q.focus();
      } else {
        var list = mine();
        panel.appendChild(list.length ? h("div", { "class": "list" }, list.map(function (c) { return h("button", { "class": "item", click: function () { to.card(c.id); } }, c.pic && U.pic(c.pic, "", "thumb"), h("span", { "class": "grow" }, h("b", {}, C.name(c)), h("span", { "class": "sub" }, KIND[c.kind] + (c.page ? "・第 " + c.page + " 頁" : "")))); }))
          : h("p", { "class": "sub" }, touch ? "還沒有。框題目和公式在電腦上做，會同步過來。" : "還沒有。按「框起來」，在頁面上拖一個框就會收在這裡。"));
      }
    }
    function search(text, note, hits) {
      if (finder) finder.stop();
      U.clear(hits); hits.hidden = true;
      if (!text.trim()) { note.textContent = "先打要找的字"; return; }
      note.textContent = "找找看…";
      var mineOne = finder = pdf.find(text, function (x) { hits.hidden = false; hits.appendChild(h("button", { "class": "item", click: function () { jump(x.page); } }, h("span", { "class": "grow" }, x.near), h("span", { "class": "sub", css: { "white-space": "nowrap" } }, "第\u00a0" + x.page + "\u00a0頁"))); }, function (n) { note.textContent = "找到第 " + n + " 頁，共 " + pdf.pages + " 頁"; });
      mineOne.done.then(function (n) { if (finder === mineOne) note.textContent = n ? "有 " + n + (n >= 300 ? " 頁以上，先列前面的" : " 頁") : "沒有找到。掃描的書裡面沒有字，找不到是正常的。"; });
    }

    function typed() { var n = parseInt(num.value, 10); if (n > 0) go(n); }
    num.addEventListener("focus", function () { num.placeholder = now; num.value = ""; });       // 點進去就是空的，直接打頁碼（不然會接在原本的數字後面）
    num.addEventListener("blur", function () { typed(); num.value = now; });
    num.addEventListener("keydown", function (e) { if (e.key === "Enter") pages.focus(); });
    function keys(e) {
      if (dead || doc.querySelector("dialog[open]") || /^(INPUT|TEXTAREA|SELECT)$/.test(doc.activeElement && doc.activeElement.tagName)) return;
      if (byHand(e)) { e.preventDefault(); return; }
      if (e.key === "Escape") { if (pages.querySelector(".pick, .frame")) { clearPick(); pages.focus({ preventScroll: true }); } else if (framing) frame(false); else if (side) open(""); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) { if ((e.key === "f" || e.key === "F") && !e.altKey) { e.preventDefault(); open("find"); } return; }
      if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); go(now + 1); } else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(now - 1); } else if ((e.key === "f" || e.key === "F") && !touch) frame(!framing);
    }
    doc.addEventListener("keydown", keys);
    function hid() { if (doc.hidden && !dead && sheets.length) { root.clearTimeout(saver); keep(); } }      // 手機看到一半切走：馬上記讀到哪，不等那 1.5 秒
    doc.addEventListener("visibilitychange", hid);
    var tick = 0, sizer = 0;
    pages.addEventListener("scroll", function () { if (!tick) tick = root.setTimeout(function () { tick = 0; see(); }, 60); }, { passive: true });
    function resized() { root.clearTimeout(sizer); sizer = root.setTimeout(function () { if (!dead && sheets.length) scale(zoom); }, 200); }
    root.addEventListener("resize", resized);

    R.open(book.id).then(function (d) {
      if (dead) { d.close(); return null; }
      pdf = d; total.textContent = "/ " + d.pages;
      if (book.pages !== d.pages) S.put(Object.assign({}, book, { pages: d.pages }));
      return d.size(Math.min(now, d.pages)).then(function (z) {
        if (dead) return;
        U.clear(pages);
        for (var n = 1; n <= d.pages; n++) { var s = { el: h("div", { "class": "page", "data-page": n }, h("div", { "class": "wait" }, n)), ratio: z.h / z.w }; fit(s); sheets.push(s); pages.appendChild(s.el); }
        look();
        var p = S.get(C.posId(book.id));
        go(now, p && p.page === now ? p.y : 0);
        pages.focus({ preventScroll: true });
        box.dataset.ready = "1";
      });
    }).catch(function (e) { if (!dead) U.clear(pages).appendChild(h("div", { "class": "empty" }, h("p", {}, e.message), U.btn("回書架", to.leave))); });

    return {
      close: function () { if (sheets.length) { root.clearTimeout(saver); keep(); } dead = true; if (finder) finder.stop(); doc.removeEventListener("keydown", keys); doc.removeEventListener("visibilitychange", hid); root.removeEventListener("resize", resized); Object.keys(live).forEach(function (n) { live[n].job.stop(); }); if (pdf) pdf.close(); },
      refresh: function () { Object.keys(live).forEach(function (n) { if (sheets[n - 1].el.querySelector("canvas")) marks(+n); }); if (side === "mine") fill(); }
    };
  };
  R.KIND = KIND;
  root.LemmaRead = R;
})(self);
