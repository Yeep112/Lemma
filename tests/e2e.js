/* 畫面從頭到尾走一遍（真的瀏覽器）：手機／網站版、電腦版、Claude 的連線、手機和電腦同步、沒有網路、排版。
 *
 *   node tests/e2e.js [截圖資料夾]         要 playwright 套件
 *   E2E_BROWSERS=chromium,webkit   E2E_CHROME=<瀏覽器的位置>（不用 playwright 自己下載的）   E2E_PYTHON=python3
 *
 * 書是現做的（tests/pdfmake.js），題目都是編的；資料夾全部在暫存，跑完就刪。頁面只要連到自己以外的地方就算沒過。
 */
"use strict";
const fs = require("fs"), http = require("http"), os = require("os"), path = require("path"), assert = require("assert"), { spawn } = require("child_process");
const pw = require("playwright"), { make } = require("./pdfmake.js");
const ROOT = path.dirname(__dirname), DOCS = path.join(ROOT, "docs"), SHOTS = process.argv[2] ? path.resolve(process.argv[2]) : "", PY = process.env.E2E_PYTHON || (process.platform === "win32" ? "python" : "python3");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".woff": "font/woff", ".woff2": "font/woff2", ".pdf": "application/pdf", ".webmanifest": "application/manifest+json" };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lemma-e2e-")), bad = [], procs = []; let shooting = false;
const PDF = make([["Chapter 1", "Magnetic field in a superconductor"], ["Problem 1.1", "A superconductor fills x > 0.", "The field at the surface is B0.", "Find B(x)."], ["Equation 1.2", "Penetration depth is about 50 nm"], ["(b) continued: find the current", "Summary"]], { outline: [["Chapter 1", 1], ["Problems", 2]], title: "Introduction to Superconductivity", author: "Test Author", image: 3 });
const BOOK = path.join(tmp, "my_book.pdf"), PIC = path.join(tmp, "p.png");
fs.writeFileSync(BOOK, PDF);
fs.copyFileSync(path.join(DOCS, "icons", "icon-192.png"), PIC);
const ANSWER = "【已知】\n- 表面磁場 $B_0$\n【假設】\n- 只跟 $x$ 有關\n【步驟】\n1. London 方程式\n$$\\frac{d^2B}{dx^2}=\\frac{B}{\\lambda^2}$$\n出處：London 方程式\n2. 解出來\n$$B=B_0e^{-x/\\lambda}$$\n【答案】\n$$B=B_0e^{-x/\\lambda}$$\n算式：B0*exp(-x/L)\n【驗算】\n代回：d(B0*exp(-x/L),x,2) = B0*exp(-x/L)/L^2 ; x>0\n極限：lim(B0*exp(-x/L),x,inf) = 0";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms) { const end = Date.now() + (ms || 20000); let last; for (;;) { try { last = await fn(); if (last) return last; } catch (e) { last = e; } if (Date.now() > end) throw new Error("等不到：" + what + "（" + (last && last.message || last) + "）"); await sleep(100); } }

function site() {
  const srv = http.createServer((q, r) => { const f = path.join(DOCS, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html")); fs.readFile(f, (e, b) => { if (e || !f.startsWith(DOCS)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream", "Content-Length": b.length }); r.end(b); }); });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ url: "http://127.0.0.1:" + srv.address().port + "/", stop: () => { srv.closeAllConnections(); srv.close(); } })));
}
/** 真的電腦版：資料夾、埠都是暫存的。 */
async function pc(name, settings) {
  const home = path.join(tmp, name);
  fs.mkdirSync(home); fs.writeFileSync(path.join(home, "settings.json"), JSON.stringify(settings || {}));
  const env = Object.assign({}, process.env, { LEMMA_HOME: home, YEEPHUB_STATUS_DIR: path.join(tmp, "status"), YEEP_MSG_DIR: path.join(tmp, "msg"), YEEP_CLAUDE_CONFIG: path.join(home, "claude.json"), LEMMA_TAILSCALE: "", LEMMA_RUN_VALUE: "off", LEMMA_LOCK: "off", LEMMA_PHONE_PORT: String(20000 + Math.floor(Math.random() * 20000)), PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" });
  const p = spawn(PY, ["-m", "lemma", "--no-window"], { cwd: ROOT, env }); let out = "";
  procs.push(p); p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { out += d; });
  const url = await until(() => (out.match(/http:\/\/127\S+/) || [])[0], "電腦版起來");
  return { url, home, env, phone: "http://127.0.0.1:" + env.LEMMA_PHONE_PORT + "/", stop: async () => { p.kill(); await sleep(300); }, log: () => out };
}
/** 照 Claude 的設定開 mcp.py，叫一個工具。 */
function claude(app, name, args) {
  return new Promise((ok, no) => {
    const p = spawn(PY, [path.join(ROOT, "lemma", "mcp.py")], { env: app.env }); let out = "";
    p.stdout.on("data", (d) => { out += d; }); p.on("error", no); p.on("close", () => { try { const r = JSON.parse(out).result; ok({ bad: r.isError, content: r.content, data: JSON.parse(r.content[r.content.length - 1].type === "text" && /^\{/.test(r.content[r.content.length - 1].text) ? r.content[r.content.length - 1].text : "null") }); } catch (e) { no(e); } });
    p.stdin.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args || {} } }) + "\n");
  });
}

