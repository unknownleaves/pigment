// Selections are doc-sized canvases where alpha = how selected a pixel is.
import { S, H } from './state.js';
import { mk, cx, cloneC, flatten } from './core.js';

function combine(doc, shape, mode) {
  const cur = doc.sel;
  if (mode === 'new' || !cur) { doc.sel = mode === 'sub' ? null : shape; }
  else {
    const g = cx(cur); g.save();
    if (mode === 'add') g.globalCompositeOperation = 'source-over';
    else if (mode === 'sub') g.globalCompositeOperation = 'destination-out';
    else if (mode === 'and') g.globalCompositeOperation = 'destination-in';
    g.drawImage(shape, 0, 0); g.restore();
  }
  if (doc.sel && S.opt.feather > 0 && mode === 'new') featherSel(doc, S.opt.feather, false);
  doc.selVer++; H.render(); H.ui();
}
export function selShape(doc, kind, a, mode = S.opt.selMode) {
  const c = mk(doc.w, doc.h), g = cx(c); g.fillStyle = '#fff'; g.beginPath();
  if (kind === 'rect') g.rect(a.x, a.y, a.w, a.h);
  else if (kind === 'ellipse') g.ellipse(a.x + a.w / 2, a.y + a.h / 2, Math.abs(a.w / 2), Math.abs(a.h / 2), 0, 0, Math.PI * 2);
  else if (kind === 'path') { a.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath(); }
  g.fill(); combine(doc, c, mode);
}
export function selFromCanvas(doc, c, mode = 'new') { combine(doc, c, mode); }
export function selectAll(doc) { const c = mk(doc.w, doc.h), g = cx(c); g.fillStyle = '#fff'; g.fillRect(0, 0, doc.w, doc.h); combine(doc, c, 'new'); }
export function deselect(doc) { doc.sel = null; doc.selVer++; H.render(); H.ui(); }
export function invertSel(doc) {
  const c = mk(doc.w, doc.h), g = cx(c); g.fillStyle = '#fff'; g.fillRect(0, 0, doc.w, doc.h);
  if (doc.sel) { g.globalCompositeOperation = 'destination-out'; g.drawImage(doc.sel, 0, 0); }
  doc.sel = c; doc.selVer++; H.render(); H.ui();
}
export function featherSel(doc, px, render = true) { if (!doc.sel || px <= 0) return; const c = mk(doc.w, doc.h), g = cx(c); g.filter = `blur(${px / 2}px)`; g.drawImage(doc.sel, 0, 0); doc.sel = c; doc.selVer++; if (render) { H.render(); H.ui(); } }
export function growSel(doc, px) {
  if (!doc.sel) return; const c = mk(doc.w, doc.h), g = cx(c); g.filter = `blur(${Math.abs(px) / 2}px)`; g.drawImage(doc.sel, 0, 0); g.filter = 'none';
  const id = g.getImageData(0, 0, doc.w, doc.h), d = id.data, th = px > 0 ? 20 : 235;
  for (let i = 3; i < d.length; i += 4) { d[i] = d[i] > th ? 255 : 0; d[i - 1] = d[i - 2] = d[i - 3] = 255; }
  g.putImageData(id, 0, 0); doc.sel = c; doc.selVer++; H.render(); H.ui();
}
export function selFromLayer(doc, L) {
  const s = doc.source(L); if (!s) return; const c = mk(doc.w, doc.h); cx(c).drawImage(s.c, s.x, s.y); combine(doc, c, 'new');
}
let flatCache = { ver: -1, c: null };
export function flatData(doc) { if (flatCache.ver !== doc.ver || flatCache.doc !== doc) { const c = flatten(doc); flatCache = { ver: doc.ver, doc, c, d: cx(c).getImageData(0, 0, doc.w, doc.h).data }; } return flatCache; }
export function wand(doc, x, y, mode) {
  x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= doc.w || y >= doc.h) return;
  let d, W = doc.w, Hh = doc.h, ox = 0, oy = 0;
  if (S.opt.sampleAll) d = flatData(doc).d; else { const L = doc.active, s = L && doc.source(L); if (!s) return; W = s.c.width; Hh = s.c.height; ox = s.x; oy = s.y; d = cx(s.c).getImageData(0, 0, W, Hh).data; x -= ox; y -= oy; if (x < 0 || y < 0 || x >= W || y >= Hh) return; }
  const m = floodMask(d, W, Hh, x, y, S.opt.wandTol, S.opt.contig);
  const c = mk(doc.w, doc.h), id = new ImageData(W, Hh); const o = id.data;
  for (let i = 0; i < m.length; i++) if (m[i]) { o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = o[i * 4 + 3] = 255; }
  const t = mk(W, Hh); cx(t).putImageData(id, 0, 0); cx(c).drawImage(t, ox, oy);
  combine(doc, c, mode);
}
export function floodMask(d, W, H, x, y, tol, contig) {
  const i0 = (y * W + x) * 4, r = d[i0], g = d[i0 + 1], b = d[i0 + 2], a = d[i0 + 3], t2 = tol * tol * 3;
  const near = (i) => { const dr = d[i] - r, dg = d[i + 1] - g, db = d[i + 2] - b, da = d[i + 3] - a; return dr * dr + dg * dg + db * db + da * da <= t2; };
  const m = new Uint8Array(W * H);
  if (!contig) { for (let i = 0; i < W * H; i++) if (near(i * 4)) m[i] = 1; return m; }
  const st = [y * W + x]; m[y * W + x] = 1;
  while (st.length) { const p = st.pop(), px = p % W, py = (p / W) | 0; const nb = [px > 0 ? p - 1 : -1, px < W - 1 ? p + 1 : -1, py > 0 ? p - W : -1, py < H - 1 ? p + W : -1]; for (const q of nb) if (q >= 0 && !m[q] && near(q * 4)) { m[q] = 1; st.push(q); } }
  return m;
}
// Outline pixels of the selection in screen space for marching ants
export function selEdges(doc, W, Hh, T) {
  if (!doc.sel) return null;
  const c = mk(W, Hh), g = cx(c); g.setTransform(T.z, 0, 0, T.z, T.ox, T.oy); g.imageSmoothingEnabled = false; g.drawImage(doc.sel, 0, 0);
  const d = g.getImageData(0, 0, W, Hh).data, pts = [];
  for (let y = 1; y < Hh - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (d[i * 4 + 3] < 128) continue; if (d[(i - 1) * 4 + 3] < 128 || d[(i + 1) * 4 + 3] < 128 || d[(i - W) * 4 + 3] < 128 || d[(i + W) * 4 + 3] < 128) pts.push(x, y); }
  return { c, pts };
}
export function selBounds(doc) {
  if (!doc.sel) return null; const s = 4, w = Math.ceil(doc.w / s), h = Math.ceil(doc.h / s), c = mk(w, h), g = cx(c); g.drawImage(doc.sel, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null; return { x: Math.max(0, x0 * s - s), y: Math.max(0, y0 * s - s), w: Math.min(doc.w, (x1 + 2) * s) - Math.max(0, x0 * s - s), h: Math.min(doc.h, (y1 + 2) * s) - Math.max(0, y0 * s - s) };
}
export { cloneC };
