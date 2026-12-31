/* 測試用的 PDF（每次現做，內容是編的）：幾頁、每頁幾行字、有目錄；可以放一張彩色點陣圖。只用最基本的 PDF 寫法。 */
"use strict";
const zlib = require("zlib");
function make(pages, opt) {
  opt = opt || {};
  const objs = [], add = (s) => { objs.push(Buffer.isBuffer(s) ? s : Buffer.from(s, "latin1")); return objs.length; }, W = opt.w || 420, H = opt.h || 595;
  add("<< /Type /Catalog /Pages 2 0 R" + (opt.outline ? " /Outlines 4 0 R /PageMode /UseOutlines" : "") + " >>"); add(""); add("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>"); add("");
  const px = Buffer.alloc(16 * 16 * 3); for (let i = 0; i < 256; i++) { px[i * 3] = 220; px[i * 3 + 1] = (i % 16) * 12; px[i * 3 + 2] = 30; }
  const z = zlib.deflateSync(px), im = add(Buffer.concat([Buffer.from("<< /Type /XObject /Subtype /Image /Width 16 /Height 16 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length " + z.length + " >>\nstream\n"), z, Buffer.from("\nendstream")]));
  const kids = pages.map((lines, n) => {
    let s = "BT /F1 16 Tf 50 " + (H - 70) + " Td 24 TL\n" + lines.map((l) => "(" + l.replace(/[()\\]/g, "\\$&") + ") Tj T*\n").join("") + "ET\n";
    if (opt.image === n + 1) s += "q 160 0 0 100 60 150 cm /Im1 Do Q\n";
    const c = zlib.deflateSync(Buffer.from(s, "latin1")), id = add(Buffer.concat([Buffer.from("<< /Length " + c.length + " /Filter /FlateDecode >>\nstream\n"), c, Buffer.from("\nendstream")]));
    return add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /Font << /F1 3 0 R >> /XObject << /Im1 " + im + " 0 R >> >> /Contents " + id + " 0 R >>");
  });
  objs[1] = Buffer.from("<< /Type /Pages /Count " + kids.length + " /Kids [" + kids.map((k) => k + " 0 R").join(" ") + "] >>");
  if (opt.outline) {
    const first = objs.length + 1;
    opt.outline.forEach((o, i) => add("<< /Title (" + o[0] + ") /Parent 4 0 R /Dest [" + kids[o[1] - 1] + " 0 R /Fit]" + (i ? " /Prev " + (first + i - 1) + " 0 R" : "") + (i < opt.outline.length - 1 ? " /Next " + (first + i + 1) + " 0 R" : "") + " >>"));
    objs[3] = Buffer.from("<< /Type /Outlines /Count " + opt.outline.length + " /First " + first + " 0 R /Last " + (first + opt.outline.length - 1) + " 0 R >>");
  } else objs[3] = Buffer.from("null");
  const info = opt.title ? add("<< /Title (" + opt.title + ") /Author (" + (opt.author || "") + ") >>") : 0;
  const parts = [Buffer.from("%PDF-1.5\n%\xe2\xe3\xcf\xd3\n", "latin1")], at = []; let len = parts[0].length;
  objs.forEach((o, i) => { at.push(len); const b = Buffer.concat([Buffer.from((i + 1) + " 0 obj\n"), o, Buffer.from("\nendobj\n")]); parts.push(b); len += b.length; });
  parts.push(Buffer.from("xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n" + at.map((a) => String(a).padStart(10, "0") + " 00000 n \n").join("") + "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R" + (info ? " /Info " + info + " 0 R" : "") + " >>\nstartxref\n" + len + "\n%%EOF\n"));
  return Buffer.concat(parts);
}
module.exports = { make };
