/* Lemma — 不碰畫面、不碰儲存的邏輯（node 測得到：tests/core.test.js）。
 *   資料：clean／newer／merge（欄位的規則只寫在 spec.js，電腦版 lemma/store.py 讀同一份）
 *   複習：FSRS（什麼時候再看一次）
 *   解題：題目包（複製給 AI 的字）、讀回答（answer）、看一題做到哪了（stage）
 */
(function (root) {
  "use strict";
  var SPEC = root.LEMMA_SPEC || (typeof require !== "undefined" && (require("./spec.js"), self.LEMMA_SPEC)), C = { SPEC: SPEC };
  var ID = /^[a-z0-9]{8,40}$/, DAY = 86400000;

  // ------------------------------------------------------------ 資料
  C.id = function () { var b = new Uint8Array(10); root.crypto.getRandomValues(b); return Date.now().toString(36) + [].map.call(b, function (x) { return (x % 36).toString(36); }).join(""); };
  C.isId = function (v) { return typeof v === "string" && ID.test(v); };
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function cut(v, n) {      // 照「字」切，不把一個字切成兩半（和 Python 的 [:n] 一樣）
    if (typeof v !== "string") return "";
    v = v.replace(/\u0000/g, "");
    return v.length <= n ? v : Array.from(v).slice(0, n).join("");
  }
  C.isDay = function (v) { if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; var p = v.split("-").map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2])); if (p[0] < 100) d.setUTCFullYear(p[0]); return p[0] > 0 && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2]; };
  function field(rule, v) {
    var got;
    switch (rule[0]) {
      case "s": return cut(v, rule[1]) || null;
      case "i": return isNum(v) && v === Math.round(v) && v >= rule[1] && v <= rule[2] ? v : null;
      case "f": got = Math.pow(10, rule[3] || 4); return isNum(v) && v >= rule[1] && v <= rule[2] ? Math.floor(v * got + 0.5) / got : null;
      case "n": return isNum(v) && Math.abs(v) < 1e300 ? v : null;
      case "lf": return Array.isArray(v) && v.length && v.length <= rule[1] && v.every(function (x) { return isNum(x) && x >= rule[2] && x <= rule[3]; }) ? v.map(function (x) { return Math.floor(x * 100000 + 0.5) / 100000; }) : null;
      case "b": return v === true || v === 1 ? 1 : null;
      case "d": return C.isDay(v) ? v : null;
      case "id": return C.isId(v) ? v : null;
      case "e": return typeof v === "string" && rule[1].indexOf(v) >= 0 ? v : null;
      case "r": if (!Array.isArray(v) || v.length !== 4) return null; got = v.map(function (x) { return field(["f", 0, 1], x); }); return got.indexOf(null) < 0 && got[2] > 0 && got[3] > 0 ? got : null;
      case "ls": got = (Array.isArray(v) ? v : []).map(function (x) { return cut(x, rule[2]); }).filter(function (x) { return x.trim(); }).slice(0, rule[1]); return got.length ? got : null;
      case "lo":
        got = [];
        (Array.isArray(v) ? v : []).forEach(function (one) {
          if (!one || typeof one !== "object" || Array.isArray(one)) return;
          var row = {}, any = false;
          Object.keys(rule[2]).forEach(function (k) { var x = field(rule[2][k], one[k]); if (x !== null) { row[k] = x; any = true; } });
          if (any) got.push(row);
        });
        return got.length ? got.slice(0, rule[1]) : null;
    }
    return null;
  }
  C.clean = function (raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    var spec = typeof raw.t === "string" && Object.prototype.hasOwnProperty.call(SPEC.types, raw.t) ? SPEC.types[raw.t] : null;
    if (!C.isId(raw.id) || !spec || !isNum(raw.u) || raw.u <= 0 || raw.u >= 1e15) return null;
    var out = { id: raw.id, t: raw.t, u: Math.trunc(raw.u), c: isNum(raw.c) && raw.c > 0 && raw.c < 1e15 ? Math.trunc(raw.c) : Math.trunc(raw.u), by: cut(raw.by, 40) };
    if (raw.x) { out.x = 1; return out; }
    Object.keys(spec.has).forEach(function (k) { var v = field(spec.has[k], raw[k]); if (v !== null) out[k] = v; });
    return spec.need.every(function (k) { return out[k] !== undefined; }) ? out : null;
  };
  C.ver = function (it) { return it.u + "|" + it.by; };
  C.newer = function (a, b) { return !b || (a.u !== b.u ? a.u > b.u : a.by > b.by); };
  /** 併進 map；回傳真的換上去的。時鐘快了一天以上的拉回現在。 */
  C.merge = function (map, items, now) {
    var done = [];
    (items || []).forEach(function (raw) {
      var it = C.clean(raw);
      if (!it) return;
      if (it.u > now + DAY) it.u = now;
      if (C.newer(it, map[it.id])) { map[it.id] = it; done.push(it); }
    });
    return done;
  };

  // ------------------------------------------------------------ 日期
  C.day = function (d) { d = d || new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); };
  C.plus = function (day, n) { var p = day.split("-").map(Number); return C.day(new Date(p[0], p[1] - 1, p[2] + n, 12)); };
  C.gap = function (a, b) { function t(x) { var p = x.split("-").map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); } return Math.round((t(b) - t(a)) / DAY); };
  C.away = function (day, today) { var n = C.gap(today, day); return n <= 0 ? "今天" : n === 1 ? "明天" : n < 30 ? n + " 天後" : n < 365 ? Math.round(n / 30) + " 個月後" : (n / 365).toFixed(1).replace(/\.0$/, "") + " 年後"; };

  // ------------------------------------------------------------ 科目
  C.SUBJECTS = SPEC.subjects;
  var GUESS = [["sc", /supercond|超導|josephson|andreev/i], ["em", /electr(o|ic)|magnet|電磁|electrodynamics/i], ["qm", /quantum|量子/i], ["sm", /statist|thermo|統計|熱力/i], ["ss", /solid|condensed|crystal|band|固態|凝態|graphene|semiconductor/i], ["op", /optic|photon|laser|光學/i], ["cm", /mechanic|dynamics|力學/i], ["ma", /math|calculus|algebra|analysis|equation|數學|微積分|線性代數/i]];
  C.guess = function (title) { var hit = GUESS.filter(function (g) { return g[1].test(title || ""); })[0]; return hit ? hit[0] : "ot"; };
  /** 內建的＋自己加的 → [{id, name, art}] */
  C.subjects = function (items) {
    return C.SUBJECTS.map(function (s) { return { id: s[0], name: s[1], art: s[0] }; })
      .concat((items || []).filter(function (it) { return it.t === "subj"; }).sort(function (a, b) { return a.c - b.c; }).map(function (it) { return { id: it.id, name: it.name, art: it.art || "ot", own: 1 }; }));
  };

  // ------------------------------------------------------------ 複習（FSRS-5，開源的排程；參數是它公開的預設值。測試拿 ts-fsrs 的結果比）
  var W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
  function hold(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function firstD(g) { return hold(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10); }
  C.recall = function (days, s) { return Math.pow(1 + 19 / 81 * Math.max(0, days) / s, -0.5); };      // 隔這麼多天還記得的機率
  /** 評分：1 忘了、2 有點難、3 記得、4 很簡單。rev：上次的（沒有＝第一次）→ {s, d, due, last, reps, miss} */
  C.grade = function (rev, g, today) {
    var s, d, miss = (rev && rev.miss) || 0, reps = (rev && rev.reps) || 0;
    if (!rev || !rev.s || !rev.d || !rev.last) { s = W[g - 1]; d = firstD(g); } else {
      var days = Math.max(0, C.gap(rev.last, today)), r = C.recall(days, rev.s);
      s = rev.s; d = rev.d;
      if (!days) s = s * Math.exp(W[17] * (g - 3 + W[18]));
      else if (g === 1) s = Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
      else s = s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1));
      d = hold(W[7] * firstD(4) + (1 - W[7]) * (d - W[6] * (g - 3) * (10 - d) / 9), 1, 10);
      if (g === 1) miss++;
    }
    s = hold(s, 0.01, 36500);
    var wait = g === 1 ? 0 : Math.max(g === 2 ? 1 : g === 3 ? 1 : 2, Math.round(s));      // 忘了的今天再看一次
    return { s: s, d: d, due: C.plus(today, Math.min(wait, 3650)), last: today, reps: reps + 1, miss: miss };
  };
  C.revId = function (cardId) { return "r" + cardId; };
  C.posId = function (bookId) { return "p" + bookId; };
  /** 一張卡的圖（題目跨頁時不只一張）。 */
  C.pics = function (c) { return [c.pic].concat((c.more || []).map(function (m) { return m.pic; })).filter(Boolean); };

  // 考試：考前 30 天內，到考試那天會記得不到 95% 的，提早再看一次；平均分到剩下的每一天，先看最弱的。照原本的時間考前就會看到的不用另外排。
  function inside(exam, c) { return !exam.subjs || exam.subjs.indexOf(c.subj || "ot") >= 0; }
  function cram(map, exam, today) {
    var left = C.gap(today, exam.date), done = 0, weak = [];
    if (left < 1 || left > 30) return [];
    Object.keys(map).forEach(function (id) {
      var c = map[id], r;
      if (c.t !== "card" || c.x || !c.rv || !inside(exam, c)) return;
      r = map[C.revId(id)];
      if (!r || r.x || !r.s || !r.last) return;
      if (r.last === today) done++;
      var then = C.recall(C.gap(r.last, exam.date), r.s);
      if (r.due >= exam.date && then < 0.95) weak.push({ card: c, rev: r, at: then });
    });
    weak.sort(function (a, b) { return a.at - b.at || a.card.c - b.card.c || (a.card.id < b.card.id ? -1 : 1); });
    return weak.slice(0, Math.max(0, Math.ceil((weak.length + done) / left) - done));
  }
  /** 還沒考的（最近的在前）→ [{exam, left 剩幾天, todo 還沒解完幾題, each 每天幾題, extra 今天為它多排幾題}] */
  C.exams = function (map, today) {
    return Object.keys(map).map(function (id) { return map[id]; }).filter(function (e) { return e.t === "exam" && !e.x && e.date >= today; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.c - b.c; }).map(function (e) {
      var left = C.gap(today, e.date), todo = Object.keys(map).filter(function (id) { var c = map[id]; return c.t === "card" && !c.x && c.kind === "q" && !c.solved && !c.of && inside(e, c); }).length;
      return { exam: e, left: left, todo: todo, each: Math.ceil(todo / Math.max(1, left)), extra: cram(map, e, today).length };
    });
  };
  /** 今天該看的卡（先看快忘光的；還沒看過的排後面；考試多排的在最後）。 */
  C.queue = function (map, today) {
    var out = [];
    Object.keys(map).forEach(function (id) {
      var c = map[id], r;
      if (c.t !== "card" || c.x || !c.rv) return;
      r = map[C.revId(id)];
      if (r && !r.x && r.due > today) return;
      out.push({ card: c, rev: r && !r.x ? r : null, at: r && r.s && r.last ? C.recall(C.gap(r.last, today), r.s) : 2 });
    });
    out.sort(function (a, b) { return a.at - b.at || a.card.c - b.card.c; });
    var have = {};
    out.forEach(function (x) { have[x.card.id] = 1; });
    C.exams(map, today).forEach(function (e) { cram(map, e.exam, today).forEach(function (x) { if (!have[x.card.id]) { have[x.card.id] = 1; x.exam = e.exam.name; out.push(x); } }); });
    return out;
  };

  // ------------------------------------------------------------ 一題做到哪了
  /** "wait" 還沒有解答、"look" 有解答、假設還沒看過、"work" 可以一步步看、"done" 解出來了 */
  C.stage = function (c) { return c.solved ? "done" : !(c.steps && c.steps.length) ? "wait" : (c.assume && c.assume.length) && !c.ok ? "look" : "work"; };
  C.STAGE = { wait: "待解", look: "先看假設", work: "解題中", done: "解完了" };

  // ------------------------------------------------------------ 題目包：複製給 AI 的字
  var FORM = ["【已知】", "- 題目給的條件，一行一個（符號和單位）",
    "【假設】", "- 你另外用到的假設、近似、座標選法；題目沒講清楚、你自己決定的也寫在這裡",
    "【步驟】", "1. 這一步做什麼、用了哪條定律（一步只做一件事）", "$$LaTeX$$", "出處：定律或教科書章節的名稱（不確定就不要寫這一行）", "2. …",
    "【答案】", "$$LaTeX$$", "算式：B0*exp(-x/L)",
    "【驗算】", "代回：d(B0*exp(-x/L),x,2) = B0*exp(-x/L)/L^2 ; x>0", "極限：lim(B0*exp(-x/L),x,inf) = 0", "單位：B0*exp(-x/L) -> T ; B0=T, x=m, L=m"];
  /** 在別的地方（手機上的 Claude、別的 AI）已經解好了：請它整理成這個樣子，貼進「貼上解好的題目」。 */
  C.TIDY = ["請把這個對話裡剛剛解好的題目整理成下面的格式，讓我存起來。標題照抄；步驟要完整，不要因為前面講過就省略；其他的話不要寫。一次整理一題。", "",
    "【名字】", "短短的名字", "【科目】", SPEC.subjects.map(function (s) { return s[1]; }).join("、") + "（選一個）", "【題目】", "題目全文，公式用 $…$"].concat(FORM, ["【追問】", "問：我中途問過的", "答：你怎麼解釋的", "", SPEC.howto.join("\n")]).join("\n");
  C.ask = function (c, more) {
    more = more || {};
    var derive = !!c.to, head = derive ? "請補出從式子甲推到式子乙中間省略的步驟。" : "請解下面的題目。";
    var body = [head + "這是大學部高年級到研究所的物理或數學。照這個格式回答：標題照抄，每一段都要有，其他的話不要寫。", ""].concat(FORM, ["", SPEC.howto.join("\n"), ""]);
    if (more.pic) body.push(derive ? "（兩條式子也在我貼的圖裡，以圖為準。）" : "（題目也在我貼的圖裡，圖和字不一樣時以圖為準。）");
    if (more.book) body.push("出自：" + more.book + (c.page ? "，第 " + c.page + " 頁" : ""));
    function put(name, one) { body.push(name + (one.text ? one.text : "（看圖）")); if (one.tex) body.push("$$" + one.tex + "$$"); }
    if (derive) { put("甲：", more.from || {}); put("乙：", more.to || {}); if (c.text) body.push("說明：" + c.text); } else put("題目：", c);
    if (more.fixed && c.assume && c.assume.length) body = body.concat("", "這些假設我看過、改過了，請照這些重新解：", c.assume.map(function (x) { return "- " + x; }));
    if (more.bad && more.bad.length) body = body.concat("", "你上次的解答在這些檢查沒有過，請找出哪一步錯了、重新解：", more.bad.map(function (x) { return "- " + x; }));
    return body.join("\n");
  };

  // ------------------------------------------------------------ 讀回答
  var HEAD = [["name", /^(名字|標題|title)$/i], ["subj", /^(科目|subject)$/i], ["ask", /^(題目|問題|question|problem)$/i], ["asks", /^(追問|我問過的|follow-?ups?)$/i], ["known", /^(已知|已知條件|given)$/i], ["assume", /^(假設|假設和近似|assumptions?)$/i], ["steps", /^(步驟|解題步驟|解答|推導|解法|steps?|solution)$/i], ["ans", /^(答案|最後答案|結果|answer)$/i], ["checks", /^(驗算|檢查|驗證|checks?)$/i]];
  function heading(line) {
    var t = line.replace(/^[\s#>*_]+|[\s*_：:]+$/g, "").replace(/^【\s*|\s*】.*$/g, "").replace(/^\d+[.、]\s*(?=(已知|假設|步驟|答案|驗算)$)/, "").trim(), hit = HEAD.filter(function (h) { return h[1].test(t); })[0];
    return hit ? hit[0] : "";
  }
  function bare(line) { return line.replace(/^\s*(?:[-*•‧]|\d+[.、)])\s+/, "").trim(); }
  function nothing(line) { return /^(無|沒有|none|n\/a|-+)[。.]?$/i.test(line); }
  /** AI 的回答（或自己打的）→ {known, assume, steps, anstex, ans, checks, problems}，有寫的話還有 {name, subj, ask, asks}。沒有標題的一段話整段當成步驟；有標題的話，第一個標題前面的客套話不要。 */
  C.answer = function (text) {
    var out = { known: [], assume: [], steps: [], anstex: "", ans: "", checks: [], problems: [], name: "", subj: "", ask: "", asks: [] }, part = "", math = null, fence = false;
    var lines = String(text || "").replace(/\r\n?/g, "\n").replace(/\\\[/g, "$$$$").replace(/\\\]/g, "$$$$").replace(/([^\n$])\$\$/g, "$1\n$$$$").replace(/\$\$(?=[^\n])/g, "$$$$\n").split("\n");
    function step() { if (!out.steps.length) out.steps.push({ say: "" }); return out.steps[out.steps.length - 1]; }
    function talk(t) {
      var m = /^(問|答|q|a)\s*[：:]\s*(.*)$/i.exec(t), last = out.asks[out.asks.length - 1];
      if (m && /^(問|q)$/i.test(m[1])) out.asks.push({ q: m[2] });
      else if (last) { t = m ? m[2] : t; if (m || last.a !== undefined) last.a = last.a ? last.a + "\n" + t : t; else last.q += "\n" + t; }
    }
    function formula(tex) {
      tex = tex.trim();
      if (!tex) return;
      if (part === "ans") { out.anstex = out.anstex ? out.anstex + " \\\\ " + tex : tex; return; }
      if (part === "known" || part === "assume") { out[part].push("$" + tex + "$"); return; }
      if (part === "checks" || part === "name" || part === "subj") return;
      if (part === "ask") { out.ask += (out.ask ? "\n" : "") + "$$" + tex + "$$"; return; }
      if (part === "asks") { talk("$$" + tex + "$$"); return; }
      var s = step();
      if (s.tex) { out.steps.push({ say: "" }); s = step(); }
      s.tex = tex;
    }
    lines.forEach(function (raw) {
      var line = raw.replace(/\s+$/, "");
      if (/^\s*```/.test(line)) { fence = !fence; return; }
      if (line.trim() === "$$") { if (math === null) math = []; else { formula(math.join("\n")); math = null; } return; }
      if (math !== null) { math.push(line); return; }
      if (!line.trim()) return;
      var h = heading(line);
      if (h) { if (!part) out.steps = []; part = h; return; }
      if (part === "ask") { out.ask += (out.ask ? "\n" : "") + line.trim(); return; }
      var t = bare(line);
      if (part === "name") { out.name = out.name || t; return; }
      if (part === "subj") { var hit = SPEC.subjects.filter(function (s) { return t.indexOf(s[1]) >= 0 || t.toLowerCase() === s[0]; }); if (hit.length === 1) out.subj = hit[0][0]; return; }
      if (part === "asks") { if (!nothing(t)) talk(t); return; }
      if (part === "known" || part === "assume") { if (!nothing(t)) out[part].push(t); return; }
      if (part === "checks") { if (!nothing(t)) out.checks.push(t.replace(/^`|`$/g, "")); return; }
      if (part === "ans") {
        var m = /^(?:算式|式子|formula)\s*[：:]\s*(.+)$/i.exec(t);
        if (m) out.ans = m[1].replace(/^`|`$/g, ""); else if (!out.anstex) out.anstex = /^\$[^$]+\$$/.test(t) ? t.slice(1, -1) : "\\text{" + t.replace(/[{}\\$]/g, "") + "}";
        return;
      }
      var src = /^(?:出處|來源|source)\s*[：:]\s*(.+)$/i.exec(t);
      if (src && out.steps.length) { step().src = src[1]; return; }
      if (/^\s*(?:步驟\s*)?\d+[.、)：:]\s*/.test(line) || !out.steps.length) { out.steps.push({ say: line.replace(/^\s*(?:步驟\s*)?\d+[.、)：:]\s*/, "").trim() }); return; }
      var s = step();
      if (s.tex) { out.steps.push({ say: t }); } else s.say = s.say ? s.say + "\n" + t : t;
    });
    if (math !== null) formula(math.join("\n"));
    out.steps = out.steps.filter(function (s) { return s.say || s.tex; }).map(function (s) { s.say = (s.say || "").replace(/\*\*(.+?)\*\*/g, "$1"); if (!s.say) delete s.say; return s; });
    if (!out.steps.length) out.problems.push("沒有找到「步驟」");
    if (!out.ans) out.problems.push("沒有「算式」那一行：不能拿你自己的答案來比");
    if (!out.checks.length) out.problems.push("沒有「驗算」：這一題會標成還沒驗過");
    return out;
  };

  /** 一段字裡的公式：[{t: "字"} 或 {m: "LaTeX", d: 要不要自己一行}] */
  C.pieces = function (text) {
    var out = [], re = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^\s$](?:[^$\n]*[^\s$])?)\$/g, at = 0, m;
    text = String(text || "");
    while ((m = re.exec(text))) {
      if (m.index > at) out.push({ t: text.slice(at, m.index) });
      out.push({ m: m[1] || m[2] || m[3] || m[4], d: !!(m[1] || m[2]) });
      at = re.lastIndex;
    }
    if (at < text.length) out.push({ t: text.slice(at) });
    return out;
  };

  C.find = function (c, words) {      // 每個字都要有
    var all = [c.title, c.text, c.tex, c.anstex, c.ans, c.src].concat(c.known || [], c.assume || [], (c.steps || []).map(function (s) { return [s.say, s.tex, s.src].join(" "); }), (c.asks || []).map(function (x) { return [x.q, x.a].join(" "); })).join("\n").toLowerCase();
    return words.toLowerCase().split(/\s+/).filter(Boolean).every(function (w) { return all.indexOf(w) >= 0; });
  };
  /** 統整的字：用「、」或逗號分開的是「或」（同一件事的不同說法），空白分開的是「而且」→ [[字]] */
  C.terms = function (words) { return String(words || "").toLowerCase().split(/[、,，;；|\n]+/).map(function (g) { return g.trim().split(/\s+/).filter(Boolean); }).filter(function (g) { return g.length; }).slice(0, 12); };
  C.about = function (c, terms) { return terms.some(function (g) { return C.find(c, g.join(" ")); }); };
  C.name = function (c) { return c.title || (c.text || "").replace(/\s+/g, " ").slice(0, 60) || { note: "筆記", q: "題目", eq: "公式", fig: "圖" }[c.kind]; };
  C.size = function (n) { return n >= 1048576 ? (n / 1048576).toFixed(n >= 104857600 ? 0 : 1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; };

  root.LemmaCore = C;
  if (typeof module !== "undefined" && module.exports) module.exports = C;
})(typeof self !== "undefined" ? self : globalThis);
