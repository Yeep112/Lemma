/* Lemma — 讀 PDF：畫頁面、目錄、找字、把框起來的那一塊變成圖。打開書的時候才載入，平常打開 Lemma 不載。
 *
 * 用的是 vendor/pdfjs/ 裡的 pdf.js（Mozilla，Apache-2.0，照原樣放；每個檔的指紋在 vendor/_vendor.json，測試會比對）。
 * 只讀自己的檔：電腦版從這台電腦的 Lemma 一段一段拿（不用整本讀進來），手機從存著的檔拿；頁面的 CSP（connect-src 'self'）本來也連不出去。
 * PDF 裡的程式不會被執行：只畫頁面，不開 pdf.js 的表單、指令功能；isEvalSupported 關著，CSP 也擋 eval。
 * 掃描的書常用的 JBIG2、JPEG 2000 用它的 JavaScript 版解碼（不用 WebAssembly，不放寬 CSP；慢一點）；中文書的對照表、沒有內嵌的標準字型也帶著，都是要用到才拿。
 */
import * as pdfjs from "./vendor/pdfjs/pdf.min.mjs";

const at = (p) => new URL(p, import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = at("./vendor/pdfjs/pdf.worker.min.mjs");
const MAX_EDGE = 4096, PIECE = 262144;

class Slices extends pdfjs.PDFDataRangeTransport {          // 從存在手機裡的檔一段一段讀：幾百 MB 的書也不用整個放進記憶體
  constructor(src) { super(src.size, null, true); this.src = src; }
  requestDataRange(from, to) { this.src.read(from, Math.min(to, this.src.size)).then((b) => this.onDataRange(from, b), () => this.onDataRange(from, null)); }
}

function open(src) {
  const opt = { isEvalSupported: false, useWasm: false, enableXfa: false, disableAutoFetch: true, disableStream: true, rangeChunkSize: PIECE, stopAtErrors: false, verbosity: 0, useSystemFonts: true,
    wasmUrl: at("./vendor/pdfjs/wasm/"), cMapUrl: at("./vendor/pdfjs/cmaps/"), cMapPacked: true, standardFontDataUrl: at("./vendor/pdfjs/standard_fonts/") };
  if (src.read) opt.range = new Slices(src); else Object.assign(opt, { url: new URL(src.url, location.href).href, httpHeaders: src.head || {}, withCredentials: false });
  const task = pdfjs.getDocument(opt);
  return task.promise.then((doc) => new Book(doc, task), (e) => {
    throw new Error(e && e.name === "PasswordException" ? "這本書有密碼，讀不了。請先用別的軟體存成沒有密碼的 PDF。" : "這個 PDF 打不開：可能壞了，或不是完整的檔。");
  });
}

class Book {
  constructor(doc, task) { this.doc = doc; this.task = task; this.pages = doc.numPages; this.texts = new Map(); this.sizes = new Map(); }

  close() { return this.task.destroy().catch(() => {}); }

  meta() { return this.doc.getMetadata().then((m) => { const i = (m && m.info) || {}; return { title: String(i.Title || "").trim(), author: String(i.Author || "").trim() }; }, () => ({ title: "", author: "" })); }

  /** 一頁多大（寬 ÷ 高用的）。 */
  size(no) {
    if (!this.sizes.has(no)) this.sizes.set(no, this.doc.getPage(no).then((p) => { const v = p.getViewport({ scale: 1 }); return { w: v.width, h: v.height }; }));
    return this.sizes.get(no);
  }

  /** 目錄 → [{title, page, deep}]（最多三層、600 條；沒有目錄 → []）。 */
  async outline() {
    const out = [], walk = async (rows, deep) => {
      for (const r of rows || []) {
        if (out.length >= 600) return;
        let page = 0;
        try {
          const dest = typeof r.dest === "string" ? await this.doc.getDestination(r.dest) : r.dest;
          if (Array.isArray(dest) && dest[0]) page = typeof dest[0] === "object" ? (await this.doc.getPageIndex(dest[0])) + 1 : dest[0] + 1;
        } catch (e) { /* 這一條指到不存在的地方：照樣列出來，只是不能點 */ }
        out.push({ title: String(r.title || "").trim() || "（沒有名字）", page, deep });
        if (deep < 2) await walk(r.items, deep + 1);
      }
    };
    await walk(await this.doc.getOutline().catch(() => null), 0);
    return out;
  }

  /** 把一頁畫到 canvas。回傳 {done, stop()}；done → 這一頁上點陣圖的位置（夜讀時不反白）。 */
  draw(no, canvas, width, wantImages) {
    let job = null, dead = false;
    const done = this.doc.getPage(no).then(async (page) => {
      if (dead) return [];
      const base = page.getViewport({ scale: 1 }), scale = Math.min(width / base.width, MAX_EDGE / Math.max(base.width, base.height)), view = page.getViewport({ scale });
      canvas.width = Math.max(1, Math.round(view.width)); canvas.height = Math.max(1, Math.round(view.height));
      const g = canvas.getContext("2d", { alpha: false });
      g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height);
      job = page.render({ canvasContext: g, viewport: view, canvas });
      await job.promise;
      return wantImages && !dead ? pictures(page, base) : [];
    });
    return { done, stop() { dead = true; if (job) job.cancel(); } };
  }

  /** 一頁的字：[{s, x, y, w, h}]（0～1，左上角算起）。 */
  words(no) {
    if (!this.texts.has(no)) {
      if (this.texts.size > 60) this.texts.delete(this.texts.keys().next().value);
      this.texts.set(no, this.doc.getPage(no).then(async (page) => {
        const v = page.getViewport({ scale: 1 }), got = await page.getTextContent();
        return got.items.filter((i) => typeof i.str === "string").map((i) => {
          const m = pdfjs.Util.transform(v.transform, i.transform), h = Math.hypot(m[2], m[3]);
          return { s: i.str, x: m[4] / v.width, y: (m[5] - h) / v.height, w: i.width / v.width, h: h / v.height, end: i.hasEOL };
        });
      }));
    }
    return this.texts.get(no);
  }

  /** 框裡面的字（公式抽出來常常是亂的，所以圖才是準的；這個只拿來搜尋、當草稿）。 */
  async textIn(no, r) {
    const list = await this.words(no), hit = list.filter((w) => { const cx = w.x + w.w / 2, cy = w.y + w.h / 2; return cx > r[0] && cx < r[0] + r[2] && cy > r[1] && cy < r[1] + r[3]; });
    let out = "", last = null;
    for (const w of hit) {
      if (last && Math.abs(w.y - last.y) > Math.max(w.h, last.h) * 0.7) out = /-$/.test(out) ? out.slice(0, -1) : /[\u2e80-\u9fff\uff00-\uffef]$/.test(out) ? out : out + " ";
      else if (last && w.x - (last.x + last.w) > last.h * 0.15 && !/\s$/.test(out)) out += " ";
      out += w.s; if (w.s) last = w;
    }
    return out.replace(/\s+/g, " ").trim();
  }

  /** 找字：一頁一頁找，找到就叫 hit({page, near})；stop() 停。 */
  find(text, hit, step) {
    const want = text.toLowerCase().replace(/\s+/g, " ").trim();
    let dead = false;
    const done = (async () => {
      let n = 0;
      for (let no = 1; no <= this.pages && !dead && n < 300; no++) {
        const all = (await this.words(no).catch(() => [])).map((w) => w.s + (w.end ? " " : "")).join("").replace(/\s+/g, " "), low = all.toLowerCase();
        const at = low.indexOf(want);
        if (at >= 0 && !dead) { n++; hit({ page: no, near: all.slice(Math.max(0, at - 30), at + want.length + 50).trim() }); }
        if (no % 10 === 0 && step) step(no);
      }
      return n;
    })();
    return { done, stop() { dead = true; } };
  }

  /** 框起來的那一塊 → PNG（重新畫大一點，公式才清楚）。 */
  async crop(no, r) {
    const page = await this.doc.getPage(no), base = page.getViewport({ scale: 1 }), w = r[2] * base.width, h = r[3] * base.height;
    const scale = Math.min(3, 2000 / Math.max(w, h)), view = page.getViewport({ scale, offsetX: -r[0] * base.width * scale, offsetY: -r[1] * base.height * scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale)); canvas.height = Math.max(1, Math.round(h * scale));
    const g = canvas.getContext("2d", { alpha: false });
    g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: g, viewport: view, canvas }).promise;
    return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("這一塊畫不出來，框小一點再試"))), "image/png"));
  }
}

