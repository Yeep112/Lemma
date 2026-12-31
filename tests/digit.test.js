/* 從圖上讀出數據（docs/digit.js）：自己畫一張知道答案的圖，讀回來要對。 */
"use strict";
const test = require("node:test"), assert = require("node:assert");
globalThis.self = globalThis;
const D = require("../docs/digit.js");
const W = 900, H = 640, BOX = { l: 90, r: 860, t: 30, b: 560 };

/** 畫圖：白底、黑框、灰格線，每條線 {f, color, dash, w}；x 0～10、y −1～1（或自己給）。圖可以轉幾度。 */
function draw(lines, opt) {
  opt = Object.assign({ x: [0, 10], y: [-1, 1], turn: 0, grid: true }, opt);
  const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(255) }, cs = Math.cos(opt.turn), sn = Math.sin(opt.turn);
  const turn = (x, y) => [W / 2 + (x - W / 2) * cs - (y - H / 2) * sn, H / 2 + (x - W / 2) * sn + (y - H / 2) * cs];
  const dot = (x, y, c, r) => { [x, y] = turn(x, y); for (let j = Math.floor(y - r - 1); j <= y + r + 1; j++) for (let i = Math.floor(x - r - 1); i <= x + r + 1; i++) { if (i < 0 || j < 0 || i >= W || j >= H) continue; const a = Math.max(0, Math.min(1, r + 0.5 - Math.hypot(i + 0.5 - x, j + 0.5 - y))), k = (j * W + i) * 4; for (let q = 0; q < 3; q++) img.data[k + q] = Math.min(img.data[k + q], Math.round(255 + (c[q] - 255) * a)); } };
  const line = (x0, y0, x1, y1, c, r) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2); for (let i = 0; i <= n; i++) dot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c, r); };
  const X = (x) => BOX.l + (x - opt.x[0]) / (opt.x[1] - opt.x[0]) * (BOX.r - BOX.l), Y = (y) => BOX.b - (y - opt.y[0]) / (opt.y[1] - opt.y[0]) * (BOX.b - BOX.t);
  if (opt.grid) for (let k = 1; k < 10; k++) { line(X(k), BOX.t, X(k), BOX.b, [205, 205, 205], 0.6); line(BOX.l, Y(-1 + k / 5), BOX.r, Y(-1 + k / 5), [205, 205, 205], 0.6); }
  [[BOX.l, BOX.t, BOX.r, BOX.t], [BOX.l, BOX.b, BOX.r, BOX.b], [BOX.l, BOX.t, BOX.l, BOX.b], [BOX.r, BOX.t, BOX.r, BOX.b]].forEach((l) => line(...l, [0, 0, 0], 1));
  lines.forEach((l) => { let was = null, far = 0; for (let i = 0; i <= 6000; i++) { const x = opt.x[0] + (opt.x[1] - opt.x[0]) * i / 6000, p = [X(x), Y(l.f(x))]; if (was) far += Math.hypot(p[0] - was[0], p[1] - was[1]); was = p; if (!l.dash || far % (l.dash * 2) < l.dash) dot(p[0], p[1], l.color, l.w || 1.3); } });
  const at = (x, y, v) => { const p = turn(X(x), Y(y)); return { x: p[0] / W, y: p[1] / H, v }; };
  return { img, at, axes: [at(opt.x[0], opt.y[0], opt.x[0]), at(opt.x[1], opt.y[0], opt.x[1]), at(opt.x[0], opt.y[0], opt.y[0]), at(opt.x[0], opt.y[1], opt.y[1])] };
}
function read(pic, x, y) { const p = pic.at(x, y), f = D.frame(pic.axes), v = D.values(f, D.trace(pic.img, p.x, p.y), W, H); assert.ok(v.length > 10, "沒有讀到"); return v; }
const off = (v, f, a, b) => Math.max(...v.filter((p) => p[0] > a && p[0] < b).map((p) => Math.abs(p[1] - f(p[0]))));