async function open(browser, url, opt) {
  const cx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 }, locale: "zh-TW", reducedMotion: "reduce" }, opt)), page = await cx.newPage(), host = new URL(url).host;
  cx.on("request", (r) => { const u = new URL(r.url()); if (/^http/.test(u.protocol) && u.host !== host) bad.push("連到外面：" + u.host); });
  page.on("pageerror", (e) => bad.push("程式錯誤：" + (e.stack || e.message).slice(0, 400)));
  page.on("console", (m) => { if (shooting && /Refused to apply a stylesheet/.test(m.text())) return;      // WebKit：截圖的那一下 playwright 自己塞樣式，被 CSP 擋掉；其他時候出現照樣算錯
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) bad.push("console：" + m.text().slice(0, 300)); });
  await page.goto(url); await page.waitForSelector("html[data-ready]");
  return page;
}
const go = async (page, hash) => { await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(120); };
const say = (page) => page.textContent("#toast");
async function shot(page, name) { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(250); shooting = true; try { await page.screenshot({ path: path.join(SHOTS, name + ".png") }); await page.waitForTimeout(60); } finally { shooting = false; } }

// 小視窗一律找 dialog[open]：關掉的那一個要晚一下才從頁面消失，只寫 dialog 會讀到舊的（雲端 2026-12-31）
/** 排版：沒有東西跑出畫面、字沒有被切掉、按鈕夠大；放不下的要能捲。 */
async function layout(page, where) {
  const got = await page.evaluate(() => {
    const out = [], W = document.documentElement.clientWidth, vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && !e.closest("[hidden]") && !e.classList.contains("sr"); };
    const rolls = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth) return true; } return false; };
    if (document.documentElement.scrollWidth > W + 1) out.push("整頁可以左右捲：" + document.documentElement.scrollWidth + " > " + W);
    document.querySelectorAll("#nav *, main *, dialog *, .banner *").forEach((e) => {
      if (!vis(e) || e.closest(".katex, svg, canvas")) return;
      const r = e.getBoundingClientRect(), s = getComputedStyle(e), name = e.tagName.toLowerCase() + "." + e.className + "「" + (e.textContent || "").trim().slice(0, 20) + "」";
      if ((r.right > W + 1 || r.left < -1) && !rolls(e)) out.push("跑出畫面：" + name + " " + Math.round(r.left) + "～" + Math.round(r.right));
      if (/(hidden|clip)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 2 && s.textOverflow !== "ellipsis" && !e.matches(".book, .art, .panel, .bar")) out.push("字被切掉：" + name);
      if (e.matches("button, .btn, select, input:not([type=checkbox]):not([type=file])") && !e.matches(".mark") && (r.height < 35.5 || r.width < 30)) out.push("太小：" + name + " " + Math.round(r.width) + "×" + Math.round(r.height));
      if (e.matches("button, .btn, .tag, .chip") && e.scrollWidth > e.clientWidth + 1) out.push("按鈕的字放不下：" + name);
    });
    return [...new Set(out)];
  });
  got.forEach((x) => bad.push(where + "：" + x));
}

