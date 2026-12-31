/* 不碰畫面的邏輯（docs/core.js）：資料整理、複習排程、讀回答、題目包、QR。 */
"use strict";
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
globalThis.self = globalThis;
const C = require("../docs/core.js"), QR = require("../docs/qr.js"), fix = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", n), "utf8"));

test("整理資料：和電腦版（lemma/store.py）同一組例子、同一個結果", () => {
  const p = fix("parity.json");
  p.clean.forEach((x, i) => assert.deepEqual(C.clean(x.raw), x.want, "第 " + i + " 個"));
  const map = {};
  p.merge.steps.forEach((s) => C.merge(map, s, p.merge.now));
  assert.deepEqual(Object.values(map).sort((a, b) => (a.id < b.id ? -1 : 1)), p.merge.want);
});

test("複習排程和 ts-fsrs（FSRS-5 的公開實作）算出來的一樣", () => {
  fix("fsrs.json").forEach((run) => {
    let rev = null;
    run.forEach((s) => { rev = C.grade(rev, s.g, s.day); assert.ok(Math.abs(rev.s - s.s) / s.s < 1e-6 && Math.abs(rev.d - s.d) < 1e-6, JSON.stringify([s, rev])); });
  });
});

test("複習：忘了的今天再看、越熟隔越久、排隊先看快忘光的", () => {
  const day = "2036-03-01", forgot = C.grade(null, 1, day), good = C.grade(null, 3, day);
  assert.equal(forgot.due, day);
  assert.ok(C.grade(null, 2, day).due > day && good.due < C.grade(null, 4, day).due);
  const again = C.grade(good, 3, good.due);
  assert.ok(C.gap(good.due, again.due) > C.gap(day, good.due));
  const card = (n, rv) => ({ id: "card00000" + n, t: "card", kind: "eq", c: n, rv }), rev = (n, s, last, due) => ({ id: "rcard00000" + n, t: "rev", card: "card00000" + n, s, d: 5, last, due });
  const map = {}; [card(1, 1), card(2, 1), card(3, 1), card(4), card(5, 1), rev(1, 2, "2036-02-20", "2036-02-22"), rev(2, 30, "2036-02-01", "2036-03-01"), rev(5, 30, "2036-02-28", "2036-04-01")].forEach((x) => { map[x.id] = x; });
  assert.deepEqual(C.queue(map, day).map((x) => x.card.c), [1, 2, 3]);
});

const ANSWER = "好的，以下是解答：\n\n【已知】\n- 表面磁場 $B_0$\n**【假設】**\n- 只跟 x 有關\n- 弱磁場\n## 步驟\n1. 從 London 方程式開始\n$$\\frac{d^2B}{dx^2}=\\frac{B}{\\lambda^2}$$\n出處：London 方程式\n2. 解出來，\n   往深處**不能發散**\n\\[\nB=B_0 e^{-x/\\lambda}\n\\]\n3) 完成\n【答案】\n$$B=B_0e^{-x/\\lambda}$$\n算式：`B0*exp(-x/L)`\n【驗算】\n- 代回：d(B0*exp(-x/L),x,2) = B0*exp(-x/L)/L^2\n- 單位：B0*exp(-x/L) -> T ; B0=T, x=m, L=m\n";
test("讀回答：格式有點不一樣也讀得出來", () => {
  const a = C.answer(ANSWER);
  assert.deepEqual(a.known, ["表面磁場 $B_0$"]);
  assert.deepEqual(a.assume, ["只跟 x 有關", "弱磁場"]);
  assert.deepEqual(a.steps, [{ say: "從 London 方程式開始", tex: "\\frac{d^2B}{dx^2}=\\frac{B}{\\lambda^2}", src: "London 方程式" }, { say: "解出來，\n往深處不能發散", tex: "B=B_0 e^{-x/\\lambda}" }, { say: "完成" }]);
  assert.equal(a.ans, "B0*exp(-x/L)");
  assert.equal(a.checks.length, 2);
  assert.deepEqual(a.problems, []);
  assert.equal(C.answer("【假設】\n無\n【步驟】\n1. 好\n【驗算】\n沒有").assume.length, 0);
  assert.deepEqual([C.answer("隨便一段話").steps, C.answer("隨便一段話").problems.length], [[{ say: "隨便一段話" }], 2]);
  assert.deepEqual(C.answer("").steps, []);
});