test("座標軸：正的、斜的、對數的，來回都對；不能用的會說為什麼", () => {
  const a = [{ x: 0.1, y: 0.9, v: 0 }, { x: 0.9, y: 0.86, v: 300 }, { x: 0.1, y: 0.9, v: 1e-9 }, { x: 0.14, y: 0.1, v: 1e-5 }];
  for (const [lx, ly] of [[false, false], [false, true]]) { const f = D.frame(a, lx, ly); for (const [x, y] of [[0, 1e-9], [300, 1e-5], [123, 3e-7], [250, 8e-6]]) { const p = f.back(x, y), v = f.at(p[0], p[1]); assert.ok(Math.abs(v[0] - x) < 1e-6 && Math.abs(v[1] / y - 1) < 1e-6, [x, y, v]); } }
  assert.match(D.frame([]).why, /沒點/);
  assert.match(D.frame(a.map((p) => ({ x: p.x, y: p.y }))).why, /沒寫/);
  assert.match(D.frame(a, true).why, /大於 0/);
  assert.match(D.frame([a[0], Object.assign({}, a[1], { v: 0 }), a[2], a[3]]).why, /不能一樣/);
  assert.match(D.frame([a[0], a[1], a[0], Object.assign({}, a[1], { v: 5 })]).why, /方向/);
});

test("彩色曲線：格線、別條線穿過去也跟得住", () => {
  const f = (x) => 0.8 * Math.sin(x), g = (x) => 0.7 * Math.cos(x * 1.3), pic = draw([{ f, color: [200, 30, 40] }, { f: g, color: [30, 80, 200] }]);
  const v = read(pic, 1.5, f(1.5)), u = read(pic, 5, g(5));
  assert.ok(v[0][0] < 0.1 && v[v.length - 1][0] > 9.9);
  assert.ok(off(v, f, 0.1, 9.9) < 0.012, "紅線差 " + off(v, f, 0.1, 9.9)); assert.ok(off(u, g, 0.1, 9.9) < 0.012, "藍線差 " + off(u, g, 0.1, 9.9));
});

test("虛線、黑線（和座標軸同色）、沒點準、歪掉的圖、超導轉變那種陡的", () => {
  const f = (x) => 0.5 * Math.sin(x * 0.8) + 0.2;
  assert.ok(off(read(draw([{ f, color: [20, 140, 60], dash: 9 }]), 3, f(3)), f, 0.2, 9.8) < 0.02);
  const black = draw([{ f, color: [0, 0, 0] }]); assert.ok(off(read(black, 3, f(3) + 0.008), f, 0.1, 9.9) < 0.02);
  const turned = draw([{ f, color: [200, 30, 40] }], { turn: 0.035 }); assert.ok(off(read(turned, 3, f(3)), f, 0.2, 9.8) < 0.012);
  const step = (x) => 0.8 / (1 + Math.exp(-(x - 5) * 12)), v = read(draw([{ f: step, color: [200, 30, 40] }]), 2, step(2));
  assert.ok(off(v, step, 0.1, 4.6) < 0.012 && off(v, step, 5.4, 9.9) < 0.012);
  const half = v.find((p) => p[1] > 0.4); assert.ok(Math.abs(half[0] - 5) < 0.03, "轉變的位置 " + half[0]);
});

test("點到空白不會亂跟；表格的位數照圖的解析度", () => {
  const pic = draw([{ f: () => 0.5, color: [200, 30, 40] }], { grid: false }), p = pic.at(5, -0.5);
  assert.deepEqual(D.trace(pic.img, p.x, p.y), []);
  assert.deepEqual([D.show(1.23456, 0.01), D.show(0.000012345, 1e-7), D.show(123456, 100), D.show(0.0004, 0.01), D.show(-3.14159, 0.0005)], ["1.235", "1.234e-5", "1.2346e+5", "0", "-3.1416"]);
  assert.equal(D.text([[1, 2, 0.01, 0.01]], ["T (K)", "R"], "\t"), "T (K)\tR\n1.00\t2.000");
  assert.equal(D.thin(Array.from({ length: 1000 }, (_, i) => [i, i]), 300).length, 300);
});

test("和自己的數據比", () => {
  const got = D.parse("T (K),R (ohm)\n1,10\n2\t20.5\n\n\"3\"  30\nabc\n0.5;5\n");
  assert.deepEqual(got, { pts: [[0.5, 5], [1, 10], [2, 20.5], [3, 30]], skipped: 2 });
  const c = D.compare([[1, 10], [2, 20], [4, 40]], got.pts);
  assert.equal(c.n, 3); assert.ok(Math.abs(c.mean - 0.5 / 3) < 1e-12); assert.deepEqual(c.max, [2, 0.5]); assert.deepEqual([c.from, c.to, c.span], [1, 3, 10]);
  assert.equal(D.compare([[1, 1], [2, 2]], [[5, 5]]), null);
});