async function website(browser, kind) {
  const web = await site(), page = await open(browser, web.url, { serviceWorkers: "allow" }), cx = page.context();
  assert.match(await page.textContent("main"), /書架還是空的/);
  // 放一本書
  const [pick] = await Promise.all([page.waitForEvent("filechooser"), page.click("[data-add]")]);
  await pick.setFiles(BOOK);
  await page.waitForSelector("dialog[open]");
  assert.equal(await page.inputValue("#bk-title"), "Introduction to Superconductivity");
  assert.equal(await page.inputValue("#bk-subj"), "sc");
  await page.click('dialog[open] button:has-text("存起來")');
  await page.waitForSelector("[data-book]"); await shot(page, kind + "-手機-書架");
  await page.click("[data-book] a"); await page.waitForSelector(".reader[data-ready]");
  await until(() => page.$eval(".page[data-page='1'] canvas", (c) => c.width > 100), "第一頁畫好");
  await page.click("[data-side=toc]"); await page.click('.toc .item:has-text("Problems")');
  await until(async () => (await page.inputValue(".num")) === "2", "目錄跳到第 2 頁");
  await page.click("[data-side=find]"); await page.fill(".side input[type=search]", "penetration"); await page.click('.side button:has-text("找")');
  await until(async () => /第\s3\s頁/.test(await page.textContent(".side")), "找到第 3 頁");
  await until(() => page.evaluate(() => LemmaStore.all("pos").some((p) => p.page === 2)), "記得讀到第 2 頁");
  await go(page, "#/shelf"); assert.match(await page.textContent(".go-on"), /第\s2\s頁/);
  // 大本的書切成一塊一塊存：讀任何一段都對、放到一半的不算有、下次打開清掉
  const cut = await page.evaluate(async () => {
    const S = LemmaStore, N = 3500001, all = new Uint8Array(N), w = S.bookWriter("big"), same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]); for (let i = 0; i < N; i++) all[i] = (i * 2654435761) >>> 24;
    for (let i = 0, n = 1; i < N; i += n, n = (n * 7 + 65536) % 1500000 + 1) await w.add(all.subarray(i, i + n));
    const before = S.here("big"); await w.end(); const b = await S.book("big"), ok = [];
    for (const [x, y] of [[0, 10], [1048570, 1048590], [0, N], [1048576, 2097152], [2097151, N], [N - 1, N]]) ok.push(same(await b.read(x, y), all.subarray(x, y)));
    await S.freeBook("big"); let gone = ""; await S.book("big").catch((e) => { gone = e.code; }); const half = S.bookWriter("half"); await half.add(all.subarray(0, 2000000)); return [before, b.size === N, ok, gone, S.here("half")];
  });
  assert.deepEqual(cut, [false, true, [true, true, true, true, true, true], "away", false]);
  const parts = () => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open("lemma"); r.onsuccess = () => { const q = r.result.transaction("parts").objectStore("parts").getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result.map((k) => k.split("/")[0].slice(0, 4))); }; }; }));
  assert.ok((await parts()).includes("half")); await page.reload(); await page.waitForSelector("html[data-ready]"); await until(async () => !(await parts()).includes("half") && (await parts()).length === 1, "放到一半的清掉、真的書還在");
  // 貼上在別的地方解好的題目
  await go(page, "#/cards"); await page.click('button:has-text("貼上解好的題目")');
  await page.fill('dialog[open] textarea[aria-label="解好的題目"]', "【名字】\n磁場進去多深\n【科目】\n超導\n【題目】\n超導體佔滿 $x>0$，求 $B(x)$。\n" + ANSWER + "\n【追問】\n問：為什麼不會發散？\n答：不然能量無限大");
  assert.equal(await page.inputValue("#ps-subj"), "sc"); assert.match(await page.inputValue('dialog[open] textarea[aria-label="題目"]'), /求 \$B/);
  await layout(page, kind + " 貼上"); await page.click("[data-act=keep]"); await page.waitForSelector("[data-act=agree]");
  await solve(page, kind);
  await page.waitForSelector("[data-asks]"); await page.click("[data-act=solved]"); await until(async () => /解完一題/.test(await say(page)), "解完");
  // 游標在字的最後
  await go(page, "#/cards"); await page.click('button:has-text("寫筆記")'); await page.fill("dialog[open] textarea", "已經有的字"); await page.click("dialog[open] input"); await page.click("dialog[open] textarea", { position: { x: 8, y: 8 } });
  await until(() => page.$eval("dialog[open] textarea", (t) => t.selectionStart === t.value.length && t.selectionEnd === t.value.length), "游標在最後");
  await page.click('dialog[open] button:has-text("存起來")'); await page.waitForSelector(".manga");
  // 封面用自己的圖
  await go(page, "#/shelf"); await page.click(".more"); const [own] = await Promise.all([page.waitForEvent("filechooser"), page.click('dialog[open] button:has-text("自己的圖片")')]); await own.setFiles(PIC);
  await until(() => page.$eval(".book .own", (i) => i.naturalWidth > 0), "封面換成自己的圖");
  // 備份 → 清空 → 放回來
  const text = await page.evaluate(() => LemmaStore.backup().then((b) => b.text())), before = await page.evaluate(() => LemmaStore.all().length);
  assert.equal(await page.evaluate((t) => LemmaStore.restore(t).then((r) => r.items), text), 0);        // 一樣的不會重複
  await assert.rejects(page.evaluate(() => LemmaStore.restore("{}")));
  // 沒有網路
  if (kind === "chromium") {
    await until(() => page.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active)), "離線要用的都存好");
    web.stop(); await page.reload(); await page.waitForSelector("html[data-ready]");
    assert.equal(await page.evaluate(() => LemmaStore.all().length), before);
    await go(page, "#/shelf"); await page.click("[data-book] a"); await page.waitForSelector(".reader[data-ready]"); await until(() => page.$eval(".page canvas", (c) => c.width > 100), "沒有網路也讀得到書");
  }
  // 全部刪掉：勾了才按得下去，刪完是空的書架、儲存空間裡什麼都沒有
  await go(page, "#/settings"); await page.click("[data-act=wipe]"); await page.waitForSelector("dialog[open] [data-act=wipe-go]");
  assert.equal(await page.isDisabled("[data-act=wipe-go]"), true); await layout(page, kind + " 全部刪掉"); await page.check("dialog[open] input[type=checkbox]"); await page.click("[data-act=wipe-go]");
  await page.waitForSelector("dialog", { state: "detached" }); await page.waitForSelector("html[data-ready]");
  await until(() => page.evaluate(() => window.LemmaStore && LemmaStore.all().length === 0 && Object.keys(LemmaStore.held).length === 0), "全部刪掉了");
  assert.equal(await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open("lemma"); r.onsuccess = () => { const q = r.result.transaction("parts").objectStore("parts").count(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; })), 0);
  await cx.close(); web.stop();
}

/** 看過假設 → 一格一格 → 驗算過了。 */
async function solve(page, kind) {
  assert.equal(await page.$("[data-step]"), null);                    // 沒看過假設，看不到步驟
  await page.click("[data-act=agree]");
  assert.equal((await page.$$("[data-step]")).length, 1);
  await page.click("[data-act=next]"); await page.waitForSelector('[data-step="2"]'); assert.equal(await page.$("[data-end]"), null);
  await page.click("[data-act=next]"); await page.waitForSelector('[data-end="ok"]');
  assert.equal((await page.$$(".checks li.ok")).length, 2);
}

