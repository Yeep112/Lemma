/* Lemma — 從圖上讀數據的那一頁（算法在 digit.js）：① 點座標軸的四個刻度 ② 點曲線，自己跟著走 ③ 表格，和自己的數據比。
 * 讀出來的曲線存在那張圖的卡片裡；貼進來比的數據不存（量測資料不留在這裡），離開這一頁就沒了。
 */
(function (root) {
  "use strict";
  var doc = root.document, S = root.LemmaStore, C = root.LemmaCore, U = root.LemmaUI, D = root.LemmaDigit, h = U.h, btn = U.btn, P = {};
  var NS = "http://www.w3.org/2000/svg", INK = ["#c2185b", "#1565c0", "#1b7a4b", "#b25a00", "#6a3fb5", "#00798c"], MARK = ["x 軸第 1 個刻度", "x 軸第 2 個刻度", "y 軸第 1 個刻度", "y 軸第 2 個刻度"];
  function svg(tag, at) { var e = doc.createElementNS(NS, tag); Object.keys(at || {}).forEach(function (k) { e.setAttribute(k, at[k]); }); return e; }
  function flat(pts) { var out = []; pts.forEach(function (p) { out.push(p[0], p[1]); }); return out; }
  function pairs(p) { var out = []; for (var i = 0; i + 1 < (p || []).length; i += 2) out.push([p[i], p[i + 1]]); return out; }

  P.show = function (main, id, to) {
    var c = S.get(id), dead = false, image = null, data = null, W = 1, H = 1, mode = "axes", at = 0, now = 0, mine = [], was = [], drag = null, hand = null, last = 0;
    var ax = [0, 1, 2, 3].map(function (i) { var a = (c.axes || [])[i]; return a && a.x !== undefined ? { x: a.x, y: a.y, v: a.v } : { v: a && a.v }; });
    var curves = (c.curves || []).map(function (k) { return { name: k.name || "", pts: pairs(k.p) }; }), logx = !!c.logx, logy = !!c.logy, xname = c.xname || "", yname = c.yname || "";
    if (ax.every(function (a) { return a.x !== undefined; })) mode = "auto";
    var canvas = h("canvas"), over = svg("svg", { "aria-hidden": "true", preserveAspectRatio: "none" }), loupe = h("canvas", { "class": "loupe", width: 132, height: 132, hidden: true }), wrap = h("div", { "class": "stage-in", tabindex: "0", "aria-label": "圖：按一下放點，方向鍵微調；用鍵盤放點：Enter 叫出準星，方向鍵移動，再按 Enter" }, canvas, over, loupe), side = h("div", { "class": "stack" }), tell = h("p", { "class": "sub", role: "status" });
    U.clear(main).appendChild(h("div", { "class": "stack" }, h("nav", { "class": "crumbs", "aria-label": "目前位置" }, h("a", { href: "#/cards" }, "題目"), h("a", { href: "#/card/" + id }, C.name(c))), h("h1", {}, "從圖讀數據"), h("div", { "class": "plot" }, h("div", { "class": "stage-out" }, wrap), side)));

    function frame() { return D.frame(ax.map(function (a) { return { x: a.x, y: a.y, v: a.v }; }), logx, logy); }
    function save() {
      var one = S.get(id);
      if (!one) return;
      S.put(Object.assign({}, one, { axes: ax.some(function (a) { return a.x !== undefined; }) ? ax.map(function (a) { return { x: a.x, y: a.y, v: typeof a.v === "number" ? a.v : undefined }; }) : undefined, logx: logx ? 1 : undefined, logy: logy ? 1 : undefined, xname: xname, yname: yname,
        curves: curves.filter(function (k) { return k.pts.length; }).map(function (k) { return { name: k.name, p: flat(D.thin(k.pts, 600)) }; }) }));
    }
    function step() { was.push(JSON.stringify(curves)); if (was.length > 40) was.shift(); }
    function back() { if (was.length) { curves = JSON.parse(was.pop()); now = Math.min(now, Math.max(0, curves.length - 1)); save(); draw(); panel(); } }

    // ------------------------------------------------------------ 圖上面的點和線
    function draw() {
      U.clear(over); over.setAttribute("viewBox", "0 0 " + W + " " + H);
      var r = 5 * W / Math.max(200, wrap.clientWidth || W), f = frame();
      ax.forEach(function (a, i) { if (a.x === undefined) return; var g = svg("g", { transform: "translate(" + a.x * W + " " + a.y * H + ")", "class": "ax" + (mode === "axes" && at === i ? " at" : "") }); g.appendChild(svg("path", { d: "M" + -2.4 * r + " 0H" + 2.4 * r + "M0 " + -2.4 * r + "V" + 2.4 * r })); var t = svg("text", i < 2 ? { x: a.x > 0.95 ? -2 * r : 0, y: a.y > 0.93 ? -2.6 * r : 5 * r, "font-size": 3 * r, "text-anchor": "middle" } : { x: (a.x < 0.07 ? 2.8 : -2.8) * r, y: (a.y < 0.05 ? 3 : -0.4) * r, "font-size": 3 * r, "text-anchor": a.x < 0.07 ? "start" : "end" }); t.textContent = ["x1", "x2", "y1", "y2"][i]; g.appendChild(t); over.appendChild(g); });
      curves.forEach(function (k, i) {
        var pts = D.thin(k.pts, 400), ink = INK[i % INK.length];
        if (pts.length > 1) over.appendChild(svg("polyline", { points: pts.map(function (p) { return (p[0] * W).toFixed(1) + "," + (p[1] * H).toFixed(1); }).join(" "), stroke: ink, "class": "cv" + (i === now ? " at" : "") }));
        if (pts.length < 60) pts.forEach(function (p) { over.appendChild(svg("circle", { cx: p[0] * W, cy: p[1] * H, r: 0.7 * r, fill: ink })); });
      });
      if (!f.why) mine.forEach(function (p) { var q = f.back(p[0], p[1]); if (q && q[0] > -0.02 && q[0] < 1.02 && q[1] > -0.02 && q[1] < 1.02) over.appendChild(svg("circle", { cx: q[0] * W, cy: q[1] * H, r: 0.75 * r, "class": "me" })); });
    }
    function zoom(p) {
      var g = loupe.getContext("2d"), n = 22 * Math.max(1, W / 1400), px = p[0] * W, py = p[1] * H, b = wrap.getBoundingClientRect();
      loupe.hidden = false; loupe.style.left = p[0] < 0.5 ? "auto" : "8px"; loupe.style.right = p[0] < 0.5 ? "8px" : "auto"; loupe.style.top = Math.max(8, 8 - b.top) + "px";
      g.imageSmoothingEnabled = false; g.fillStyle = "#fff"; g.fillRect(0, 0, 132, 132); g.drawImage(canvas, px - n / 2, py - n / 2, n, n, 0, 0, 132, 132); g.strokeStyle = "#c2185b"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(66, 0); g.lineTo(66, 132); g.moveTo(0, 66); g.lineTo(132, 66); g.stroke();
      var f = frame(); if (!f.why) { var v = f.at(p[0], p[1]); tell.textContent = "這裡是 " + D.show(v[0], 0) + "，" + D.show(v[1], 0); }
    }
    /** 鍵盤用的準星：畫在圖上，旁邊放大給你看。 */
    function aim() {
      if (!hand) return;
      var r = 5 * W / Math.max(200, wrap.clientWidth || W), x = hand[0] * W, y = hand[1] * H;
      draw(); over.appendChild(svg("path", { "class": "aim", d: "M" + (x - 4 * r) + " " + y + "H" + (x + 4 * r) + "M" + x + " " + (y - 4 * r) + "V" + (y + 4 * r) })); zoom(hand);
    }
    function spot(e) { var b = canvas.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), Math.min(1, Math.max(0, (e.clientY - b.top) / b.height))]; }
    wrap.addEventListener("pointerdown", function (e) { if (e.button || !image) return; e.preventDefault(); hand = null; wrap.focus({ preventScroll: true }); wrap.setPointerCapture(e.pointerId); drag = { p: spot(e), id: e.pointerId }; if (mode === "wipe") step(); act(e, false); });
    wrap.addEventListener("pointermove", function (e) { if (!image) return; var p = spot(e); if (drag) { drag.p = p; act(e, false); } else if (e.pointerType === "mouse" && mode !== "wipe") zoom(p); });
    wrap.addEventListener("pointerup", function (e) { if (drag) { act(e, true); drag = null; } if (e.pointerType !== "mouse") loupe.hidden = true; });
    wrap.addEventListener("pointercancel", function () { drag = null; loupe.hidden = true; });
    wrap.addEventListener("pointerleave", function () { if (!drag) loupe.hidden = true; });
    wrap.addEventListener("keydown", function (e) {
      var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], a = ax[last];
      if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); back(); return; }
      if (!image || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Enter") {                                  // 不用滑鼠：Enter 叫出準星，方向鍵移動，再按 Enter ＝ 在那裡點一下
        e.preventDefault();
        if (!hand) { hand = a && a.x !== undefined ? [a.x, a.y] : [0.5, 0.5]; aim(); tell.textContent = "方向鍵移動準星（Shift 快一點），Enter 放下"; return; }
        drag = { p: hand.slice() }; if (mode === "wipe") step(); act(e, true); drag = null; aim();
        return;
      }
      if (hand && e.key === "Escape") { e.preventDefault(); hand = null; loupe.hidden = true; draw(); return; }
      if (hand && d) { e.preventDefault(); hand = [0, 1].map(function (i) { return Math.min(1, Math.max(0, hand[i] + d[i] * (e.shiftKey ? 10 : 1) / (i ? H : W))); }); aim(); return; }
      if (mode !== "axes" || !d || !a || a.x === undefined) return;
      e.preventDefault(); a.x = Math.min(1, Math.max(0, a.x + d[0] * (e.shiftKey ? 5 : 0.5) / W)); a.y = Math.min(1, Math.max(0, a.y + d[1] * (e.shiftKey ? 5 : 0.5) / H)); zoom([a.x, a.y]); save(); draw(); numbers();
    });
    function act(e, end) {
      var p = drag.p;
      if (mode === "wipe") { var k = curves[now], R = 14 / Math.max(200, canvas.clientWidth); if (k) { k.pts = k.pts.filter(function (q) { return Math.hypot(q[0] - p[0], (q[1] - p[1]) * H / W) > R; }); draw(); } if (end) { save(); panel(); } return; }
      zoom(p);
      if (!end) return;
      if (mode === "axes") { ax[at].x = p[0]; ax[at].y = p[1]; last = at; var next = [0, 1, 2, 3].filter(function (i) { return ax[i].x === undefined; })[0]; save(); if (next !== undefined) at = next; draw(); panel(last); return; }
      if (mode === "dot") { step(); if (!curves[now]) curves[now] = { name: "", pts: [] }; curves[now].pts.push(p); curves[now].pts.sort(function (a, b) { return a[0] - b[0]; }); save(); draw(); numbers(); return; }
      var pts = D.trace(data, p[0], p[1], 0);
      if (pts.length < 3) { U.toast("這裡沒有找到線。點在線上，或放大一點再試；太淡、太細的線用「自己點」"); return; }
      step(); pts = D.thin(pts, 600);
      if (curves[now] && !curves[now].pts.length) curves[now].pts = pts; else { curves.push({ name: "", pts: pts }); now = curves.length - 1; }
      save(); draw(); panel(); U.toast("跟到 " + pts.length + " 點" + (pts[pts.length - 1][0] - pts[0][0] < 0.3 ? "，只跟到一小段；中斷的地方可以再點一次或自己點" : ""));
    }

    // ------------------------------------------------------------ 旁邊那一塊
    var box = h("textarea", { rows: 4, placeholder: "從 Excel 或 CSV 貼兩欄數字：x、y", "aria-label": "我的數據", on: { input: function () { var g = D.parse(box.value); mine = g.pts; draw(); numbers(); } } }), area = h("div", { "class": "stack" });
    function numbers() {
      var f = frame(), k = curves[now];
      U.clear(area); area.hidden = !k || !k.pts.length;
      if (area.hidden) return;
      if (f.why) { area.appendChild(h("p", { "class": "sub" }, f.why + "，補好就有數字。")); return; }
      var rows = D.values(f, k.pts, W, H), names = [xname || "x", yname || "y"], got = mine.length ? D.compare(rows, mine) : null, few = D.thin(rows, 8);
      U.add(area, [h("div", { "class": "row apart" }, h("span", { "class": "label" }, "表格（" + rows.length + " 點）"), h("div", { "class": "row" }, btn("複製", function () { U.copy(D.text(rows, names, "\t")).then(function () { U.toast("複製好了，可以貼進 Excel"); }, function (e) { U.toast(e.message); }); }, "", { "data-act": "copy-table" }), btn("存成 CSV", function () { U.save(new Blob(["\ufeff" + D.text(rows, names, ",") + "\n"], { type: "text/csv" }), "lemma-" + (k.name || "curve").replace(/[^\w\u4e00-\u9fff-]+/g, "_").slice(0, 40) + ".csv"); }))),
        h("table", { "class": "nums" }, h("thead", {}, h("tr", {}, h("th", {}, names[0]), h("th", {}, names[1]))), h("tbody", {}, few.map(function (r) { return h("tr", {}, h("td", {}, D.show(r[0], r[2])), h("td", {}, D.show(r[1], r[3]))); }))),
        h("p", { "class": "sub" }, "這裡列 " + few.length + " 點，複製和存檔是全部。圖上一格大約是 " + D.show(2 * rows[Math.floor(rows.length / 2)][2], 0) + "、" + D.show(2 * rows[Math.floor(rows.length / 2)][3], 0) + "，再細的看不出來。"),
        mine.length > 0 && h("p", { "class": "panel mint", "data-compare": "1" }, !got ? "你的 " + mine.length + " 點和這條曲線沒有重疊的範圍。" : "重疊的 " + got.n + " 點（" + D.show(got.from, 0) + "～" + D.show(got.to, 0) + "）：你的平均" + (got.mean >= 0 ? "高 " : "低 ") + D.show(Math.abs(got.mean), 0) + (got.span ? "（這段曲線高低差的 " + (Math.abs(got.mean) / got.span * 100).toFixed(1) + "%）" : "") + "，差最多在 " + D.show(got.max[0], 0) + "，差 " + D.show(got.max[1], 0) + "。")]);
    }
    function modes() { return U.seg("現在要做什麼", [["axes", "刻度"], ["auto", "跟曲線"], ["dot", "自己點"], ["wipe", "擦掉"]], mode, function (m) { mode = m; draw(); panel(); }, "mode"); }
    function panel(focus) {
      var f = frame(), say = { axes: at < 4 && ax[at].x === undefined ? "在圖上點 " + MARK[at] + "，再寫它是多少。" : f.why ? f.why + "。" : "刻度好了。要改就先選一個，再點圖上的位置；方向鍵可以微調。", auto: "點一下曲線，會自己往兩邊跟。", dot: "一點一點按，按錯可以復原。", wipe: "在圖上拖過去，把跟錯的點擦掉。" }[mode];
      var inputs = ax.map(function (a, i) { var one = h("input", { type: "text", inputmode: "decimal", value: a.v === undefined ? "" : String(a.v), placeholder: "多少", "aria-label": MARK[i], "data-tick": i, on: { change: function () { var v = one.value.trim() === "" ? NaN : Number(one.value.trim().replace(/[×x]\s*10\^?/i, "e")); a.v = isFinite(v) ? v : undefined; if (one.value.trim() && a.v === undefined) U.toast("看不懂這個數字，例如 1e-9、300"); save(); draw(); numbers(); hint(); } } }); return h("div", { "class": "tickrow" }, h("button", { "class": "chip", "aria-pressed": String(mode === "axes" && at === i), click: function () { mode = "axes"; at = i; last = i; draw(); panel(); } }, ["x1", "x2", "y1", "y2"][i] + (a.x === undefined ? "" : " ✓")), one); });
      function hint() { if (mode === "axes") { var g = frame(); lead.textContent = g.why && ax.every(function (a) { return a.x !== undefined; }) ? g.why + "。" : g.why ? say : "刻度好了，換到「跟曲線」。"; } }
      var lead = h("p", { "data-lead": "1" }, say);
      function check(label, val, set) { return h("label", { "class": "tick" }, h("input", { type: "checkbox", checked: val, on: { change: function (e) { set(e.target.checked); save(); draw(); numbers(); hint(); } } }), label); }
      function name(label, hint, val, set) { var one = h("input", { type: "text", value: val, placeholder: hint, on: { change: function () { set(one.value.trim()); save(); numbers(); } } }); return h("label", { "class": "field" }, label, one); }
      U.add(U.clear(side), [h("div", { "class": "panel" }, h("div", { "class": "stack" }, modes(), lead, tell,
        mode === "axes" ? [h("div", { "class": "ticks" }, inputs), h("div", { "class": "row" }, check("x 是對數", logx, function (v) { logx = v; }), check("y 是對數", logy, function (v) { logy = v; })), h("div", { "class": "ticks" }, name("x 的名字", "T (K)", xname, function (v) { xname = v; }), name("y 的名字", "R (Ω)", yname, function (v) { yname = v; }))]
          : [curves.length > 0 && h("div", { "class": "chips", role: "group", "aria-label": "曲線" }, curves.map(function (k, i) { return h("button", { "class": "chip", "aria-pressed": String(i === now), css: { "border-color": INK[i % INK.length] }, click: function () { now = i; draw(); panel(); } }, k.name || "曲線 " + (i + 1)); })),
            curves[now] && name("這條曲線的名字", "樣品 A", curves[now].name, function (v) { curves[now].name = v; panel(); }),
            h("div", { "class": "row" }, btn("復原", back), curves[now] && curves[now].pts.length > 0 && btn("加一條", function () { step(); curves.push({ name: "", pts: [] }); now = curves.length - 1; panel(); }), curves[now] && btn("刪掉這條", function () { step(); curves.splice(now, 1); now = Math.max(0, now - 1); save(); draw(); panel(); }, "quiet"))])),
        h("div", { "class": "panel", hidden: !curves.length }, area), h("div", { "class": "panel", hidden: !curves.length }, h("div", { "class": "stack" }, h("label", { "class": "field" }, "和我的數據比", box), h("p", { "class": "sub" }, "貼進來的只用來比，不會存，離開這一頁就沒了。")))]);
      numbers();
      if (focus !== undefined) { var el = inputs[focus].querySelector("input"); if (el.value === "") el.focus(); }
    }

    S.pic(c.pic).then(function (u) {
      var im = new root.Image();
      im.onload = function () { if (dead) return; image = im; W = canvas.width = im.naturalWidth; H = canvas.height = im.naturalHeight; var g = canvas.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.drawImage(im, 0, 0); data = g.getImageData(0, 0, W, H); wrap.dataset.ready = "1"; draw(); numbers(); };
      im.onerror = function () { U.toast("這張圖讀不了"); };
      im.src = u;
    }, function (e) { U.toast(e.message); });
    panel(); draw();
    root.addEventListener("resize", draw);
    return { close: function () { dead = true; root.removeEventListener("resize", draw); } };
  };
  root.LemmaPlot = P;
})(self);
