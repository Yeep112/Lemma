/* Lemma — 從圖上讀出數據（不碰畫面，也不碰資料；畫面在 plot.js）。位置一律是圖上的比例：左上 0,0、右下 1,1。
 *   frame(axes, logx, logy)   四個刻度（x 軸兩點、y 軸兩點）→ {at(px, py) → [x, y]、back(x, y) → [px, py]、why 為什麼還不行}；圖歪了、斜了也對
 *   trace(圖, x, y, tol)      從點到的地方往左右一欄一欄跟著同一個顏色走：虛線、被座標軸或格線穿過都接得下去
 *   show(v, dv)               數字照圖的解析度留幾位，不裝得比較準
 *   table / parse / compare   變成表格、讀貼進來的兩欄數字、兩組數據差多少
 */
(function (root) {
  "use strict";
  var D = {};

  D.frame = function (axes, logx, logy) {
    var a = axes || [], bad = null;
    function ok(p) { return p && typeof p.x === "number" && typeof p.y === "number"; }
    if (a.length < 4 || !a.every(ok)) return { why: "還有刻度沒點" };
    if (!a.every(function (p) { return typeof p.v === "number"; })) return { why: "還有刻度的數字沒寫" };
    function lift(v, log) { return log ? (v > 0 ? Math.log(v) / Math.LN10 : NaN) : v; }
    var u1 = lift(a[0].v, logx), u2 = lift(a[1].v, logx), v1 = lift(a[2].v, logy), v2 = lift(a[3].v, logy);
    if (isNaN(u1 + u2 + v1 + v2)) bad = "對數軸的刻度要大於 0";
    else if (u1 === u2 || v1 === v2) bad = "同一軸的兩個刻度不能一樣";
    // x 的值沿著 y 軸的方向不變（反過來也是），所以圖歪了也算得對
    var ex = [a[1].x - a[0].x, a[1].y - a[0].y], ey = [a[3].x - a[2].x, a[3].y - a[2].y], det = ex[0] * ey[1] - ex[1] * ey[0];
    if (!bad && Math.abs(det) < 1e-3 * Math.max(0.05, Math.hypot(ex[0], ex[1])) * Math.max(0.05, Math.hypot(ey[0], ey[1]))) bad = "兩條軸的方向一樣，請確認 x 軸、y 軸各點了兩個刻度";
    if (bad) return { why: bad };
    function drop(w, log) { return log ? Math.pow(10, w) : w; }
    return {
      at: function (px, py) {
        var s = ((px - a[0].x) * ey[1] - (py - a[0].y) * ey[0]) / det, t = ((px - a[2].x) * ex[1] - (py - a[2].y) * ex[0]) / -det;
        return [drop(u1 + (u2 - u1) * s, logx), drop(v1 + (v2 - v1) * t, logy)];
      },
      back: function (x, y) {
        var s = (lift(x, logx) - u1) / (u2 - u1), t = (lift(y, logy) - v1) / (v2 - v1);
        if (!isFinite(s + t)) return null;
        // 解：p 在 x 方向的分量是 s、在 y 方向的分量是 t
        var c1 = a[0].x * ey[1] - a[0].y * ey[0] + s * det, c2 = a[2].x * ex[1] - a[2].y * ex[0] - t * det;
        return [(ex[0] * c1 - ey[0] * c2) / det, (ex[1] * c1 - ey[1] * c2) / det];
      }
    };
  };

  function gap(d, i, c) { var r = d[i] - c[0], g = d[i + 1] - c[1], b = d[i + 2] - c[2]; return Math.sqrt(r * r + g * g + b * b); }
  /** 點到的地方附近最像線的那一格（離底色最遠）：不用點得很準。 */
  D.pick = function (img, fx, fy) {
    var W = img.width, H = img.height, d = img.data, cx = Math.round(fx * W), cy = Math.round(fy * H), R = Math.max(3, Math.round(Math.max(W, H) * 0.006)), best = null, count = {}, bg = [255, 255, 255], most = 0;
    for (var k = 0; k < d.length; k += 4 * 97) { var key = (d[k] >> 4) + "," + (d[k + 1] >> 4) + "," + (d[k + 2] >> 4); count[key] = (count[key] || 0) + 1; if (count[key] > most) { most = count[key]; bg = [d[k], d[k + 1], d[k + 2]]; } }
    for (var y = Math.max(0, cy - R); y <= Math.min(H - 1, cy + R); y++) for (var x = Math.max(0, cx - R); x <= Math.min(W - 1, cx + R); x++) {
      var i = (y * W + x) * 4, far = gap(d, i, bg) - 4 * Math.hypot(x - cx, y - cy);
      if (!best || far > best.far) best = { far: far, x: x, y: y, c: [d[i], d[i + 1], d[i + 2]] };
    }
    return best && gap(d, (best.y * W + best.x) * 4, bg) > 40 ? { x: best.x, y: best.y, c: best.c, bg: bg } : null;
  };
  /** → 一欄一點 [[px, py]]（比例）；點到空白 → [] */
  D.trace = function (img, fx, fy, tol) {
    var W = img.width, H = img.height, d = img.data, s = D.pick(img, fx, fy);
    if (!s) return [];
    var near = Math.min(tol || 70, 0.6 * Math.sqrt([0, 1, 2].reduce(function (t, i) { return t + Math.pow(s.c[i] - s.bg[i], 2); }, 0)));
    function runs(x) { var out = [], from = -1; for (var y = 0; y <= H; y++) { var on = y < H && gap(d, (y * W + x) * 4, s.c) <= near; if (on && from < 0) from = y; else if (!on && from >= 0) { if (out.length && from - out[out.length - 1][1] <= 2) out[out.length - 1][1] = y - 1; else out.push([from, y - 1]); from = -1; } } return out; }
    function away(r, y) { return y < r[0] ? r[0] - y : y > r[1] ? y - r[1] : 0; }
    function best(list, y) { return list.reduce(function (b, r) { return !b || away(r, y) < away(b, y) ? r : b; }, null); }
    var first = best(runs(s.x), s.y);
    if (!first) return [];
    var thick = Math.min(first[1] - first[0] + 1, Math.max(3, H * 0.02)), jump = Math.max(5, H * 0.03), empty = Math.max(8, W * 0.035), pts = {};
    function mid(r, y, slope) { var len = r[1] - r[0] + 1; return len > H * 0.55 || (len > 3 * thick + 3 * Math.abs(slope) + 6 && len > H * 0.25) ? Math.min(r[1], Math.max(r[0], y)) : (r[0] + r[1]) / 2; }      // 穿過整張圖的直線（座標軸、格線）：照原本的方向過去
    pts[s.x] = mid(first, s.y, 0);
    [1, -1].forEach(function (way) {
      var y = pts[s.x], slope = 0, miss = 0, last = [[s.x, y]];
      for (var x = s.x + way; x >= 0 && x < W && miss <= empty; x += way) {
        var want = y + slope * (miss + 1), r = best(runs(x), want), ok = r && away(r, want) <= jump + 1.5 * Math.abs(slope) + miss * (0.5 + Math.abs(slope) * 0.5);
        if (!ok) { miss++; continue; }
        y = mid(r, want, slope); pts[x] = y; miss = 0;
        last.push([x, y]); if (last.length > 7) last.shift();
        var a = last[0], b = last[last.length - 1]; slope = last.length > 2 ? (b[1] - a[1]) / Math.abs(b[0] - a[0]) : 0;
      }
    });
    return Object.keys(pts).map(Number).sort(function (a, b) { return a - b; }).map(function (x) { return [(x + 0.5) / W, (pts[x] + 0.5) / H]; });
  };
  /** 太多點：平均留 n 個（頭尾都在）。 */
  D.thin = function (pts, n) { if (pts.length <= n) return pts; return Array.from({ length: n }, function (_, i) { return pts[Math.round(i * (pts.length - 1) / (n - 1))]; }); };

  D.show = function (v, dv) {
    if (!isFinite(v)) return "";
    var p = !dv || !v ? 4 : Math.min(7, Math.max(1, Math.ceil(Math.log(Math.abs(v) / dv) / Math.LN10) + 1));
    if (dv && Math.abs(v) < dv / 2) return "0";
    var s = Number(v.toPrecision(p));
    return Math.abs(s) >= 1e5 || (s && Math.abs(s) < 1e-4) ? s.toExponential(Math.max(0, p - 1)) : s.toFixed(Math.max(0, Math.min(8, p - 1 - Math.floor(Math.log(Math.abs(s) || 1) / Math.LN10))));
  };
  /** 一條曲線（位置）→ [[x, y, dx, dy]]，照 x 排；dx、dy 是圖上半格（px 是圖的寬、高）代表多少。 */
  D.values = function (frame, pts, W, H) {
    return pts.map(function (p) { var v = frame.at(p[0], p[1]), r = frame.at(p[0] + 0.5 / W, p[1]), u = frame.at(p[0], p[1] + 0.5 / H); return [v[0], v[1], Math.abs(r[0] - v[0]) + Math.abs(u[0] - v[0]), Math.abs(r[1] - v[1]) + Math.abs(u[1] - v[1])]; }).filter(function (v) { return isFinite(v[0]) && isFinite(v[1]); }).sort(function (a, b) { return a[0] - b[0]; });
  };
  D.text = function (rows, names, sep) { return [names.join(sep)].concat(rows.map(function (r) { return D.show(r[0], r[2]) + sep + D.show(r[1], r[3]); })).join("\n"); };

  /** 貼進來的兩欄數字（Excel、CSV、空白都可以；標題和看不懂的行略過）→ {pts: [[x, y]], skipped} */
  D.parse = function (text) {
    var pts = [], skipped = 0;
    String(text || "").split(/\r?\n/).forEach(function (line) {
      if (!line.trim()) return;
      var got = line.trim().split(/\s*[\t,;]\s*|\s+/).map(function (x) { return x.replace(/^["']|["']$/g, ""); }), x = Number(got[0]), y = Number(got[1]);
      if (got.length > 1 && got[0] !== "" && got[1] !== "" && isFinite(x) && isFinite(y)) pts.push([x, y]); else skipped++;
    });
    return { pts: pts.sort(function (a, b) { return a[0] - b[0]; }), skipped: skipped };
  };
  /** 我的數據和圖上的曲線：重疊的範圍裡，在我的每個 x 內插圖上的 y 再比。→ {n, from, to, mean 平均差, rms, max: [x, 差], span 曲線在這段的高低差} 或 null（沒有重疊） */
  D.compare = function (curve, mine) {
    var c = curve.filter(function (p, i) { return !i || p[0] > curve[i - 1][0]; });
    if (c.length < 2) return null;
    var lo = c[0][0], hi = c[c.length - 1][0], k = 0, rows = [], low = Infinity, high = -Infinity;
    mine.forEach(function (m) {
      if (m[0] < lo || m[0] > hi) return;
      while (k < c.length - 2 && c[k + 1][0] < m[0]) k++;
      while (k > 0 && c[k][0] > m[0]) k--;
      var a = c[k], b = c[k + 1], y = a[1] + (b[1] - a[1]) * (m[0] - a[0]) / (b[0] - a[0]);
      rows.push([m[0], m[1] - y]);
    });
    if (!rows.length) return null;
    var from = rows[0][0], to = rows[rows.length - 1][0];
    c.forEach(function (p) { if (p[0] >= from && p[0] <= to) { low = Math.min(low, p[1]); high = Math.max(high, p[1]); } });
    return { n: rows.length, from: from, to: to, mean: rows.reduce(function (t, r) { return t + r[1]; }, 0) / rows.length, rms: Math.sqrt(rows.reduce(function (t, r) { return t + r[1] * r[1]; }, 0) / rows.length), max: rows.reduce(function (b, r) { return Math.abs(r[1]) > Math.abs(b[1]) ? r : b; }), span: high > low ? high - low : 0 };
  };

  root.LemmaDigit = D;
  if (typeof module !== "undefined") module.exports = D;
})(typeof self !== "undefined" ? self : globalThis);