async function desktop(browser, kind) {
  const old = path.join(tmp, kind + "-books"); fs.mkdirSync(old);
  const app = await pc(kind, { data_dir: old, phone: { on: true, url: "https://pc.example.ts.net:8445/" } }), page = await open(browser, app.url, { viewport: { width: 1280, height: 820 } });
  const [pick] = await Promise.all([page.waitForEvent("filechooser"), page.click("[data-add]")]);
  await pick.setFiles(BOOK); await page.waitForSelector("dialog[open]"); await page.click('dialog[open] button:has-text("存起來")');
  await page.click("[data-book] a"); await page.waitForSelector(".reader[data-ready]"); await page.click(".num"); assert.equal(await page.inputValue(".num"), ""); await page.keyboard.type("2"); await page.keyboard.press("Enter"); assert.equal(await page.inputValue(".num"), "2");
  await until(() => page.$eval(".page[data-page='2'] canvas", (c) => c.width > 100), "第 2 頁畫好");
  // 框一題
  const frame = async (n, what, mark) => {
    if (!(await page.$(".reader.framing"))) await page.click('button:has-text("框起來")');
    const b = await page.locator(".page[data-page='" + n + "']").boundingBox();
    await page.mouse.move(b.x + b.width * 0.08, b.y + b.height * 0.07); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.2); await page.mouse.move(b.x + b.width * 0.92, b.y + b.height * 0.28); await page.mouse.up();
    await page.waitForSelector(".pick"); if (n === 2 && what === "q") await shot(page, kind + "-電腦-框題目"); await page.click(".pick [data-kind=" + what + "]"); await page.waitForSelector(".page[data-page='" + n + "'] " + (mark || ".mark." + what));
  };
  // 剛改完就關掉／重新整理：排著隊還沒存的也要在
  let stuck = 1; await page.route("**/api/put", async (r) => { if (stuck-- > 0) { await sleep(4000); await r.abort().catch(() => {}); } else await r.continue(); });      // 正在存的那一次卡住
  await page.evaluate(() => { window.before = 1; for (let i = 0; i < 30; i++) LemmaStore.put({ id: "lastwordslastwords01", t: "card", kind: "note", title: "最後一句", text: "第 " + i + " 次" }); location.reload(); });
  await page.waitForFunction(() => !window.before && document.documentElement.dataset.ready && window.LemmaStore && LemmaStore.get("lastwordslastwords01")); await page.reload(); await page.waitForSelector("html[data-ready]");
  assert.equal(await page.evaluate(() => LemmaStore.get("lastwordslastwords01").text), "第 29 次"); await page.unroute("**/api/put"); await page.evaluate(() => { LemmaStore.drop("lastwordslastwords01"); return LemmaStore.settled(); });
  await page.waitForSelector(".reader[data-ready]"); await page.click(".num"); await page.keyboard.type("2"); await page.keyboard.press("Enter"); await until(() => page.$eval(".page[data-page='2'] canvas", (c) => c.width > 100), "又回到第 2 頁");
  // 只用鍵盤框：F、Enter 放框、方向鍵移動、Shift＋方向鍵改大小、Enter、選是什麼
  const key = async (...ks) => { for (const k of ks) await page.keyboard.press(k); };
  await key("f", "Enter"); await page.waitForSelector(".frame"); const f0 = await page.evaluate(() => { const s = document.querySelector(".frame").style; return [s.left, s.top, s.width, s.height].map(parseFloat); });
  await key("ArrowRight", "ArrowUp", "ArrowUp", "Shift+ArrowLeft", "Shift+ArrowDown"); assert.deepEqual(await page.evaluate(() => { const s = document.querySelector(".frame").style; return [s.left, s.top, s.width, s.height].map((x) => Math.round(parseFloat(x))); }), [f0[0] + 1, f0[1] - 2, f0[2] - 1, f0[3] + 1].map(Math.round));
  await key("Escape"); assert.equal(await page.$(".frame"), null); await key("Enter", "Enter"); await page.waitForSelector(".pick"); assert.equal(await page.evaluate(() => document.activeElement.dataset.kind), "q");
  await key("Tab", "Tab"); assert.equal(await page.evaluate(() => document.activeElement.dataset.kind), "fig"); await key("Enter");
  const byKey = await until(() => page.evaluate(() => LemmaStore.all("card").filter((c) => c.kind === "fig")[0]), "用鍵盤框的圖收好"); assert.ok(byKey.pic && byKey.page === 2);
  await page.evaluate((id) => LemmaStore.drop(id), byKey.id); await page.reload(); await page.waitForSelector(".reader[data-ready]"); await page.click(".num"); await page.keyboard.type("2"); await page.keyboard.press("Enter"); await until(() => page.$eval(".page[data-page='2'] canvas", (c) => c.width > 100), "第 2 頁又畫好");
  await frame(2, "q");
  const q = await until(() => page.evaluate(() => LemmaStore.all("card").filter((c) => c.kind === "q")[0]), "題目收好");
  assert.match(q.text, /superconductor fills/); assert.ok(q.pic && q.page === 2 && q.rect);
  await go(page, "#/card/" + q.id); await until(() => page.$eval(".shot", (i) => i.naturalWidth > 200), "看得到框下來的圖");
  await page.fill('input[aria-label="我的答案"]', "B0/exp(x/L)"); await page.press('input[aria-label="我的答案"]', "Enter");
  await page.fill('textarea[aria-label="AI 的回答"]', ANSWER); await shot(page, kind + "-電腦-待解"); await page.click("[data-act=take]"); await page.waitForSelector("[data-act=agree]"); await shot(page, kind + "-電腦-看假設");
  await solve(page, kind); assert.match(await page.textContent(".ask"), /和解答一樣/); await shot(page, kind + "-電腦-解完");
  await page.click("[data-act=solved]"); await until(async () => /解完一題/.test(await say(page)), "解完");
  // 錯的答案不能說對
  const wrong = await page.evaluate((t) => LemmaStore.put({ id: LemmaCore.id(), t: "card", kind: "q", text: "錯的", subj: "sc" }).id, 0);
  await go(page, "#/card/" + wrong); await page.fill('textarea[aria-label="AI 的回答"]', ANSWER.replace("/L^2", "/L")); await page.click("[data-act=take]"); await page.click("[data-act=agree]"); await page.click('button:has-text("全部打開")'); await page.waitForSelector('[data-end="bad"]');

  // 題目跨頁：第 2 頁框一塊、第 3 頁接一塊
  await go(page, "#/read/" + q.book + "/2"); await page.waitForSelector(".reader[data-ready]"); await until(() => page.$eval(".page[data-page='2'] canvas", (c) => c.width > 100), "第 2 頁"); await frame(2, "q");
  const long = await until(() => page.evaluate((old) => LemmaStore.all("card").filter((c) => c.kind === "q" && c.book && c.id !== old)[0], q.id), "跨頁的題目");
  await page.click(".num"); await page.keyboard.type("4"); await page.keyboard.press("Enter"); await until(() => page.$eval(".page[data-page='4'] canvas", (c) => c.width > 100), "第 4 頁"); await frame(4, "more", ".mark.q");
  const both = await until(() => page.evaluate((id) => { const c = LemmaStore.get(id); return c.more && c; }, long.id), "接上去了"); assert.deepEqual([both.more.length, both.more[0].page], [1, 4]); assert.match(both.text, /fills[\s\S]*\(b\) continued/);
  await go(page, "#/card/" + long.id); await until(async () => (await page.$$eval(".ask .shot", (l) => l.map((i) => i.naturalWidth > 100))).join() === "true,true", "兩塊圖都看得到"); await shot(page, kind + "-電腦-跨頁題目");
  await page.evaluate((id) => { LemmaStore.drop(id); }, long.id);

  // 走到哪、目前位置、找（Ctrl＋K）
  await go(page, "#/card/" + wrong);
  assert.deepEqual(await page.$$eval(".stepper li", (l) => l.map((x) => x.className.trim() + "|" + x.textContent)), ["did|✓假設", "did|✓步驟 2/2", "bad|✗沒過", "|4解完"]);
  await page.click('.crumbs a:text-is("超導")'); assert.equal(await page.evaluate(() => location.hash), "#/cards");
  await page.keyboard.press("Control+k"); await page.waitForSelector(".found"); await page.keyboard.type("superconductivity 3"); await shot(page, kind + "-電腦-找"); await layout(page, kind + " 找"); await page.keyboard.press("Enter");
  await until(() => page.evaluate(() => /^#\/read\/\w+\/3$/.test(location.hash)), "找到書、翻到第 3 頁"); await page.waitForSelector(".reader[data-ready]"); await page.keyboard.press("Control+k"); await page.keyboard.type("fills"); await page.keyboard.press("ArrowUp"); await page.keyboard.press("Enter");
  await until(() => page.evaluate((id) => location.hash === "#/card/" + id, q.id), "用題目裡的字找到那一題");
  await page.keyboard.press("Control+k"); await page.keyboard.type("沒有這個東西"); assert.match(await page.textContent("dialog[open]"), /沒有找到/); await page.keyboard.press("Enter"); await page.keyboard.press("Escape"); await page.waitForSelector("dialog", { state: "detached" });

  // Claude：先只收，再打開「也可以看」
  await go(page, "#/settings"); await page.click('[data-ai="in"]'); await page.waitForSelector('[data-ai="in"][aria-pressed="true"]');
  assert.ok((await claude(app, "list_questions")).bad);
  const saved = await claude(app, "save_solution", { question: "電荷 $q$ 外面的電場？", subject: "em", title: "點電荷", assumptions: ["靜電"], steps: [{ say: "高斯定律", tex: "E\\,4\\pi r^2=q/\\epsilon_0" }], answer_tex: "E=\\frac{q}{4\\pi\\epsilon_0r^2}", answer_expr: "q/(4*pi*eps0*r^2)", checks: ["極限：lim(q/(4*pi*eps0*r^2),r,inf) = 0"], followups: [{ question: "為什麼用球面？", answer: "對稱" }] });
  await until(() => page.evaluate((id) => !!LemmaStore.get(id), saved.data.id), "開著的視窗自己看到新存的題目");
  await go(page, "#/card/" + saved.data.id); assert.match(await page.textContent("main"), /電磁學.*從對話存的/); await page.click("[data-act=agree]"); await page.click("[data-act=next]"); await page.waitForSelector('[data-end="ok"]');
  await go(page, "#/settings"); await page.click('[data-ai="all"]'); await page.waitForSelector('[data-ai="all"][aria-pressed="true"]'); await page.waitForTimeout(300);
  await page.locator('section:has(h2:text-is("Claude"))').scrollIntoViewIfNeeded(); await shot(page, kind + "-電腦-Claude 設定"); await layout(page, kind + " Claude 設定");
  await go(page, "#/read/" + q.book + "/3"); await page.waitForSelector(".reader[data-ready]"); await until(() => page.$eval(".page[data-page='3'] canvas", (c) => c.width > 100), "第 3 頁"); await frame(3, "q"); await frame(3, "eq");
  const two = await until(() => page.evaluate(() => { const c = LemmaStore.all("card").filter((x) => x.page === 3), a = c.filter((x) => x.kind === "q")[0], b = c.filter((x) => x.kind === "eq")[0]; return a && b && { q: a.id, eq: b.id }; }), "兩張都收好");
  await go(page, "#/card/" + two.q); assert.match(await page.textContent("[data-linked]"), /解 Lemma 裡的題目/);
  await until(async () => (await claude(app, "list_questions")).data.questions.some((x) => x.id === two.q), "Claude 看得到這一題");
  const seen = await claude(app, "get_question", { id: two.q }); assert.ok(seen.content.some((c) => c.type === "image")); assert.ok((await claude(app, "get_question", { id: q.id })).bad);
  assert.deepEqual((await claude(app, "list_notes")).data.notes, []);
  await go(page, "#/card/" + two.eq); await page.check("[data-share]"); await until(async () => (await claude(app, "list_notes")).data.notes.length === 1, "勾了才看得到");
  // 放回解答：馬上知道自己的檢查過不過，改好再交一次
  const give = (e) => claude(app, "submit_answer", { id: two.q, assumptions: ["弱磁場"], steps: [{ say: "好" }], answer_tex: "x", answer_expr: e, checks: ["邊界：" + e + " = B0 ; x=0"] });
  const no = await give("B0*exp(-x/L)+B0"); assert.deepEqual([no.bad, no.data.checks.map((c) => c.result)], [false, ["bad"]]); assert.match(no.data.say, /再交一次/);
  const yes = await give("B0*exp(-x/L)"); assert.deepEqual(yes.data.checks.map((c) => c.result), ["ok"]);
  // 改了假設再問：這時才看得到改過的假設
  await go(page, "#/card/" + two.q); await page.waitForSelector("[data-act=agree]", { timeout: 15000 }); await page.click('button:has-text("有一個不對")'); await page.fill('textarea[aria-label="假設，一行一個"]', "磁場很強"); await page.click('button:has-text("照我改的重新問")'); assert.match(await page.textContent("[data-linked]"), /照你改過的假設/);
  await until(async () => ((await claude(app, "get_question", { id: two.q })).content || []).some((c) => /assumptions_from_user.*磁場很強/.test(c.text || "")), "Claude 看得到改過的假設"); await give("B0*exp(-x/L)"); await page.waitForSelector("[data-act=agree]", { timeout: 15000 });
  await go(page, "#/settings"); await page.click('summary:has-text("Claude 做過什麼")'); assert.match(await page.textContent('section:has(h2:text-is("Claude"))'), /看了：/);
  await page.click('[data-ai="off"]'); await page.waitForSelector('[data-ai="off"][aria-pressed="true"]'); assert.ok((await claude(app, "list_notes")).bad);

  // 從圖讀數據：現做一張圖，點四個刻度、點曲線，讀出來要對
  const fig = await page.evaluate(async (book) => { const k = document.createElement("canvas"); k.width = 900; k.height = 640; const g = k.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 900, 640); g.strokeStyle = "#000"; g.strokeRect(90, 30, 770, 530); g.strokeStyle = "#c81e28"; g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= 770; i++) g.lineTo(90 + i, 560 - 530 * (0.1 + 0.8 * i / 770)); g.stroke(); const b = await new Promise((r) => k.toBlob(r)), pic = await LemmaStore.savePic(b); return LemmaStore.put({ id: LemmaCore.id(), t: "card", kind: "fig", pic, title: "penetration 的圖", book, page: 3 }).id; }, q.book);
  await go(page, "#/card/" + fig); await page.click("[data-act=plot]"); await page.waitForSelector(".stage-in[data-ready]");
  const tap = async (x, y) => { await page.locator("h1").scrollIntoViewIfNeeded(); const b = await page.locator(".stage-in canvas").first().boundingBox(); await page.mouse.move(b.x + x / 900 * b.width, b.y + y / 640 * b.height); await page.mouse.down(); await page.mouse.up(); };
  for (const [x, y, v] of [[90, 560, "0"], [860, 560, "300"], [90, 560, "0"], [90, 30, "1"]]) { await tap(x, y); await page.keyboard.type(v); await page.keyboard.press("Tab"); }
  // 不用滑鼠：Enter 叫出準星、方向鍵、Enter 放下
  const axes0 = await page.evaluate((id) => LemmaStore.get(id).axes, fig); await page.focus(".stage-in"); await page.keyboard.press("Enter"); await page.waitForSelector(".aim"); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Shift+ArrowUp"); await page.keyboard.press("Enter");
  const put = await page.evaluate((id) => LemmaStore.get(id).axes, fig); assert.equal(put.filter((a, i) => Math.abs(a.x - axes0[i].x) > 1e-4 && Math.abs(a.y - axes0[i].y) > 1e-3).length, 1, "鍵盤放了一個刻度 " + JSON.stringify([axes0, put]));
  await page.evaluate(([id, axes]) => LemmaStore.put(Object.assign({}, LemmaStore.get(id), { axes })), [fig, axes0]); await page.evaluate(() => LemmaStore.settled()); await page.reload(); await page.waitForSelector(".stage-in[data-ready]"); if (await page.$('[data-mode="axes"]')) await page.click('[data-mode="axes"]');
  await layout(page, kind + " 圖的刻度"); await page.click('[data-mode="auto"]'); await tap(475, 295); await page.waitForSelector("[data-act=copy-table]");
  const read = await page.evaluate((id) => { const c = LemmaStore.get(id), f = LemmaDigit.frame(c.axes), v = LemmaDigit.values(f, [[c.curves[0].p[400], c.curves[0].p[401]]], 900, 640)[0]; return [c.curves[0].p.length, Math.abs(v[1] - (0.1 + 0.8 * v[0] / 300))]; }, fig); assert.ok(read[0] > 1000 && read[1] < 0.01, "讀出來差 " + read);
  await page.fill('textarea[aria-label="我的數據"]', "T,R\n60.1234567,0.27\n150,0.52\n240,0.72"); assert.match(await page.textContent("[data-compare]"), /重疊的 3 點.*平均高 0\.0/); await layout(page, kind + " 圖的表格"); await page.locator("h1").scrollIntoViewIfNeeded(); await shot(page, kind + "-電腦-從圖讀數據");
  await page.reload(); await page.waitForSelector(".stage-in[data-ready]"); assert.equal(await page.inputValue('textarea[aria-label="我的數據"]'), ""); assert.ok(await page.$(".cv"));       // 曲線存著、貼進來的不存
  assert.ok(!/1234567/.test(JSON.stringify(await page.evaluate(() => LemmaStore.map))));

  // 統整：打中文，英文書也找得到
  await go(page, "#/topics"); await page.fill('input[aria-label="主題"]', "穿透深度"); await page.click("[data-act=topic]"); await page.waitForSelector(".col .one"); await page.click("[data-act=inside]"); await page.waitForSelector('.spot[href$="/3"]'); await until(async () => /翻完了/.test(await page.textContent("main")), "整本翻完"); await layout(page, kind + " 統整"); await shot(page, kind + "-電腦-統整");
  await page.click('button:has-text("排成一則筆記")'); await page.waitForSelector("h1:has-text('統整：穿透深度')");
  // 考試
  await go(page, "#/review"); await page.click('button:has-text("加考試")'); await page.fill('dialog[open] input[type=date]', await page.evaluate(() => LemmaCore.plus(LemmaCore.day(), 12))); await layout(page, kind + " 加考試"); await page.click("[data-act=save-exam]"); assert.match(await page.textContent("[data-exams]"), /還有 12 天/); await go(page, "#/shelf"); assert.match(await page.textContent(".exam"), /還有 12 天/);

  // 換資料夾：先說清楚，按了才搬
  assert.ok(fs.existsSync(path.join(old, "books", q.book + ".pdf"))); await go(page, "#/settings"); await page.click('button:has-text("搬回原本的位置")'); await page.waitForSelector("dialog[open] [data-act=move]"); assert.equal(await page.$("dialog[open] [data-warn]"), null); await layout(page, kind + " 換資料夾"); await page.click("[data-act=move]"); await page.waitForSelector("dialog", { state: "detached" });
  const files = (d) => fs.readdirSync(path.join(d, "books")).join(); assert.equal(files(path.join(app.home, "data")), files(old)); assert.equal(await page.$('button:has-text("搬回原本的位置")'), null);

  // 手機：配對、同步、下載書、改過的送回來
  await page.click('button:has-text("產生配對碼")'); const code = await until(async () => ((await page.textContent('section:has(h2:text-is("手機"))')).match(/\d{4} \d{4}/) || [])[0], "配對碼");
  const phone = await open(browser, app.phone, {}); await go(phone, "#/settings"); await phone.fill('input[aria-label="配對碼"]', code); await phone.click('button:has-text("配對")');
  await phone.waitForSelector("[data-book]"); assert.match(await phone.textContent("[data-book]"), /點一下下載/);
  await phone.click("[data-book] a"); await until(() => phone.evaluate((id) => LemmaStore.here(id), q.book), "書下載到手機"); await phone.click("[data-book] a"); await phone.waitForSelector(".reader[data-ready]");
  assert.equal(await phone.$('button:has-text("框起來")'), null);     // 框題目在電腦
  await go(phone, "#/card/" + q.id); await until(() => phone.$eval(".shot", (i) => i.naturalWidth > 200), "圖也到手機");
  assert.equal(await phone.$("[data-share]"), null);
  await phone.evaluate((id) => { LemmaStore.put(Object.assign({}, LemmaStore.get(id), { title: "手機改的名字" })); }, two.eq);
  await until(() => page.evaluate((id) => LemmaStore.get(id).title === "手機改的名字", two.eq), "手機改的回到電腦");
  await go(phone, "#/settings"); await shot(phone, kind + "-手機-同步"); await layout(phone, kind + " 手機設定");
  await phone.context().close();
  // 關掉再開：都還在
  await page.context().close(); await app.stop();
  const file = fs.readdirSync(path.join(app.home, "data")).filter((n) => n.endsWith(".jsonl")); assert.equal(file.length, 1);
  assert.match(fs.readFileSync(path.join(app.home, "data", file[0]), "utf8"), /手機改的名字/);
}