test("題目包：一定要它列假設、給可以算的檢查；改過的假設和沒過的檢查會帶上", () => {
  const c = { kind: "q", text: "求 $B(x)$", page: 12, assume: ["甲", "乙"] }, t = C.ask(c, { pic: true, book: "講義", fixed: true, bad: ["代回：1=2（左邊是 1）"] });
  ["【假設】", "【驗算】", "算式：", "題目：求 $B(x)$", "出自：講義，第 12 頁", "- 甲", "- 乙", "代回：1=2", "以圖為準"].forEach((w) => assert.ok(t.includes(w), w));
  const d = C.ask({ to: "x", from: "y" }, { from: { tex: "a" }, to: { tex: "b" } });
  assert.ok(d.includes("甲：") && d.includes("$$b$$") && !d.includes("題目："));
  const own = C.answer(t.slice(t.indexOf("【已知】"), t.indexOf("「算式」"))), K = require("../docs/check.js");      // 它示範的檢查自己要過
  assert.equal(K.judge(own.checks).n.ok, own.checks.length);
});

test("貼上在別的地方解好的題目：題目、科目、追問都分得開；沒照格式的也收得進來", () => {
  const a = C.answer("好的！\n【名字】\n半無限超導體\n【科目】\n超導\n【題目】\n超導體佔滿 $x>0$，\n$$B(0)=B_0$$\n求 $B(x)$。\n" + ANSWER.slice(ANSWER.indexOf("【已知】")) + "\n【追問】\n問：為什麼 $C_2=0$？\n答：不然會發散。\n$$e^{x/\\lambda}\\to\\infty$$\n問：$\\lambda$ 是什麼？\n答：穿透深度");
  assert.deepEqual([a.name, a.subj, a.ask], ["半無限超導體", "sc", "超導體佔滿 $x>0$，\n$$B(0)=B_0$$\n求 $B(x)$。"]);
  assert.deepEqual(a.asks, [{ q: "為什麼 $C_2=0$？", a: "不然會發散。\n$$e^{x/\\lambda}\\to\\infty$$" }, { q: "$\\lambda$ 是什麼？", a: "穿透深度" }]);
  assert.deepEqual([a.steps.length, a.checks.length, a.ans], [3, 2, "B0*exp(-x/L)"]);
  const own = C.answer(C.TIDY.slice(C.TIDY.indexOf("【名字】")));            // 給 AI 看的範例自己也讀得回來；科目沒有選（全部都在）就不亂猜
  assert.deepEqual([own.name, own.subj, own.steps.length, own.asks.length], ["短短的名字", "", 2, 1]);
  assert.ok(C.find({ asks: [{ q: "渦旋", a: "x" }], steps: [{ tex: "y" }] }, "渦旋") && !C.find({ steps: [{ tex: "y" }] }, "undefined"));
});

