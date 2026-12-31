/* Lemma — 驗算（只在這台裝置上算；不連網、不用套件、不執行文字裡的程式碼：自己讀算式、自己算）。
 *
 * 做法：把兩邊的式子用很多組隨便挑的數字代進去比。對的恆等式每一組都一樣；錯的幾乎一定會有一組不一樣，而且說得出是哪一組。
 * 微分是照規則推出來的（不是近似），積分、極限、級數是數值算的。算不出來就說算不出來，不當成對。
 *
 * 一行一個檢查（docs/core.js 的 answer 從回答裡拿出來的，也可以自己打）：
 *   代回：d(B0*exp(-x/L),x,2) = B0*exp(-x/L)/L^2 ; x>0
 *   極限：lim(B0*exp(-x/L),x,inf) = 0
 *   單位：B0*exp(-x/L) -> T ; B0=T, x=m, L=m
 *   數值：B0*exp(-x/L) = 0.0135 ; B0=0.1, x=100 nm, L=50 nm
 *
 *   run(行) → {state: "ok" 對 | "bad" 錯 | "none" 驗不了, kind, say}     same(甲, 乙) → 兩個算式一不一樣
 */
(function (root) {
  "use strict";
  var K = {};
  function Stop(say) { this.say = say; }
  function stop(say) { throw new Stop(say); }

  // ------------------------------------------------------------ 複數
  function cx(re, im) { return [re, im || 0]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
  function mul(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
  function div(a, b) {
    if (!a[1] && !b[1]) return [a[0] / b[0], 0];
    var s = Math.hypot(b[0], b[1]), r = b[0] / s, i = b[1] / s;
    return [(a[0] * r + a[1] * i) / s, (a[1] * r - a[0] * i) / s];
  }
  function size(a) { return Math.hypot(a[0], a[1]); }
  function cexp(a) { var m = Math.exp(a[0]); return a[1] ? [m * Math.cos(a[1]), m * Math.sin(a[1])] : [m, 0]; }
  function cln(a) { return [Math.log(size(a)), Math.atan2(a[1], a[0])]; }
  function pow(a, b) {
    if (!a[0] && !a[1]) return b[0] > 0 ? [0, 0] : b[0] === 0 && !b[1] ? [1, 0] : [NaN, 0];
    if (!b[1] && b[0] === Math.round(b[0]) && Math.abs(b[0]) <= 64) {      // 整數次方直接乘：不會多出一點點虛部
      var n = Math.abs(b[0]), out = [1, 0], x = a;
      while (n) { if (n & 1) out = mul(out, x); x = mul(x, x); n >>= 1; }
      return b[0] < 0 ? div([1, 0], out) : out;
    }
    if (!a[1] && !b[1] && a[0] > 0) return [Math.pow(a[0], b[0]), 0];
    return cexp(mul(b, cln(a)));
  }
  function sqrt(a) {
    if (!a[1]) return a[0] >= 0 ? [Math.sqrt(a[0]), 0] : [0, Math.sqrt(-a[0])];
    var r = size(a), re = Math.sqrt((r + Math.abs(a[0])) / 2), im = a[1] / (2 * re);
    return a[0] >= 0 ? [re, im] : [Math.abs(im), a[1] < 0 ? -re : re];
  }
  function csin(a) { return a[1] ? [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])] : [Math.sin(a[0]), 0]; }
  function ccos(a) { return a[1] ? [Math.cos(a[0]) * Math.cosh(a[1]), -Math.sin(a[0]) * Math.sinh(a[1])] : [Math.cos(a[0]), 0]; }
  function csinh(a) { return a[1] ? [Math.sinh(a[0]) * Math.cos(a[1]), Math.cosh(a[0]) * Math.sin(a[1])] : [Math.sinh(a[0]), 0]; }
  function ccosh(a) { return a[1] ? [Math.cosh(a[0]) * Math.cos(a[1]), Math.sinh(a[0]) * Math.sin(a[1])] : [Math.cosh(a[0]), 0]; }
  function real(f, lo, hi) { return function (a) { return a[1] || a[0] < lo || a[0] > hi ? [NaN, 0] : [f(a[0]), 0]; }; }

  var F1 = {
    sqrt: sqrt, exp: cexp, ln: cln, log: cln, log10: function (a) { return div(cln(a), [Math.LN10, 0]); },
    sin: csin, cos: ccos, tan: function (a) { return div(csin(a), ccos(a)); }, cot: function (a) { return div(ccos(a), csin(a)); },
    sec: function (a) { return div([1, 0], ccos(a)); }, csc: function (a) { return div([1, 0], csin(a)); },
    sinh: csinh, cosh: ccosh, tanh: function (a) { return !a[1] ? [Math.tanh(a[0]), 0] : div(csinh(a), ccosh(a)); },
    coth: function (a) { return div(ccosh(a), csinh(a)); }, sech: function (a) { return div([1, 0], ccosh(a)); }, csch: function (a) { return div([1, 0], csinh(a)); },
    asin: real(Math.asin, -1, 1), acos: real(Math.acos, -1, 1), atan: real(Math.atan, -Infinity, Infinity),
    asinh: real(Math.asinh, -Infinity, Infinity), acosh: real(Math.acosh, 1, Infinity), atanh: real(Math.atanh, -1, 1),
    abs: function (a) { return [size(a), 0]; }, re: function (a) { return [a[0], 0]; }, im: function (a) { return [a[1], 0]; }, conj: function (a) { return [a[0], -a[1]]; }
  };
  var SAME_AS = { arcsin: "asin", arccos: "acos", arctan: "atan", cosec: "csc", diff: "d", integrate: "int", limit: "lim" };

  /** 等分加起來：週期函數、兩端都很快變成 0 的，梯形法很準。 */
  function even(f, a, b, n) { var h = (b - a) / n, s = (f(a) + f(b)) / 2; for (var i = 1; i < n; i++) s += f(a + i * h); return s * h; }
  function whole(n) { if (n[1] || n[0] !== Math.round(n[0]) || Math.abs(n[0]) > 60) stop("階數要是整數"); return Math.abs(n[0]); }
  function plain(x) { return x[1] ? NaN : x[0]; }
  var F2 = {
    J: function (n, x) { var m = whole(n), v = plain(x), s = n[0] < 0 && m % 2 ? -1 : 1; return [s * even(function (t) { return Math.cos(m * t - v * Math.sin(t)); }, 0, Math.PI, 400) / Math.PI, 0]; },
    I: function (n, x) { var m = whole(n), v = plain(x); return [even(function (t) { return Math.exp(v * Math.cos(t)) * Math.cos(m * t); }, 0, Math.PI, 400) / Math.PI, 0]; },
    K: function (n, x) { var m = whole(n), v = plain(x); return v > 0 ? [even(function (t) { var e = -v * Math.cosh(t); return e < -700 ? 0 : Math.exp(e) * Math.cosh(m * t); }, 0, 12, 1200), 0] : [NaN, 0]; },
    P: function (n, x) { var m = whole(n), a = [1, 0], b = x; if (!m) return a; for (var k = 1; k < m; k++) { var t = sub(mul([(2 * k + 1) / (k + 1), 0], mul(x, b)), mul([k / (k + 1), 0], a)); a = b; b = t; } return b; }
  };

  // ------------------------------------------------------------ 讀算式
  var LET = /[A-Za-z_\u00b5\u0370-\u03ff\u1f00-\u1fff\u2107\u210f\u2126]/, WORD = /[A-Za-z0-9_'\u00b5\u0370-\u03ff\u1f00-\u1fff\u2080-\u2089\u2107\u210f\u2126]/;
  var SUBS = { "\u210f": "hbar", "\u2126": "Ohm", "\u03a9": "Ohm", "\u00b5": "u", "\u03c0": "pi" };

  function tokens(text) {
    var s = String(text).replace(/[\u00d7\u22c5\u00b7\u2217]/g, "*").replace(/[\u2212\u2013\u2014]/g, "-").replace(/\u00f7/g, "/").replace(/\u221e/g, " inf ").replace(/\u221a/g, "sqrt")
      .replace(/\u00b2/g, "^2").replace(/\u00b3/g, "^3").replace(/\uff08/g, "(").replace(/\uff09/g, ")").replace(/\uff0c/g, ",").replace(/\*\*/g, "^").replace(/[\[{]/g, "(").replace(/[\]}]/g, ")");
    var out = [], i = 0, m;
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if ((m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i)))) { out.push({ k: "n", v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if (LET.test(c)) {
        var j = i + 1;
        while (j < s.length && WORD.test(s[j])) j++;
        var name = s.slice(i, j).replace(/[\u2080-\u2089]/g, function (x) { return String(x.charCodeAt(0) - 0x2080); });
        out.push({ k: "w", v: SUBS[name] || name }); i = j; continue;
      }
      if ("+-*/^(),|".indexOf(c) >= 0) { out.push({ k: c }); i++; continue; }
      stop("看不懂「" + c + "」");
    }
    return out;
  }

  /** 算式 → 樹：["n", 數]、["v", 名字]、["+" "-" "*" "/" "^", 左, 右]、["~", 值]（負號）、["f", 名字, [引數]] */
  function parse(text) {
    var t = tokens(text), at = 0, depth = 0;
    if (!t.length) stop("沒有寫式子");
    if (t.length > 3000) stop("式子太長了");
    function is(k) { return at < t.length && t[at].k === k; }
    function need(k) { if (!is(k)) stop(k === ")" ? "少了右括號" : "這裡應該是「" + k + "」"); at++; }
    function sum() {
      if (++depth > 200) stop("括號太多層了");
      var a = term();
      while (is("+") || is("-")) { var op = t[at++].k; a = [op, a, term()]; }
      depth--;
      return a;
    }
    function term() {
      var a = sign();
      for (;;) {
        if (is("*") || is("/")) { var op = t[at++].k; a = [op, a, sign()]; }
        else if (at < t.length && (t[at].k === "w" || t[at].k === "n" || t[at].k === "(") && at > 0 && (t[at - 1].k === "n" || t[at - 1].k === ")" || t[at - 1].k === "w")) a = ["*", a, power()];      // 2x、2(x+1)、50 nm
        else return a;
      }
    }
    function sign() { if (is("-")) { at++; return ["~", sign()]; } if (is("+")) { at++; return sign(); } return power(); }
    function power() { var a = atom(); if (is("^")) { at++; return ["^", a, sign()]; } return a; }
    function atom() {
      if (is("n")) return ["n", t[at++].v];
      if (is("(")) { at++; var a = sum(); need(")"); return a; }
      if (is("|")) { at++; var b = sum(); need("|"); return ["f", "abs", [b]]; }
      if (is("w")) {
        var name = t[at++].v;
        name = SAME_AS[name] || name;
        if (is("(") && (F1[name] || F2[name] || /^(d|int|lim|sum)$/.test(name))) {
          at++;
          var args = [sum()];
          while (is(",")) { at++; args.push(sum()); }
          need(")");
          return call(name, args);
        }
        if (F1[name]) stop(name + " 後面要有括號");
        if (is("(") && !/^(pi|i|inf)$/.test(name)) stop("不認得函數「" + name + "」（要相乘請寫 " + name + "*(…)）");
        return ["v", name];
      }
      return stop(at < t.length ? "「" + t[at].k + "」的位置不對" : "式子沒有寫完");
    }
    var tree = sum();
    if (at < t.length) stop(is(")") ? "多了右括號" : is(",") ? "這裡不應該有逗號" : "看不懂後半段");
    return tree;
  }

  function call(name, a) {
    var n = a.length;
    function v(i) { if (!a[i] || a[i][0] !== "v") stop(name + " 的第 " + (i + 1) + " 個要是變數"); return a[i][1]; }
    if (F1[name]) { if (n !== 1) stop(name + " 只能放一個值"); return ["f", name, a]; }
    if (F2[name]) { if (n !== 2) stop(name + " 要寫 " + name + "(階數, x)"); return ["f", name, a]; }
    if (name === "d") {
      var times = n === 3 ? a[2] : ["n", 1];
      if (n < 2 || n > 3 || times[0] !== "n" || times[1] !== Math.round(times[1]) || times[1] < 1 || times[1] > 6) stop("微分要寫 d(式子, 變數) 或 d(式子, 變數, 次數)");
      return ["d", a[0], v(1), times[1]];
    }
    if (name === "lim") { if (n !== 3) stop("極限要寫 lim(式子, 變數, 趨近到哪)"); return ["lim", a[0], v(1), a[2]]; }
    if (n !== 4) stop(name + " 要寫 " + name + "(式子, 變數, 從, 到)");
    return [name, a[0], v(1), a[2], a[3]];
  }

  function names(e, out, bound) {
    out = out || Object.create(null); bound = bound || Object.create(null);
    if (e[0] === "v") { if (!bound[e[1]] && !/^(pi|i|inf)$/.test(e[1])) out[e[1]] = 1; }
    else if (e[0] === "f") e[2].forEach(function (x) { names(x, out, bound); });
    else if (e[0] === "int" || e[0] === "sum" || e[0] === "lim") {
      var b = Object.assign(Object.create(null), bound); b[e[2]] = 1;
      names(e[1], out, b);
      e.slice(3).forEach(function (x) { names(x, out, bound); });
    } else if (e[0] === "d") { names(e[1], out, bound); names(["v", e[2]], out, bound); }
    else e.slice(1).forEach(function (x) { if (Array.isArray(x)) names(x, out, bound); });
    return out;
  }

  // ------------------------------------------------------------ 微分（照規則推）
  function N(x) { return ["n", x]; }
  function isN(e, x) { return e[0] === "n" && e[1] === x; }
  function pl(a, b) { return isN(a, 0) ? b : isN(b, 0) ? a : ["+", a, b]; }
  function mi(a, b) { return isN(b, 0) ? a : isN(a, 0) ? ["~", b] : ["-", a, b]; }
  function ti(a, b) { return isN(a, 0) || isN(b, 0) ? N(0) : isN(a, 1) ? b : isN(b, 1) ? a : ["*", a, b]; }
  function dv(a, b) { return isN(a, 0) ? N(0) : ["/", a, b]; }
  function fn(name) { return ["f", name, [].slice.call(arguments, 1)]; }
  function sq(a) { return ["^", a, N(2)]; }
  var D1 = {
    sqrt: function (u) { return dv(N(1), ti(N(2), fn("sqrt", u))); }, exp: function (u) { return fn("exp", u); }, ln: function (u) { return dv(N(1), u); }, log: function (u) { return dv(N(1), u); },
    log10: function (u) { return dv(N(1), ti(u, N(Math.LN10))); }, sin: function (u) { return fn("cos", u); }, cos: function (u) { return ["~", fn("sin", u)]; },
    tan: function (u) { return dv(N(1), sq(fn("cos", u))); }, cot: function (u) { return ["~", dv(N(1), sq(fn("sin", u)))]; }, sec: function (u) { return ti(fn("sec", u), fn("tan", u)); }, csc: function (u) { return ["~", ti(fn("csc", u), fn("cot", u))]; },
    sinh: function (u) { return fn("cosh", u); }, cosh: function (u) { return fn("sinh", u); }, tanh: function (u) { return dv(N(1), sq(fn("cosh", u))); },
    coth: function (u) { return ["~", dv(N(1), sq(fn("sinh", u)))]; }, sech: function (u) { return ["~", ti(fn("sech", u), fn("tanh", u))]; }, csch: function (u) { return ["~", ti(fn("csch", u), fn("coth", u))]; },
    asin: function (u) { return dv(N(1), fn("sqrt", mi(N(1), sq(u)))); }, acos: function (u) { return ["~", dv(N(1), fn("sqrt", mi(N(1), sq(u))))]; }, atan: function (u) { return dv(N(1), pl(N(1), sq(u))); },
    asinh: function (u) { return dv(N(1), fn("sqrt", pl(sq(u), N(1)))); }, acosh: function (u) { return dv(N(1), fn("sqrt", mi(sq(u), N(1)))); }, atanh: function (u) { return dv(N(1), mi(N(1), sq(u))); }
  };
  var D2 = {
    J: function (n, u) { return mi(fn("J", mi(n, N(1)), u), ti(dv(n, u), fn("J", n, u))); }, I: function (n, u) { return mi(fn("I", mi(n, N(1)), u), ti(dv(n, u), fn("I", n, u))); },
    K: function (n, u) { return mi(["~", fn("K", mi(n, N(1)), u)], ti(dv(n, u), fn("K", n, u))); },
    P: function (n, u) { return ti(n, dv(mi(ti(u, fn("P", n, u)), fn("P", ["f", "abs", [mi(n, N(1))]], u)), mi(sq(u), N(1)))); }
  };
  var work = 0;
  function diff(e, x) {
    if (++work > 200000) stop("微分太複雜了，算不完");
    var a = e[1], b = e[2];
    if (e[0] !== "v" && !names(e)[x]) return N(0);
    switch (e[0]) {
      case "n": return N(0);
      case "v": return N(a === x ? 1 : 0);
      case "~": return ["~", diff(a, x)];
      case "+": return pl(diff(a, x), diff(b, x));
      case "-": return mi(diff(a, x), diff(b, x));
      case "*": return pl(ti(diff(a, x), b), ti(a, diff(b, x)));
      case "/": return dv(mi(ti(diff(a, x), b), ti(a, diff(b, x))), sq(b));
      case "^":
        if (!names(b)[x]) return ti(ti(b, ["^", a, mi(b, N(1))]), diff(a, x));
        return ti(e, pl(ti(diff(b, x), fn("ln", a)), ti(b, dv(diff(a, x), a))));
      case "f":
        if (D1[a]) return ti(D1[a](b[0]), diff(b[0], x));
        if (D2[a]) { if (names(b[0])[x]) stop("不能對階數微分"); return ti(D2[a](b[0], b[1]), diff(b[1], x)); }
        return stop(a + " 不能微分");
      case "d": return diff(expand(e), x);
      case "int": case "sum":
        if (names(e[3])[x] || names(e[4])[x]) {
          if (e[0] === "sum") return stop("總和的範圍裡有要微分的變數，驗不了");
          var at = function (lim) { return ti(put(e[1], e[2], lim), diff(lim, x)); };      // 萊布尼茲法則
          var edge = mi(at(e[4]), at(e[3]));
          return e[2] === x || !names(e[1])[x] ? edge : pl(edge, ["int", diff(e[1], x), e[2], e[3], e[4]]);
        }
        return [e[0], diff(e[1], x), e[2], e[3], e[4]];
    }
    return stop("極限裡面不能微分");
  }
  function put(e, x, by) {      // 把變數換成式子
    if (e[0] === "v") return e[1] === x ? by : e;
    if (e[0] === "n") return e;
    if (e[0] === "f") return ["f", e[1], e[2].map(function (y) { return put(y, x, by); })];
    if (e[0] === "d") return put(expand(e), x, by);
    if (e[0] === "int" || e[0] === "sum" || e[0] === "lim") return [e[0], e[2] === x ? e[1] : put(e[1], x, by), e[2]].concat(e.slice(3).map(function (y) { return put(y, x, by); }));
    return [e[0]].concat(e.slice(1).map(function (y) { return put(y, x, by); }));
  }
  /** 把 d(…) 都換成微分好的式子。 */
  function expand(e) {
    if (e[0] === "n" || e[0] === "v") return e;
    if (e[0] === "f") return ["f", e[1], e[2].map(expand)];
    if (e[0] === "d") { var out = expand(e[1]); for (var i = 0; i < e[3]; i++) out = diff(out, e[2]); return out; }
    if (e[0] === "int" || e[0] === "sum" || e[0] === "lim") return [e[0], expand(e[1]), e[2]].concat(e.slice(3).map(expand));
    return [e[0]].concat(e.slice(1).map(expand));
  }

  // ------------------------------------------------------------ 代數字算
  var big = 0, loose = false, slack = 0, evals = 0;      // big：過程中出現過最大的數（看「剩下來的一點點」是不是只是捨入）；loose：用到積分、極限這類近似的；slack：極限大概有多不準
  function val(e, env) {
    if (++evals > 3e6) stop("算太久了，先不驗");
    var v;
    switch (e[0]) {
      case "n": v = [e[1], 0]; break;
      case "v":
        if (e[1] === "pi") v = [Math.PI, 0]; else if (e[1] === "i") v = [0, 1]; else if (e[1] === "inf") v = [Infinity, 0];
        else if (env[e[1]] === undefined) return stop("不知道 " + e[1] + " 是多少"); else v = env[e[1]];
        break;
      case "~": var a = val(e[1], env); v = [-a[0], a[1] ? -a[1] : 0]; break;
      case "+": v = add(val(e[1], env), val(e[2], env)); break;
      case "-": v = sub(val(e[1], env), val(e[2], env)); break;
      case "*": v = mul(val(e[1], env), val(e[2], env)); break;
      case "/": v = div(val(e[1], env), val(e[2], env)); break;
      case "^": v = pow(val(e[1], env), val(e[2], env)); break;
      case "f": v = F1[e[1]] ? F1[e[1]](val(e[2][0], env)) : F2[e[1]](val(e[2][0], env), val(e[2][1], env)); break;
      case "int": v = area(e, env); break;
      case "sum": v = series(e, env); break;
      case "lim": v = limit(e, env); break;
      default: v = val(expand(e), env);
    }
    var s = size(v);
    if (s > big && s < Infinity) big = s;
    return v;
  }
  function using(env, x, v) { var o = Object.create(env); o[x] = v; return o; }

  function area(e, env) {
    loose = true;
    var a = plain(val(e[3], env)), b = plain(val(e[4], env)), keep = big, turn = 1;
    if (a > b) { var t = a; a = b; b = t; turn = -1; }
    if (a === b) return [0, 0];
    function f(x) { var v = val(e[1], using(env, e[2], [x, 0])); return isFinite(v[0]) && isFinite(v[1]) ? v : null; }
    var map;                                                    // 兩端很密的換變數（tanh-sinh、exp-sinh、sinh-sinh）：端點有奇點也算得準
    if (a === -Infinity && b === Infinity) map = function (t) { var s = Math.PI / 2 * Math.sinh(t); return [Math.sinh(s), Math.cosh(s) * Math.PI / 2 * Math.cosh(t)]; };
    else if (b === Infinity) map = function (t) { var s = Math.exp(Math.PI / 2 * Math.sinh(t)); return [a + s, s * Math.PI / 2 * Math.cosh(t)]; };
    else if (a === -Infinity) map = function (t) { var s = Math.exp(Math.PI / 2 * Math.sinh(t)); return [b - s, s * Math.PI / 2 * Math.cosh(t)]; };
    else map = function (t) { var u = Math.PI / 2 * Math.sinh(t), c = Math.cosh(u); return [(a + b) / 2 + (b - a) / 2 * Math.tanh(u), (b - a) / 2 * Math.PI / 2 * Math.cosh(t) / (c * c)]; };
    function whole(h) {
      var s = [0, 0], sum = 0, ends = [];
      for (var t = -4.5; t <= 4.5; t += h) {
        var m = map(t);
        if (!isFinite(m[0]) || !isFinite(m[1]) || !m[1] || m[0] === a || m[0] === b) continue;
        var v = f(m[0]);
        if (v) { var w = mul(v, [m[1] * h, 0]); if (isFinite(w[0]) && isFinite(w[1])) { s = add(s, w); sum += size(w); ends.push(size(w)); } }
      }
      var tail = Math.round(0.25 / h);                          // 兩頭應該已經小到不算什麼；沒有的話就是發散或一直震盪
      if (Math.max.apply(null, ends.slice(-tail)) > 1e-6 * sum || Math.max.apply(null, ends.slice(0, tail)) > 1e-6 * sum) stop("這個積分數值算不穩（震盪或發散），驗不了");
      return s;
    }
    var last = whole(1 / 8), next;
    for (var h = 1 / 16; h >= 1 / 128; h /= 2) {
      next = whole(h);
      if (size(sub(next, last)) <= 1e-9 * Math.max(size(next), 1e-12)) { big = Math.max(keep, size(next)); return mul(next, [turn, 0]); }
      last = next;
    }
    big = keep;
    return size(sub(next, last)) <= 1e-7 * size(next) || size(next) < 1e-9 ? mul(next, [turn, 0]) : stop("這個積分數值算不穩（震盪或發散），驗不了");
  }
  function series(e, env) {
    var a = plain(val(e[3], env)), b = plain(val(e[4], env)), s = [0, 0], small = 0;
    if (a !== Math.round(a) || (isFinite(b) && b !== Math.round(b))) stop("總和的範圍要是整數");
    if (isFinite(b) && b - a > 5000) stop("要加的項太多了");
    for (var n = a; n <= b; n++) {
      var v = val(e[1], using(env, e[2], [n, 0]));
      s = add(s, v);
      if (b === Infinity) {
        small = size(v) <= 1e-13 * Math.max(size(s), 1e-300) ? small + 1 : 0;
        if (small > 6) { loose = true; return s; }
        if (n - a > 3000) stop("這個級數收斂太慢，驗不了");
      }
    }
    return s;
  }
  function limit(e, env) {
    loose = true;
    var to = plain(val(e[3], env)), got = [], keep = big, xs = [];
    for (var k = 0; k < 11; k++) xs.push(to === Infinity ? 8 * Math.pow(2, k) : to === -Infinity ? -8 * Math.pow(2, k) : to + 0.1 * Math.pow(0.5, k) * Math.max(1, Math.abs(to)));      // 有限的點：從大的那一邊靠近
    xs.forEach(function (x) { var v = val(e[1], using(env, e[2], [x, 0])); if (isFinite(v[0]) && isFinite(v[1])) got.push(v); });
    if (got.length < 6) stop("極限算不出來");
    var n = got.length, top = Math.max(size(got[0]), size(got[n - 1]), 1e-300), step = [];
    big = Math.max(keep, top);
    for (k = 1; k < n; k++) step.push(size(sub(got[k], got[k - 1])));
    if (step[n - 2] <= 1e-13 * top && step[n - 3] <= 1e-13 * top) return got[n - 1];
    for (k = n - 4; k < n - 1; k++) if (step[k] >= 0.97 * step[k - 1] && step[k] > 1e-9 * top) stop("看起來沒有極限（或收斂太慢），驗不了");
    var out = wynn(got), err = size(sub(out, wynn(got.slice(0, n - 1)))) / top;      // 照收斂的樣子往前推；少看最後一個再推一次，差多少就當作有多不準
    if (!(err <= 1e-5)) stop("這個極限收斂太慢，驗不了");
    slack = Math.max(slack, err);
    return size(out) <= 3 * err * top ? [0, 0] : out;
  }
  function wynn(list) {
    var a = list.map(function () { return [0, 0]; }), b = list.slice(), best = b[b.length - 1];
    for (var k = 1; b.length > 1; k++) {
      var c = [];
      for (var i = 0; i + 1 < b.length; i++) { var gap = sub(b[i + 1], b[i]); if (size(gap) < 1e-15 * (size(b[i]) + 1e-300)) return k % 2 ? b[i + 1] : best; c.push(add(a[i + 1], div([1, 0], gap))); }
      a = b; b = c;
      if (k % 2 === 0 && isFinite(b[b.length - 1][0])) best = b[b.length - 1];
    }
    return best;
  }

  // ------------------------------------------------------------ 單位
  var BASE = ["m", "kg", "s", "A", "K", "mol", "cd"];
  var U = { m: [1, "m"], g: [1e-3, "kg"], s: [1, "s"], A: [1, "A"], K: [1, "K"], mol: [1, "mol"], cd: [1, "cd"], rad: [1, ""], sr: [1, ""], deg: [Math.PI / 180, ""], min: [60, "s"], hr: [3600, "s"],
    Hz: [1, "s-1"], N: [1, "m kg s-2"], J: [1, "m2 kg s-2"], W: [1, "m2 kg s-3"], Pa: [1, "m-1 kg s-2"], bar: [1e5, "m-1 kg s-2"], C: [1, "s A"], V: [1, "m2 kg s-3 A-1"], Ohm: [1, "m2 kg s-3 A-2"], ohm: [1, "m2 kg s-3 A-2"], S: [1, "m-2 kg-1 s3 A2"],
    F: [1, "m-2 kg-1 s4 A2"], H: [1, "m2 kg s-2 A-2"], Wb: [1, "m2 kg s-2 A-1"], T: [1, "kg s-2 A-1"], G: [1e-4, "kg s-2 A-1"], eV: [1.602176634e-19, "m2 kg s-2"], angstrom: [1e-10, "m"] };
  var PRE = { P: 1e15, T: 1e12, G: 1e9, M: 1e6, k: 1e3, h: 1e2, d: 0.1, c: 0.01, m: 1e-3, u: 1e-6, "\u03bc": 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18 };
  function dims(s) { var o = [0, 0, 0, 0, 0, 0, 0]; s.split(" ").forEach(function (x) { var m = /^([a-zA-Z]+)(-?\d+)?$/.exec(x); if (m) o[BASE.indexOf(m[1])] += m[2] ? +m[2] : 1; }); return o; }
  function unit(name) {      // → [換成 SI 要乘多少, 因次] 或 null
    var one = U[name], pre = PRE[name[0]];
    if (one) return [one[0], dims(one[1])];
    one = pre && U[name.slice(1)];
    return one && !/^(min|hr|deg|rad|sr|bar|angstrom)$/.test(name.slice(1)) ? [one[0] * pre, dims(one[1])] : null;
  }
  // 沒有另外給值時用的物理常數（CODATA 2018／SI 定義值）
  var CONST = { c: [299792458, "m s-1", "光速"], h: [6.62607015e-34, "m2 kg s-1", "普朗克常數"], hbar: [1.054571817e-34, "m2 kg s-1", "ħ"], e: [1.602176634e-19, "s A", "基本電荷"], me: [9.1093837015e-31, "kg", "電子質量"], m_e: [9.1093837015e-31, "kg", "電子質量"],
    mu0: [1.25663706212e-6, "m kg s-2 A-2", "真空磁導率"], mu_0: [1.25663706212e-6, "m kg s-2 A-2", "真空磁導率"], eps0: [8.8541878128e-12, "m-3 kg-1 s4 A2", "真空電容率"], epsilon0: [8.8541878128e-12, "m-3 kg-1 s4 A2", "真空電容率"], epsilon_0: [8.8541878128e-12, "m-3 kg-1 s4 A2", "真空電容率"],
    kB: [1.380649e-23, "m2 kg s-2 K-1", "波茲曼常數"], k_B: [1.380649e-23, "m2 kg s-2 K-1", "波茲曼常數"], Phi0: [2.067833848e-15, "m2 kg s-2 A-1", "磁通量子"], Phi_0: [2.067833848e-15, "m2 kg s-2 A-1", "磁通量子"], NA: [6.02214076e23, "mol-1", "亞佛加厥常數"], muB: [9.2740100783e-24, "m2 A", "波耳磁子"], mu_B: [9.2740100783e-24, "m2 A", "波耳磁子"] };
  var NONE = [0, 0, 0, 0, 0, 0, 0];
  function flat(d) { return d.every(function (x) { return Math.abs(x) < 1e-9; }); }
  function alike(a, b) { return a.every(function (x, i) { return Math.abs(x - b[i]) < 1e-9; }); }
  function show(d) { var s = BASE.map(function (b, i) { var x = Math.round(d[i] * 1000) / 1000; return x ? b + (x === 1 ? "" : "^" + x) : ""; }).filter(Boolean).join("·"); return s || "沒有單位"; }

  /** 一個式子的因次；「0」什麼單位都可以（null）。單位不能相加、放進函數的不是純數 → 說哪裡不對。 */
  function dim(e, env) {
    function both(a, b, what) { if (!a) return b; if (!b) return a; if (!alike(a, b)) throw { bad: what + "的單位不一樣：" + show(a) + " 和 " + show(b) }; return a; }
    function shift(a, b, n) { return a && b ? a.map(function (x, i) { return x + n * b[i]; }) : null; }
    function none(x, where) { var d = dim(x, env); if (d && !flat(d)) throw { bad: where + "要是沒有單位的數，現在是 " + show(d) }; }
    var a, b;
    switch (e[0]) {
      case "n": return e[1] === 0 ? null : NONE;
      case "v": if (e[1] === "pi" || e[1] === "i" || e[1] === "inf") return e[1] === "inf" ? null : NONE; if (!env[e[1]]) stop("沒有寫 " + e[1] + " 的單位"); return env[e[1]];
      case "~": return dim(e[1], env);
      case "+": case "-": return both(dim(e[1], env), dim(e[2], env), e[0] === "+" ? "相加" : "相減");
      case "*": return shift(dim(e[1], env), dim(e[2], env), 1);
      case "/": return shift(dim(e[1], env), dim(e[2], env), -1);
      case "^":
        a = dim(e[1], env); none(e[2], "次方");
        if (!a || flat(a)) return a;
        if (Object.keys(names(e[2])).length) throw { bad: "有單位的量，次方要是固定的數" };
        b = plain(val(e[2], Object.create(null)));
        return a.map(function (x) { return x * b; });
      case "f":
        if (e[1] === "sqrt") { a = dim(e[2][0], env); return a && a.map(function (x) { return x / 2; }); }
        if (/^(abs|re|im|conj)$/.test(e[1])) return dim(e[2][0], env);
        e[2].forEach(function (x) { none(x, e[1] + "( ) 裡面"); });
        return NONE;
      case "d": a = dim(e[1], env); b = dim(["v", e[2]], env); return shift(a, b, -e[3]);
      case "int": b = both(dim(e[3], env), dim(e[4], env), "積分範圍"); if (!b) { b = env[e[2]]; if (!b) stop("沒有寫 " + e[2] + " 的單位"); } return shift(dim(e[1], using(env, e[2], b)), b, 1);
      case "sum": return dim(e[1], using(env, e[2], NONE));
      case "lim": b = dim(e[3], env) || env[e[2]]; if (!b) stop("沒有寫 " + e[2] + " 的單位"); return dim(e[1], using(env, e[2], b));
    }
    return NONE;
  }
  function unitOf(text) {      // "kg*m/s^2" → 因次
    var t = String(text).trim();
    if (/^(1|無|無因次|沒有單位|dimensionless|none)$/i.test(t)) return NONE;
    var tree = parse(t), env = Object.create(null);
    Object.keys(names(tree)).forEach(function (n) { var u = unit(n); if (!u) stop("不認得單位「" + n + "」"); env[n] = u[1]; });
    return dim(tree, env) || NONE;
  }

  // ------------------------------------------------------------ 一行檢查
  function split(text, mark) {      // 照括號外面的記號切開
    var out = [], deep = 0, from = 0;
    for (var i = 0; i < text.length; i++) {
      if ("([{".indexOf(text[i]) >= 0) deep++; else if (")]}".indexOf(text[i]) >= 0) deep--;
      else if (!deep && mark.test(text[i])) { out.push(text.slice(from, i)); from = i + 1; }
    }
    out.push(text.slice(from));
    return out;
  }
  function given(text) { return split(text.replace(/[，、]/g, ","), /,/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function rnd(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
  function num(v) { function one(x) { var a = Math.abs(x); return a && (a < 1e-3 || a >= 1e5) ? x.toExponential(3) : String(+x.toPrecision(5)); } return size(v) && Math.abs(v[1]) > 1e-9 * size(v) ? one(v[0]) + (v[1] < 0 ? " − " : " + ") + one(Math.abs(v[1])) + "i" : one(v[0]); }

  /** 條件：x>0、0<x<a、n 是整數、x=0（在那裡比，邊界條件常這樣寫）。→ 看一組數字合不合。 */
  function rules(text) {
    var ints = Object.create(null), tests = [], sets = [];
    given(text || "").forEach(function (one) {
      var m = /^([^\s=<>∈]+)\s*(?:=\s*int(?:eger)?|∈\s*[ZN].*|是?\s*(?:正)?整數|integer|為(?:正)?整數)$/i.exec(one);
      if (m) { ints[parse(m[1])[1]] = 1; return; }
      m = /^([^=<>≥≤]+)=([^=<>≥≤]+)$/.exec(one);
      if (m) { var v = parse(m[1]); if (v[0] !== "v" || /^(pi|i|inf)$/.test(v[1])) stop("看不懂條件「" + one + "」"); sets.push([v[1], parse(m[2])]); return; }
      var parts = one.replace(/≥|>=/g, ">").replace(/≤|<=/g, "<").split(/([<>])/);
      if (parts.length < 3) stop("看不懂條件「" + one + "」");
      for (var i = 0; i + 2 < parts.length; i += 2) tests.push([parse(parts[i]), parts[i + 1], parse(parts[i + 2])]);
    });
    var free = Object.create(null);
    tests.forEach(function (t) { names(t[0], free); names(t[2], free); });
    sets.forEach(function (s) { names(s[1], free); });
    return { ints: ints, free: free, sets: sets, fits: function (env) { return tests.every(function (t) { var a = plain(val(t[0], env)), b = plain(val(t[2], env)); return t[1] === "<" ? a < b : a > b; }); }, neg: tests };
  }

  /** 兩邊代很多組數字。→ null 一樣，或說哪一組不一樣。 */
  function compare(a, b, cond) {
    var A = expand(a), B = expand(b), vars = Object.keys(Object.assign(Object.create(null), names(A), names(B), names(a), names(b), cond.free)), r = rnd(20261231), good = 0, tries = 0, why = "";
    var below = cond.neg.some(function (t) { return (t[1] === "<" && isN(t[2], 0)) || (t[1] === ">" && isN(t[0], 0)); });
    while (good < 12 && tries++ < 3000) {
      var env = Object.create(null);
      vars.forEach(function (v) { var x = cond.ints[v] ? 1 + Math.floor(r() * 6) : 0.25 + r() * 2.5; env[v] = [below && r() < 0.5 ? -x : x, 0]; });
      big = 0; loose = false; slack = 0;
      var x, y;
      cond.sets.forEach(function (s) { env[s[0]] = val(expand(s[1]), env); });
      if (!cond.fits(env)) continue;
      try { x = val(A, env); y = val(B, env); } catch (e) { if (!(e instanceof Stop)) throw e; why = e.say; if (tries > 40 && !good) stop(why); if (/算太久|不能|不知道/.test(why)) stop(why); continue; }
      if (![x[0], x[1], y[0], y[1]].every(isFinite)) continue;
      var off = size(sub(x, y)), ref = Math.max(size(x), size(y));
      if (off > (loose ? 1e-5 : 1e-8) * ref && off > (1e-12 + 3 * slack) * big && !(loose && ref < 1e-6 && off < 1e-6))
        return (vars.length ? vars.slice(0, 5).map(function (v) { return v + "=" + num(env[v]); }).join("、") + " 時，" : "") + "左邊是 " + num(x) + "，右邊是 " + num(y);
      good++;
      if (!vars.length) return null;
    }
    if (good < 6) stop(why || "找不到夠多組可以代的數字（條件太嚴，或式子在那裡沒有意義）");
    return null;
  }

  function names1(a, b) { return a[0] === "v" && !/^(pi|i|inf)$/.test(a[1]) && !names(b)[a[1]]; }      // 「E = V/d」
  function equation(body) {
    var parts = split(body.replace(/[；]/g, ";"), /;/), sides = split(parts[0].replace(/==/g, "="), /=/);
    if (sides.length < 2) stop("要寫成「左邊 = 右邊」");
    var trees = sides.map(parse), cond = rules(parts.slice(1).join(","));
    for (var i = 0; i + 1 < trees.length; i++) {
      if (JSON.stringify(trees[i]) === JSON.stringify(trees[i + 1])) stop("兩邊寫得一模一樣，這樣驗不出東西");
      if (names1(trees[i], trees[i + 1]) || names1(trees[i + 1], trees[i])) stop("有一邊只是一個符號：這是定義，不是檢查。把它換成式子才驗得出來");
      var bad = compare(trees[i], trees[i + 1], cond);
      if (bad) return { state: "bad", say: bad };
    }
    return { state: "ok", say: Object.keys(names(trees[0])).length + Object.keys(names(trees[1])).length ? "代了 12 組數字，兩邊都一樣" : "算出來兩邊一樣" };
  }

  function units(body) {
    var parts = split(body.replace(/[；]/g, ";"), /;/), m = /^([\s\S]*?)\s*(?:->|→|=>|：|:)\s*([\s\S]+)$/.exec(parts[0]);
    if (!m) stop("要寫成「式子 -> 單位 ; 每個符號的單位」");
    var env = Object.create(null), tree = parse(m[1]), used = [];
    given(parts.slice(1).join(",")).forEach(function (one) { var p = one.split(/=|:/); if (p.length !== 2) stop("看不懂「" + one + "」"); env[parse(p[0])[1]] = unitOf(p[1]); });
    Object.keys(names(tree)).forEach(function (n) { if (!env[n] && CONST[n]) { env[n] = dims(CONST[n][1]); used.push(n + " 當作" + CONST[n][2]); } });
    var want = unitOf(m[2]), got;
    try { got = dim(tree, env); } catch (e) { if (e && e.bad) return { state: "bad", say: e.bad }; throw e; }
    if (got && !alike(got, want)) return { state: "bad", say: "式子的單位是 " + show(got) + "，不是 " + show(want) };
    return { state: "ok", say: "單位是 " + m[2].trim() + (used.length ? "（" + used.join("、") + "）" : "") };
  }

  function numbers(body) {
    var parts = split(body.replace(/[；]/g, ";"), /;/), sides = split(parts[0].replace(/≈|≃|~=/g, "="), /=/);
    if (sides.length !== 2) stop("要寫成「式子 = 數字 ; 每個符號的值」");
    var env = Object.create(null), used = [];
    function fill(tree) { Object.keys(names(tree)).forEach(function (n) { if (env[n]) return; var u = unit(n); if (CONST[n]) { env[n] = [CONST[n][0], 0]; used.push(n + " 用" + CONST[n][2]); } else if (u) env[n] = [u[0], 0]; }); }
    function amount(text) { var tree = parse(text), e = Object.create(null); Object.keys(names(tree)).forEach(function (n) { var u = unit(n); if (u) e[n] = [u[0], 0]; else if (env[n]) e[n] = env[n]; else if (CONST[n]) e[n] = [CONST[n][0], 0]; else stop("不認得單位「" + n + "」"); }); return val(tree, e); }
    given(parts.slice(1).join(",")).forEach(function (one) { var p = one.split("="); if (p.length !== 2) stop("看不懂「" + one + "」"); env[parse(p[0])[1]] = amount(p[1]); });
    var a = expand(parse(sides[0])); fill(a);
    var x = val(a, env), y = amount(sides[1]), off = size(sub(x, y)) / Math.max(size(y), 1e-300);
    if (!isFinite(x[0]) || !isFinite(y[0])) stop("算出來不是一個有限的數");
    var more = used.length ? "（" + used.join("、") + "）" : "";
    return off <= 0.02 || (size(y) === 0 && size(x) < 1e-12) ? { state: "ok", say: "算出來是 " + num(x) + (off < 5e-5 ? "" : "，差 " + (off * 100).toFixed(off < 1e-3 ? 2 : 1) + "%") + more } : { state: "bad", say: "算出來是 " + num(x) + "，不是 " + num(y) + more };
  }

  var KIND = [[/^(單位|因次|量綱|units?|dim\w*)$/i, "單位", units], [/^(數值|代數值|數字|numbers?|value)$/i, "數值", numbers], [/^(極限|limits?)$/i, "極限", equation], [/^(代回|等式|檢查|驗算|邊界|特例|守恆|微分|積分|check|eq\w*)$/i, "", equation]];
  K.run = function (line) {
    var m = /^\s*(?:[-*•]\s*)?([^\s：:=()]{1,12})\s*[：:]\s*([\s\S]+)$/.exec(String(line)), hit = m && KIND.filter(function (k) { return k[0].test(m[1]); })[0], kind = hit ? hit[1] || m[1] : "等式", out;
    big = 0; evals = 0; work = 0; loose = false;
    try { out = (hit ? hit[2] : equation)(hit ? m[2] : String(line).replace(/^\s*[-*•]\s*/, "")); } catch (e) {
      if (!(e instanceof Stop)) { if (!(e instanceof RangeError)) throw e; e = { say: "式子太複雜，驗不了" }; }
      out = { state: "none", say: e.say };
    }
    out.kind = kind;
    return out;
  };

  /** 兩個答案一不一樣（寫法不同沒關係）。 */
  K.same = function (a, b) {
    big = 0; evals = 0; work = 0; loose = false;
    try {
      var x = parse(String(a).replace(/^[^=]*=(?!=)/, "")), y = parse(String(b).replace(/^[^=]*=(?!=)/, "")), bad = compare(x, y, rules(""));
      return bad ? { state: "bad", say: bad } : { state: "ok", say: "" };
    } catch (e) { if (e instanceof Stop) return { state: "none", say: e.say }; throw e; }
  };
  /** 一題的全部檢查 → 能不能說「解出來了」：至少一個對、沒有一個錯。 */
  K.judge = function (lines) {
    var rows = (lines || []).map(function (l) { var r = K.run(l); r.line = l; return r; }), n = { ok: 0, bad: 0, none: 0 };
    rows.forEach(function (r) { n[r.state]++; });
    return { rows: rows, n: n, state: n.bad ? "bad" : n.ok ? "ok" : "none" };
  };
  [F1, F2, SAME_AS, SUBS, D1, D2, U, PRE, CONST].forEach(function (o) { Object.setPrototypeOf(o, null); });      // 查表只查得到自己放的（變數可以叫 constructor）
  K._ = { parse: parse, expand: expand, val: val, unitOf: unitOf };
  root.LemmaCheck = K;
  if (typeof module !== "undefined" && module.exports) module.exports = K;
})(typeof self !== "undefined" ? self : this);