/** 每一頁 × 每種寬度 × 每種顏色：用示範的內容量排版。 */
async function sizes(browser, kind) {
  const web = await site(), page = await open(browser, web.url + "?demo", { serviceWorkers: "block" });
  await page.evaluate(() => { LemmaStore.put({ id: "longcard00000001", t: "card", kind: "q", subj: "em", title: "名字很長很長的一題".repeat(12), text: "很長的英文 Verylongunbrokenwordverylongunbrokenwordverylongunbrokenword $$\\int_0^\\infty\\frac{x^3}{e^x-1}dx+\\sum_{n=1}^{\\infty}\\frac{1}{n^4}+\\prod_{k=1}^{N}\\left(1+\\frac{a_k}{b_k}\\right)=\\frac{\\pi^4}{15}+\\frac{\\pi^4}{90}+C_1$$", chat: 1, src: "一本名字也很長的考古題彙編 2036 年版" }); });
  await go(page, "#/settings"); await go(page, "#/shelf"); assert.deepEqual(await page.$$eval(".tile", (t) => t.map((x) => x.textContent)), ["2題今天複習", "2題待解"]);
  await go(page, "#/card/longcard00000001"); await until(() => page.$eval(".math", (m) => m.dataset.edge === "r"), "太長的公式右邊淡出"); await page.$eval(".math", (m) => { m.scrollLeft = 9999; }); await until(() => page.$eval(".math", (m) => m.dataset.edge === "l"), "滑到底換左邊淡出");
  for (const w of kind === "chromium" ? [320, 390, 600, 761, 900, 1100, 1280, 1920] : [390, 1280]) {
    await page.setViewportSize({ width: w, height: w < 761 ? 844 : 820 });
    for (const v of ["#/shelf", "#/cards", "#/card/democard000000001", "#/card/democard000000002", "#/card/longcard00000001", "#/topics", "#/review", "#/settings"]) {
      await go(page, v); await layout(page, kind + " " + w + " " + v);
      if (w === 390 || w === 1280) await shot(page, kind + "-" + w + "-" + v.replace(/[#/]+/g, "").replace(/democard0+/, "").replace("longcard00000001", "很長"));
    }
    await go(page, "#/read/demo0000000000000000000000000001/2"); await page.waitForSelector(".reader[data-ready]"); await layout(page, kind + " " + w + " 讀書");
    await page.click("[data-side=mine]"); await layout(page, kind + " " + w + " 讀書＋筆記"); await go(page, "#/shelf");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [k, v] of [["theme", "dark"], ["tone", "mint"], ["tone", "lemon"]]) { await go(page, "#/settings"); await page.evaluate(([a, b]) => { LemmaStore.setPref(a, b); }, [k, v]); await page.click('button:has-text("' + { dark: "夜空", mint: "薄荷", lemon: "檸檬" }[v] + '")'); await go(page, "#/card/democard000000001"); await shot(page, kind + "-390-" + v); if (v === "dark") { await go(page, "#/shelf"); await shot(page, kind + "-390-dark-書架"); await go(page, "#/settings"); await page.click('button:has-text("淺色")'); } }
  await page.context().close(); web.stop();
}

(async () => {
  let fail = 0;
  try {
    for (const kind of (process.env.E2E_BROWSERS || "chromium").split(",")) {
      const exe = kind === "chromium" && process.env.E2E_CHROME;
      const browser = await pw[kind].launch(Object.assign({}, exe ? { executablePath: exe } : {}, kind === "chromium" ? { args: ["--no-sandbox"] } : {}));
      for (const [name, fn] of [["手機／網站版", website], ["電腦版、Claude、手機同步", desktop], ["每種寬度和顏色的排版", sizes]]) {
        const n = bad.length, t = Date.now();
        try { await fn(browser, kind); } catch (e) { bad.push(e.stack || String(e)); }
        console.log((bad.length === n ? "✓ " : "✗ ") + kind + " " + name + "（" + ((Date.now() - t) / 1000).toFixed(1) + " 秒）");
        bad.slice(n, n + 25).forEach((b) => console.log("    " + b)); fail += bad.length - n;
      }
      await browser.close();
    }
  } finally {
    procs.forEach((p) => p.kill()); await sleep(500);
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 });
  }
  console.log(fail ? "✗ 畫面：" + fail + " 個問題" : "✓ 畫面：全部通過");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