/** 一頁上每張點陣圖在哪（0～1）。整頁都是一張圖的（掃描的書）不算：那要一起變暗。 */
async function pictures(page, base) {
  const ops = await page.getOperatorList().catch(() => null), out = [], O = pdfjs.OPS, U = pdfjs.Util;
  if (!ops) return out;
  let m = base.transform; const stack = [];
  for (let i = 0; i < ops.fnArray.length && out.length < 60; i++) {
    const f = ops.fnArray[i], a = ops.argsArray[i];
    if (f === O.save) stack.push(m);
    else if (f === O.restore) m = stack.pop() || base.transform;
    else if (f === O.transform) m = U.transform(m, a);
    else if (f === O.paintFormXObjectBegin) { stack.push(m); if (a && a[0]) m = U.transform(m, a[0]); }
    else if (f === O.paintFormXObjectEnd) m = stack.pop() || base.transform;
    else if (f === O.paintImageXObject || f === O.paintInlineImageXObject) {
      const xs = [m[4], m[4] + m[0], m[4] + m[2], m[4] + m[0] + m[2]], ys = [m[5], m[5] + m[1], m[5] + m[3], m[5] + m[1] + m[3]];
      const x = Math.max(0, Math.min(...xs) / base.width), y = Math.max(0, Math.min(...ys) / base.height), w = Math.min(1, Math.max(...xs) / base.width) - x, h = Math.min(1, Math.max(...ys) / base.height) - y;
      if (w > 0.02 && h > 0.01 && w * h < 0.8) out.push([x, y, w, h]);
    }
  }
  return out;
}

window.LemmaPdf = { open, version: pdfjs.version };
