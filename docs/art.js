/* Lemma — 封面和小角色：全部用程式畫（SVG），沒有圖片檔，也沒有別人的角色。
 * 每一科一種物理圖案；解完的題目越多，圖案長得越完整（grow：0～1）。小角色是自己設計的。
 *   LemmaArt.cover(科目, grow) → svg 元素      LemmaArt.face(科目, 表情) → 小角色（表情："" 平常、"think" 想、"yay" 解出來、"oops" 沒過）
 */
(function (root) {
  "use strict";
  var NS = "http://www.w3.org/2000/svg", INK = "#2b2440";
  // 底色、圖案的顏色、小角色身上的顏色
  var LOOK = { em: ["#cfe6fb", "#6faae6", "#ffd85a"], sc: ["#cdefe1", "#62bfa2", "#ff8fb1"], qm: ["#ffd3e2", "#ee82a8", "#ffffff"], sm: ["#e6ddfb", "#a48be8", "#bfa9f5"], ss: ["#ffe3cf", "#ee9a66", "#8fd3f4"],
    cm: ["#fff0b8", "#dcb23a", "#8fd9c3"], op: ["#d8f3f7", "#58b7c6", "#ffd85a"], ma: ["#e3ead9", "#8fae6b", "#ffb199"], ot: ["#ece8f2", "#a79dbd", "#cfe6fb"] };
  function el(tag, at, kids) { var e = root.document.createElementNS(NS, tag); Object.keys(at || {}).forEach(function (k) { e.setAttribute(k, at[k]); }); (kids || []).forEach(function (k) { if (k) e.appendChild(k); }); return e; }
  function line(d, c, w, more) { return el("path", Object.assign({ d: d, fill: "none", stroke: c, "stroke-width": w || 2.5, "stroke-linecap": "round", "stroke-linejoin": "round" }, more || {})); }
  function r1(x) { return Math.round(x * 10) / 10; }
  function count(p, lo, hi) { return Math.round(lo + (hi - lo) * Math.max(0, Math.min(1, p))); }

  var DRAW = {
    em: function (p, c) {                                       // 電偶極的電場線：r = L sin²θ
      var out = [], n = count(p, 4, 12);
      for (var i = 0; i < n; i++) [1, -1].forEach(function (s) { var L = 34 + i * 9 + i * i * 1.6, d = ""; for (var a = 0; a <= 180; a += 6) { var t = a * Math.PI / 180, r = L * Math.pow(Math.sin(t), 2); d += (a ? "L" : "M") + r1(75 + s * r * Math.sin(t)) + " " + r1(82 - r * Math.cos(t)); } out.push(line(d, c, 2)); });
      return out;
    },
    sc: function (p, c) {                                       // 渦旋晶格：三角形排列，從中間往外長
      var q = [];
      for (var j = -3; j <= 3; j++) for (var i = -3; i <= 3; i++) { var x = 75 + i * 36 + (j % 2 ? 18 : 0), y = 82 + j * 31; if (x > -14 && x < 164 && y > -14 && y < 160) q.push([x, y, Math.hypot(x - 75, y - 82)]); }
      q.sort(function (a, b) { return a[2] - b[2]; });
      return [].concat.apply([], q.slice(0, count(p, 7, q.length)).map(function (v) { return [el("circle", { cx: v[0], cy: v[1], r: 4, fill: c }), el("circle", { cx: v[0], cy: v[1], r: 9, fill: "none", stroke: c, "stroke-width": 2.2 }), el("circle", { cx: v[0], cy: v[1], r: 14, fill: "none", stroke: c, "stroke-width": 1.3 })]; }));
    },
    qm: function (p, c) {                                       // 諧振子的波函數，一階一階往上
      function H(n, x) { var a = 1, b = 2 * x; if (!n) return a; for (var i = 1; i < n; i++) { var t = 2 * x * b - 2 * i * a; a = b; b = t; } return b; }
      var out = [], d = "", f = 1, x;
      for (x = -4.4; x <= 4.41; x += 0.4) d += (d ? "L" : "M") + r1(75 + x * 17) + " " + r1(152 - x * x * 7.4);
      out.push(line(d, c, 1.6, { "stroke-dasharray": "2 5" }));
      for (var n = 0; n < count(p, 2, 8); n++) { if (n) f *= n; var N = 1 / Math.sqrt(Math.pow(2, n) * f), y = 142 - n * 18; d = ""; for (x = -4.4; x <= 4.41; x += 0.14) d += (d ? "L" : "M") + r1(75 + x * 17) + " " + r1(y - 13 * N * H(n, x) * Math.exp(-x * x / 2)); out.push(line(d, c, 2.4)); }
      return out;
    },
    sm: function (p, c) {                                       // 自旋：從亂的排成一致
      var out = [], s = 7;
      for (var j = 0; j < 7; j++) for (var i = 0; i < 8; i++) { s = (s * 16807) % 2147483647; var up = s / 2147483647 < 0.5 + 0.5 * p ? 1 : -1, x = 9 + i * 19, y = 14 + j * 22; out.push(line("M" + x + " " + (y + 6 * up) + "V" + (y - 6 * up) + "M" + (x - 4) + " " + (y - 2 * up) + "L" + x + " " + (y - 6 * up) + "L" + (x + 4) + " " + (y - 2 * up), c, 2)); }
      return out;
    },
    ss: function (p, c) {                                       // 蜂巢晶格
      var out = [], a = 17, q = [];
      for (var j = -1; j < 7; j++) for (var i = -1; i < 6; i++) { var x = i * a * Math.sqrt(3) + (j % 2 ? a * Math.sqrt(3) / 2 : 0) + 8, y = j * a * 1.5 + 6; q.push([x, y, Math.hypot(x - 75, y - 82)]); }
      q.sort(function (m, n) { return m[2] - n[2]; }).slice(0, count(p, 8, q.length)).forEach(function (h) { var d = ""; for (var k = 0; k < 6; k++) { var t = Math.PI / 3 * k + Math.PI / 6; d += (k ? "L" : "M") + r1(h[0] + a * Math.cos(t)) + " " + r1(h[1] + a * Math.sin(t)); } out.push(line(d + "Z", c, 2)); });
      return out;
    },
    cm: function (p, c) {                                       // 進動的橢圓軌道
      var out = [], n = count(p, 2, 9);
      for (var i = 0; i < n; i++) out.push(el("ellipse", { cx: 75, cy: 82, rx: 68, ry: 30, fill: "none", stroke: c, "stroke-width": 2, transform: "rotate(" + r1(i * 180 / 9) + " 75 82)" }));
      return out;
    },
    op: function (p, c) {                                       // 雙狹縫：兩組圓形波疊在一起
      var out = [], n = count(p, 3, 15);
      for (var i = 1; i <= n; i++) [48, 102].forEach(function (x) { out.push(el("circle", { cx: x, cy: 160, r: i * 12, fill: "none", stroke: c, "stroke-width": 1.8 })); });
      return out;
    },
    ma: function (p, c) {                                       // 費氏螺線的向日葵
      var out = [], n = count(p, 30, 260);
      for (var i = 1; i <= n; i++) { var t = i * 2.39996, r = 6.4 * Math.sqrt(i); out.push(el("circle", { cx: r1(75 + r * Math.cos(t)), cy: r1(82 + r * Math.sin(t)), r: r1(1.4 + i / 130), fill: c })); }
      return out;
    },
    ot: function (p, c) {                                       // 一層一層的書頁
      var out = [];
      for (var i = 0; i < count(p, 4, 18); i++) out.push(line("M-6 " + (152 - i * 9) + "Q40 " + (138 - i * 9) + " 75 " + (152 - i * 9) + "T156 " + (152 - i * 9), c, 2.2));
      return out;
    }
  };

  function eyes(x, y, w, mood) {
    var out = [];
    if (mood === "yay") [-1, 1].forEach(function (s) { out.push(line("M" + (x + s * w - 5) + " " + (y + 2) + "q5 -8 10 0", INK, 2.6)); });
    else if (mood === "oops") [-1, 1].forEach(function (s) { out.push(line("M" + (x + s * w - 4) + " " + (y - 4) + "l8 8m0 -8l-8 8", INK, 2.4)); });
    else [-1, 1].forEach(function (s) { out.push(el("ellipse", { cx: x + s * w, cy: y + (mood === "think" ? -2 : 0), rx: 3.7, ry: 5.3, fill: INK }), el("circle", { cx: x + s * w + 1.3, cy: y - (mood === "think" ? 4.5 : 2), r: 1.5, fill: "#fff" })); });
    [-1, 1].forEach(function (s) { out.push(el("ellipse", { cx: x + s * (w + 7), cy: y + 8, rx: 4, ry: 2.3, fill: "#ff9db8" })); });
    out.push(mood === "yay" ? el("path", { d: "M" + (x - 5) + " " + (y + 6) + "q5 9 10 0z", fill: "#d8456a", stroke: INK, "stroke-width": 2, "stroke-linejoin": "round" }) : line(mood === "think" ? "M" + (x - 3) + " " + (y + 9) + "h6" : mood === "oops" ? "M" + (x - 5) + " " + (y + 10) + "q5 -5 10 0" : "M" + (x - 4) + " " + (y + 7) + "q4 5 8 0", INK, 2.2));
    return out;
  }
  function body(d, fill) { return el("path", { d: d, fill: fill, stroke: INK, "stroke-width": 2.6, "stroke-linejoin": "round", "stroke-linecap": "round" }); }
  function g(kids, cls) { return el("g", cls ? { "class": cls } : {}, kids); }
  var ROUND = "M47 88a28 28 0 1 1 56 0a28 28 0 1 1 -56 0z";
  var FACE = {
    em: function (c, m) { return [g([body("M82 34l-13 20h11l-5 14 18-20h-10l7-14z", c), body(ROUND, "#fff")].concat(eyes(75, 86, 10, m)), "bob")]; },
    sc: function (c, m) { return [el("ellipse", { cx: 75, cy: 126, rx: 37, ry: 8, fill: "#8fd9c3", stroke: INK, "stroke-width": 2.6 }), line("M54 117q4 -6 0 -11M75 117q4 -6 0 -11M96 117q4 -6 0 -11", INK, 2.2), g([body("M46 66q0-12 12-12h34q12 0 12 12v18q0 12-12 12h-34q-12 0-12-12z", "#fff"), body("M46 67v-1q0-12 12-12h34q12 0 12 12v1z", c)].concat(eyes(75, 79, 11, m)), "bob")]; },
    qm: function (c, m) { return [line("M113 72q12-14 0-28M37 72q-12-14 0-28", INK, 2.2, { "stroke-dasharray": "3 6" }), g([body("M44 98q0-46 31-46t31 46v18q-7.75-9-15.5 0q-7.75 9-15.5 0q-7.75-9-15.5 0q-7.75 9-15.5 0z", c)].concat(eyes(75, 84, 11, m)), "bob")]; },
    sm: function (c, m) { return [g([line("M75 38v24M66 48l9-11 9 11", INK, 2.8), body(ROUND, "#fff"), body("M47 90a28 28 0 0 0 56 0z", c)].concat(eyes(75, 84, 10, m)), "bob")]; },
    ss: function (c, m) { return [g([body("M75 46l36 21v42l-36 21-36-21v-42z", "#fff"), body("M75 46l36 21-36 21-36-21z", c)].concat(eyes(75, 101, 11, m)), "bob")]; },
    cm: function (c, m) { return [line("M75 26v34", INK, 2.6), line("M55 26h40", INK, 3.2), g([body("M49 88a26 26 0 1 1 52 0a26 26 0 1 1 -52 0z", c)].concat(eyes(75, 87, 10, m)), "swing")]; },
    op: function (c, m) { return [g([body("M75 44l38 68q2 6-5 6h-66q-7 0-5-6z", "#fff"), line("M20 92l32-6", INK, 2.6), line("M100 88l30 4M101 95l28 14M100 102l22 20", c, 3.4)].concat(eyes(75, 95, 10, m)), "bob")]; },
    ma: function (c, m) { return [g([body("M49 120v-52q0-16 16-16t16 16q0 10 -8 12", "none"), body(ROUND, "#fff"), line("M62 50q13-14 26 0", INK, 2.4), body("M68 45q7-12 14 0q-7 5-14 0z", c)].concat(eyes(75, 86, 10, m)), "bob")]; },
    ot: function (c, m) { return [g([body("M40 58q18-8 35 2q17-10 35-2v56q-18-8-35 2q-17-10-35-2z", "#fff"), line("M75 60v14M75 106v10", INK, 2), body("M96 54h9v20l-4.5-4-4.5 4z", c)].concat(eyes(75, 87, 13, m)), "bob")]; }
  };

  var A = { LOOK: LOOK, NAMES: Object.keys(LOOK) };
  function known(s) { return LOOK[s] ? s : "ot"; }
  /** 封面的圖案（不含書名；書名由畫面用一般的字寫，才會照大小換行）。 */
  A.cover = function (subject, grow) {
    var s = known(subject), c = LOOK[s];
    return el("svg", { viewBox: "0 0 150 164", preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true", focusable: "false" }, [el("rect", { width: 150, height: 164, fill: c[0] }), g(DRAW[s](grow || 0, c[1]))].concat(FACE[s](c[2], "")));
  };
  A.face = function (subject, mood) { var s = known(subject); return el("svg", { viewBox: "30 22 90 114", "aria-hidden": "true", focusable: "false" }, FACE[s](LOOK[s][2], mood || "")); };
  /** 解出來那一格後面的放射狀大星星。 */
  A.burst = function () { var d = ""; for (var i = 0; i < 32; i++) { var a = i * Math.PI / 16, r = i % 2 ? 1 : 0.76; d += (i ? "L" : "M") + r1(150 + 144 * r * Math.cos(a)) + " " + r1(60 + 57 * r * Math.sin(a)); } return el("svg", { viewBox: "0 0 300 120", "class": "burst", "aria-hidden": "true", focusable: "false", preserveAspectRatio: "none" }, [el("path", { d: d + "Z" })]); };
  root.LemmaArt = A;
})(self);