test("考試：考前 30 天把到時候記不牢的提早再看，平均分到每一天", () => {
  const p = fix("parity.json");
  p.queue.forEach((q) => { const map = {}; C.merge(map, q.items, 4e12); assert.deepEqual(C.queue(map, q.today).map((x) => x.card.id), q.want, q.today); });
  const map = {}, put = (o) => C.merge(map, [Object.assign({ u: 1, c: 1, by: "x" }, o)], 4e12);
  put({ id: "exam00000001", t: "exam", name: "資格考", date: "2036-03-11", subjs: ["sc"] });
  for (let n = 0; n < 12; n++) { const id = "card0000" + (100 + n); put({ id, t: "card", c: n + 1, kind: "q", subj: "sc", rv: 1, solved: "2036-02-01", title: "x" }); put({ id: "r" + id, t: "rev", card: id, s: 22 + n, d: 5, last: "2036-02-20", due: C.plus("2036-02-20", 22 + n), reps: 2 }); }
  put({ id: "card00000200", t: "card", kind: "q", subj: "em", title: "別科", rv: 1, solved: "2036-02-01" }); put({ id: "rcard00000200", t: "rev", card: "card00000200", s: 50, d: 5, last: "2036-02-20", due: "2036-04-10" });
  put({ id: "card00000300", t: "card", kind: "q", subj: "sc", title: "還沒解" });
  assert.deepEqual(C.exams(map, "2036-03-01").map((e) => [e.left, e.todo, e.each, e.extra]), [[10, 1, 1, 2]]);
  // 每天照著看：每一天差不多，考前全部看過一次，而且同一天不會越看越多
  const load = []; let day = "2036-03-01";
  for (let d = 0; d < 10; d++) { let n = 0; for (let q; (q = C.queue(map, day)).length;) { const x = q[0]; assert.equal(x.exam, "資格考"); C.merge(map, [Object.assign({ id: "r" + x.card.id, t: "rev", card: x.card.id, u: 100 + d * 50 + ++n, by: "x" }, C.grade(x.rev, 3, day))], 4e12); assert.ok(n < 6); } load.push(n); day = C.plus(day, 1); }
  assert.equal(load.reduce((a, b) => a + b), 12); assert.ok(Math.max(...load) <= 2, load.join());
  assert.deepEqual(C.exams(map, "2036-03-12"), []);
});

test("統整：一種說法找得到其他說法，一張卡有一種就算", () => {
  require("../docs/terms.js"); globalThis.LemmaCore = C;
  assert.deepEqual(C.terms("穿透深度、penetration depth，λ L\n"), [["穿透深度"], ["penetration", "depth"], ["λ", "l"]]);
  assert.ok(C.about({ text: "London penetration  DEPTH" }, C.terms("穿透深度、penetration depth"))); assert.ok(!C.about({ text: "depth" }, C.terms("穿透深度、penetration depth")));
  const flat = self.LEMMA_TERMS.flat(); assert.equal(new Set(flat).size, flat.length); assert.ok(flat.every((w) => w === w.toLowerCase()));
  assert.deepEqual(C.pics({ pic: "a", more: [{ pic: "b" }, {}] }), ["a", "b"]);
});

test("公式和字切開；金額的 $ 不會被當成公式", () => {
  assert.deepEqual(C.pieces("在 $x^2$ 和 \\(y\\)。"), [{ t: "在 " }, { m: "x^2", d: false }, { t: " 和 " }, { m: "y", d: false }, { t: "。" }]);
  assert.deepEqual(C.pieces("$5 和 $6"), [{ t: "$5 和 $6" }]);
  assert.deepEqual(C.pieces("$$a\nb$$"), [{ m: "a\nb", d: true }]);
});

test("一題的階段、日期、科目", () => {
  assert.equal(C.stage({}), "wait");
  assert.equal(C.stage({ steps: [1], assume: ["x"] }), "look");
  assert.equal(C.stage({ steps: [1], assume: ["x"], ok: 1 }), "work");
  assert.equal(C.stage({ steps: [1], solved: "2036-01-01" }), "done");
  assert.equal(C.plus("2036-02-28", 2), "2036-03-01");
  assert.equal(C.away("2036-03-02", "2036-03-01"), "明天");
  assert.equal(C.guess("Introduction to Electrodynamics"), "em");
  assert.equal(C.guess("Introduction to Superconductivity"), "sc");
  assert.equal(C.guess("Solid State Physics"), "ss");
  assert.equal(C.guess("無名"), "ot");
});

test("QR code 和驗過的表一樣", () => { fix("qr.json").forEach((c) => assert.deepEqual(QR.matrix(c.text).map((r) => r.map((v) => (v ? "1" : "0")).join("")), c.rows)); });
