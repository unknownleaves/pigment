// Every tool: pointer handling, live preview and committing to history.
import { S, H } from './state.js';
import { mk, cx, cloneC, clamp, PixelEdit, replaceCanvases, rectU, CAT, defaultText, flatten, hexA } from './core.js';
import { selShape, wand, floodMask, selFromCanvas } from './select.js';

export const TOOLS = [
  ['move', 'Move', 'V', 'move'], ['marquee', 'Marquee', 'M', 'marquee'], ['lasso', 'Lasso', 'L', 'lasso'], ['wand', 'Magic wand', 'W', 'wand2'],
  ['subject', 'Select subject', '', 'subject'], ['crop', 'Crop', 'C', 'crop'], ['remove', 'Remove object', 'R', 'wand'], ['heal', 'Spot heal', 'J', 'heal'],
  ['clone', 'Clone', 'S', 'clone'], ['brush', 'Brush', 'B', 'brush'], ['erase', 'Eraser', 'E', 'erase'], ['grad', 'Gradient and fill', 'G', 'grad'],
  ['dodge', 'Dodge and burn', 'O', 'dodge'], ['liquify', 'Liquify', 'Q', 'liquify'], ['text', 'Text', 'T', 'text'], ['shape', 'Shape', 'U', 'shape'],
  ['pick', 'Eyedropper', 'I', 'pick'], ['hand', 'Pan', 'H', 'hand'],
];
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const lum = (hex) => { const [r, g, b] = rgb(hex); return 0.3 * r + 0.59 * g + 0.11 * b; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const PRESETS = { soft: ['Soft round', 0.0, 1, 0.1], hard: ['Hard round', 0.92, 1, 0.08], ink: ['Ink', 0.97, 1, 0.04], pencil: ['Pencil', 1, 1, 0.05], air: ['Airbrush', 0, 0.12, 0.05], bristle: ['Dry bristle', 0.5, 0.9, 0.06], marker: ['Marker', 0.85, 0.35, 0.05] };

// ---------- brush stamps ----------
const stampCache = new Map();
function stamp(size, hard, color, kind) {
  size = Math.max(1, size); const key = [Math.round(size * 2), hard, color, kind].join('|'); let c = stampCache.get(key); if (c) return c;
  const d = Math.ceil(size) + 2, r = size / 2; c = mk(d, d); const g = cx(c); const [R, G, B] = rgb(color);
  if (kind === 'bristle') { let s = Math.round(size * 7); const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < size * 2.2; i++) { const a = rnd() * 6.283, q = Math.sqrt(rnd()) * r * 0.9; g.fillStyle = `rgba(${R},${G},${B},${0.25 + rnd() * 0.6})`; g.beginPath(); g.arc(d / 2 + Math.cos(a) * q, d / 2 + Math.sin(a) * q, Math.max(0.6, size * 0.05 * (0.5 + rnd())), 0, 6.283); g.fill(); } }
  else { const gr = g.createRadialGradient(d / 2, d / 2, 0, d / 2, d / 2, r); const h = Math.min(0.99, hard); gr.addColorStop(0, `rgba(${R},${G},${B},1)`); gr.addColorStop(h, `rgba(${R},${G},${B},1)`); if (h < 0.99) gr.addColorStop(h + (1 - h) * 0.5, `rgba(${R},${G},${B},0.5)`); gr.addColorStop(1, `rgba(${R},${G},${B},0)`); g.fillStyle = gr; g.beginPath(); g.arc(d / 2, d / 2, r, 0, 6.2832); g.fill(); }
  if (stampCache.size > 60) stampCache.clear(); stampCache.set(key, c); return c;
}
// Paper grain for the pencil, fixed to the page: light or tilted strokes only catch the raised parts.
const papers = [];
function paper(level) { // 0 = light touch, 5 = pressed hard
  if (papers[level]) return papers[level]; const N = 256, c = mk(N, N), g = cx(c), id = g.createImageData(N, N); let sd = 4242; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const a = new Float32Array(N * N).map(rnd), b = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v += a[((y + j + N) % N) * N + (x + i + N) % N] * (i || j ? 1 : 3); b[y * N + x] = v / 11; }
  const th = 0.6 - level * 0.055; for (let i = 0; i < N * N; i++) id.data[i * 4 + 3] = clamp((b[i] - th) * 7, 0, 1) * 255;
  g.putImageData(id, 0, 0); return (papers[level] = c);
}
// Walks a stroke and calls dab(x, y, pressure) at even spacing
class Walker {
  constructor(spacing) { this.sp = spacing; this.last = null; this.rem = 0; this.q = null; }
  feed(p, dab, smooth = 0) {
    if (!this.q) { this.q = { ...p }; this.last = { ...p }; dab(p.x, p.y, p.pr, p.tl || 0); return; }
    this.q.x += (p.x - this.q.x) * (1 - smooth); this.q.y += (p.y - this.q.y) * (1 - smooth); this.q.pr = p.pr; this.q.tl = p.tl || 0;
    const a = this.last, b = this.q, L = dist(a, b), sp = Math.max(0.5, typeof this.sp === 'function' ? this.sp() : this.sp); let t = sp - this.rem;
    while (t <= L) { const k = t / L; dab(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.pr + (b.pr - a.pr) * k, b.tl || 0); t += sp; }
    this.rem = L - (t - sp); this.last = { ...b };
  }
}
function target(doc, wantMask) {
  const L = doc.active; if (!L) return null;
  if (L.type === 'adjust' || (S.opt.maskEdit && L.mask) || wantMask) {
    if (!doc.mk[L.id]) { const c = mk(doc.w, doc.h), g = cx(c); g.fillStyle = '#fff'; g.fillRect(0, 0, doc.w, doc.h); doc.mk[L.id] = c; L.mask = true; L.mx = 0; L.my = 0; }
    return { L, c: doc.mk[L.id], x: L.mx, y: L.my, mask: true };
  }
  if (L.type !== 'pixel') return { L, err: 'This is a text layer. Pick a photo or paint layer, or add a new layer.' };
  return { L, c: doc.px[L.id], x: L.x, y: L.y, mask: false };
}
function needTarget(doc, wantMask) { const t = target(doc, wantMask); if (!t) { H.toast('Add or pick a layer first.'); return null; } if (t.err) { H.toast(t.err); return null; } if (t.L.lock) { H.toast('This layer is locked.'); return null; } return t; }
function clipSel(doc, g, ox, oy) { if (doc.sel) { g.save(); g.globalCompositeOperation = 'destination-in'; g.drawImage(doc.sel, -ox, -oy); g.restore(); } }

// ---------- paint (brush, eraser, clone, mask) ----------
const paint = {
  down(p, e) {
    const doc = S.doc, B = S.brush, tool = e.penEraser ? 'erase' : S.tool; this.tool = tool;
    if (tool === 'clone' && e.altKey) { S.cloneSrc = { x: p.x, y: p.y }; H.toast('Clone source set. Now paint where you want the copy.'); return false; }
    if (tool === 'brush' && e.altKey) { pick.down(p); return false; }
    if (tool === 'clone' && !S.cloneSrc) { H.toast('Alt-click (or long-press) the spot to copy from first.'); return false; }
    const t = needTarget(doc); if (!t) return false;
    const erase = tool === 'erase' || (t.mask && lum(S.fg) < 128 && tool === 'brush');
    const color = t.mask ? '#ffffff' : S.fg;
    this.t = t; this.erase = erase; this.edit = new PixelEdit(doc, [t.L.id], t.mask);
    this.buf = mk(t.c.width, t.c.height); this.bg = cx(this.buf); this.dirty = null;
    this.kind = PRESETS[B.preset] ? B.preset : 'soft';
    const kindStamp = erase ? 'round' : this.kind === 'bristle' ? 'bristle' : this.kind === 'pencil' ? 'pencil' : 'round';
    this.color = color; this.kindStamp = kindStamp;
    if (tool === 'clone') { this.off = { x: p.x - S.cloneSrc.x, y: p.y - S.cloneSrc.y }; this.src = S.opt.cloneAll ? flatten(doc) : cloneC(t.c); this.srcIsDoc = S.opt.cloneAll; }
    this.w = new Walker(() => Math.max(1, B.size * B.spacing));
    S.live = { id: t.L.id, mask: t.mask, draw: (g, T, s) => this.preview(g, T, s) };
    if (t.mask) S.live = null;
    this.move(p); return true;
  },
  dab(x, y, pr, tl = 0) {
    const B = S.brush, t = this.t; const P = pr ?? 1;
    const lean = B.tilt ? Math.max(0, tl - 0.25) / 0.75 : 0; // 0 upright, 1 lying flat: wider and lighter, like the side of a pencil
    const size = B.size * (B.pSize ? 0.15 + 0.85 * P : 1) * (1 + lean * (this.kind === 'pencil' ? 4 : 1)), a = B.flow * (B.pOp ? P : 1) * (1 - lean * (this.kind === 'pencil' ? 0.7 : 0.2)); if (size < 0.5) return;
    const lx = x - t.x, ly = y - t.y, g = this.bg;
    if (this.tool === 'clone') {
      const d = Math.ceil(size) + 2, sc = mk(d, d), sg = cx(sc);
      const sx = x - this.off.x - (this.srcIsDoc ? 0 : t.x) - d / 2, sy = y - this.off.y - (this.srcIsDoc ? 0 : t.y) - d / 2;
      sg.drawImage(this.src, -sx, -sy); sg.globalCompositeOperation = 'destination-in'; sg.drawImage(stamp(size, B.hard, '#000000', 'round'), 0, 0);
      g.globalAlpha = a; g.drawImage(sc, lx - d / 2, ly - d / 2);
    } else if (this.kindStamp === 'pencil') {
      const st = stamp(size, 0.55, this.color, 'round'), d = st.width, x0 = Math.round(lx - d / 2), y0 = Math.round(ly - d / 2), sc = mk(d, d), sg = cx(sc);
      sg.drawImage(st, 0, 0); sg.globalCompositeOperation = 'destination-in'; const pt = sg.createPattern(paper(Math.round(clamp(P * (1 - lean * 0.6), 0, 1) * 5)), 'repeat'); pt.setTransform(new DOMMatrix().translate(-x0, -y0)); sg.fillStyle = pt; sg.fillRect(0, 0, d, d);
      g.globalAlpha = clamp(a * (0.25 + 0.5 * P), 0.02, 1); g.drawImage(sc, x0, y0);
    } else { const st = stamp(size, B.hard, this.color, this.kindStamp); g.globalAlpha = a; g.drawImage(st, lx - st.width / 2, ly - st.height / 2); }
    this.dirty = rectU(this.dirty, { x: lx - size, y: ly - size, w: size * 2, h: size * 2 });
    if (t.mask) { this.flushMask(); }
  },
  flushMask() { // masks are painted straight away
    const t = this.t, g = cx(t.c); const b = this.buf; g.save(); g.globalAlpha = S.brush.op; g.globalCompositeOperation = this.erase ? 'destination-out' : 'source-over'; clipSel(S.doc, cx(b), t.x, t.y); g.drawImage(b, 0, 0); g.restore(); this.edit.mark(t.L.id, this.dirty); this.bg.clearRect(0, 0, b.width, b.height);
  },
  move(p) { this.w.feed(p, (x, y, pr, tl) => this.dab(x, y, pr, tl), S.brush.smooth * 0.85); H.render(); },
  preview(g, T, s) {
    const t = this.t; let b = this.buf;
    if (S.doc.sel) { const c = mk(b.width, b.height), q = cx(c); q.drawImage(b, 0, 0); clipSel(S.doc, q, t.x, t.y); b = c; }
    g.save(); g.globalAlpha = S.brush.op; g.globalCompositeOperation = this.erase ? 'destination-out' : 'source-over'; g.drawImage(b, s.x, s.y); g.restore();
  },
  up() {
    const t = this.t; if (!t) return; S.live = null;
    if (!t.mask) { const g = cx(t.c); clipSel(S.doc, this.bg, t.x, t.y); g.save(); g.globalAlpha = S.brush.op; g.globalCompositeOperation = this.erase ? 'destination-out' : 'source-over'; g.drawImage(this.buf, 0, 0); g.restore(); if (this.dirty) this.edit.mark(t.L.id, this.dirty); }
    const label = { brush: t.mask ? 'Mask paint' : 'Brush', erase: 'Erase', clone: 'Clone' }[this.tool];
    this.edit.commit(label, this.tool === 'clone' ? 'retouch' : t.mask ? 'select' : 'paint');
    this.t = null; this.buf = null; H.render(); H.layers();
  },
  cursor: () => S.brush.size,
};
// ---------- eyedropper ----------
const pick = {
  down(p) { const c = flatten(S.doc, 1); const x = clamp(Math.floor(p.x), 0, S.doc.w - 1), y = clamp(Math.floor(p.y), 0, S.doc.h - 1); const d = cx(c).getImageData(x, y, 1, 1).data; if (d[3] === 0) return false; S.fg = '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join(''); H.ui(); return false; },
};
// ---------- dodge / burn ----------
const dodge = {
  down(p) { const t = needTarget(S.doc); if (!t || t.mask) { if (t?.mask) H.toast('Dodge and burn work on photo layers.'); return false; } this.t = t; this.edit = new PixelEdit(S.doc, [t.L.id]); this.w = new Walker(() => Math.max(1, S.brush.size * 0.15)); this.move(p); return true; },
  move(p) {
    const t = this.t, B = S.brush, dir = S.opt.dodgeMode === 'dodge' ? 1 : -1, k = S.opt.dodgeExp;
    this.w.feed(p, (x, y, pr) => {
      const r = B.size / 2 * (B.pSize ? 0.2 + 0.8 * (pr ?? 1) : 1), lx = Math.round(x - t.x - r), ly = Math.round(y - t.y - r), d = Math.ceil(r * 2);
      const x0 = clamp(lx, 0, t.c.width), y0 = clamp(ly, 0, t.c.height), x1 = clamp(lx + d, 0, t.c.width), y1 = clamp(ly + d, 0, t.c.height); if (x1 <= x0 || y1 <= y0) return;
      const g = cx(t.c), id = g.getImageData(x0, y0, x1 - x0, y1 - y0), D = id.data, cx0 = x - t.x, cy0 = y - t.y;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const q = Math.hypot(xx + 0.5 - cx0, yy + 0.5 - cy0) / r; if (q >= 1) continue; const f = (1 - q * q) * k * 0.25 * B.flow, i = ((yy - y0) * (x1 - x0) + xx - x0) * 4;
        for (let c = 0; c < 3; c++) { const v = D[i + c] / 255, mid = 4 * v * (1 - v); D[i + c] = 255 * (dir > 0 ? v + (1 - v) * f * (0.4 + mid) : v - v * f * (0.4 + mid)); }
      }
      g.putImageData(id, x0, y0); this.edit.mark(t.L.id, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }, 0.2); H.render();
  },
  up() { this.edit.commit(S.opt.dodgeMode === 'dodge' ? 'Dodge' : 'Burn', 'light'); H.layers(); },
  cursor: () => S.brush.size,
};
// ---------- liquify ----------
const liquify = {
  down(p) { const t = needTarget(S.doc); if (!t || t.mask) return false; this.t = t; this.edit = new PixelEdit(S.doc, [t.L.id]); this.last = p; this.move(p, true); return true; },
  move(p, first) {
    const t = this.t, r = S.brush.size / 2, mode = S.opt.liqMode, str = S.opt.liqStr; const dx = p.x - this.last.x, dy = p.y - this.last.y;
    if (mode === 'push' && (first === true || Math.hypot(dx, dy) < 0.5)) return;
    const cxp = p.x - t.x, cyp = p.y - t.y, x0 = clamp(Math.floor(cxp - r), 0, t.c.width), y0 = clamp(Math.floor(cyp - r), 0, t.c.height), x1 = clamp(Math.ceil(cxp + r), 0, t.c.width), y1 = clamp(Math.ceil(cyp + r), 0, t.c.height);
    if (x1 <= x0 || y1 <= y0) { this.last = p; return; }
    const g = cx(t.c), W = x1 - x0, Hh = y1 - y0, id = g.getImageData(x0, y0, W, Hh), S0 = new Uint8ClampedArray(id.data), D = id.data;
    const samp = (sx, sy, i) => { sx -= x0; sy -= y0; sx = clamp(sx, 0, W - 1.001); sy = clamp(sy, 0, Hh - 1.001); const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy; for (let c = 0; c < 4; c++) { const a = S0[(iy * W + ix) * 4 + c], b = S0[(iy * W + ix + 1) * 4 + c], e = S0[((iy + 1) * W + ix) * 4 + c], f = S0[((iy + 1) * W + ix + 1) * 4 + c]; D[i + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (e * (1 - fx) + f * fx) * fy; } };
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const vx = x + 0.5 - cxp, vy = y + 0.5 - cyp, q = Math.hypot(vx, vy) / r; if (q >= 1) continue; const f = (1 - q * q) ** 2, i = ((y - y0) * W + x - x0) * 4;
      let sx = x + 0.5, sy = y + 0.5;
      if (mode === 'push') { sx -= dx * f * str * 1.6; sy -= dy * f * str * 1.6; }
      else if (mode === 'swell') { const k = 1 - f * str * 0.12; sx = cxp + vx * k; sy = cyp + vy * k; }
      else if (mode === 'shrink') { const k = 1 + f * str * 0.12; sx = cxp + vx * k; sy = cyp + vy * k; }
      else if (mode === 'twirl') { const a = f * str * 0.12, c = Math.cos(a), s = Math.sin(a); sx = cxp + vx * c - vy * s; sy = cyp + vx * s + vy * c; }
      samp(sx - 0.5, sy - 0.5, i);
    }
    g.putImageData(id, x0, y0); this.edit.mark(t.L.id, { x: x0, y: y0, w: W, h: Hh }); this.last = p; H.render();
  },
  hold() { if (this.t && S.opt.liqMode !== 'push') this.move(this.last); },
  up() { this.edit.commit('Liquify', 'retouch'); H.layers(); this.t = null; },
  cursor: () => S.brush.size,
};
// ---------- remove object / spot heal ----------
let worker = null;
export function runInpaint(w, h, data, mask, seed) {
  return new Promise((res, rej) => {
    if (!worker) worker = new Worker(new URL('./inpaint.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => res(e.data.data); worker.onerror = (e) => { worker = null; rej(e); };
    worker.postMessage({ w, h, data, mask, seed }, [data.buffer]);
  });
}
// Fill the hole (a doc-sized canvas, alpha = hole) on layer t
export async function fillHole(doc, t, hole, bbox, label, seed = 1) {
  const L = t.L, c = t.c;
  let r = { x: bbox.x - t.x, y: bbox.y - t.y, w: bbox.w, h: bbox.h };
  const m = Math.max(48, Math.max(r.w, r.h) * 0.9);
  r = { x: Math.floor(clamp(r.x - m, 0, c.width)), y: Math.floor(clamp(r.y - m, 0, c.height)) }; r.w = Math.ceil(clamp(bbox.x - t.x + bbox.w + m, 0, c.width)) - r.x; r.h = Math.ceil(clamp(bbox.y - t.y + bbox.h + m, 0, c.height)) - r.y;
  if (r.w < 8 || r.h < 8) return;
  const sc = Math.min(1, Math.sqrt(1.3e6 / (r.w * r.h))), w = Math.max(8, Math.round(r.w * sc)), h = Math.max(8, Math.round(r.h * sc));
  const ic = mk(w, h), ig = cx(ic); ig.drawImage(c, r.x, r.y, r.w, r.h, 0, 0, w, h);
  const mc = mk(w, h), mg = cx(mc); mg.drawImage(hole, r.x + t.x, r.y + t.y, r.w, r.h, 0, 0, w, h);
  const md = mg.getImageData(0, 0, w, h).data, mask = new Uint8Array(w * h); let n = 0; for (let i = 0; i < w * h; i++) if (md[i * 4 + 3] > 20) { mask[i] = 1; n++; }
  if (!n) return;
  H.busy(label === 'Heal' ? 'Healing' : 'Removing');
  try {
    const out = await runInpaint(w, h, ig.getImageData(0, 0, w, h).data, mask, seed);
    const oc = mk(w, h); cx(oc).putImageData(new ImageData(out, w, h), 0, 0);
    // feathered hole mask at full size
    const fm = mk(r.w, r.h), fg = cx(fm); fg.filter = `blur(${Math.max(1, 1.5 / sc)}px)`; fg.drawImage(hole, r.x + t.x, r.y + t.y, r.w, r.h, 0, 0, r.w, r.h); fg.filter = 'none'; fg.drawImage(hole, r.x + t.x, r.y + t.y, r.w, r.h, 0, 0, r.w, r.h);
    const pc = mk(r.w, r.h), pg = cx(pc); pg.drawImage(oc, 0, 0, r.w, r.h); pg.globalCompositeOperation = 'destination-in'; pg.drawImage(fm, 0, 0);
    const edit = new PixelEdit(doc, [L.id]); cx(c).drawImage(pc, r.x, r.y); edit.mark(L.id, r); edit.commit(label, 'retouch');
  } catch (e) { H.toast('Could not fill that area: ' + (e.message || e)); }
  H.busy(false); H.render(); H.layers();
}
const heal = {
  down(p) { const t = needTarget(S.doc); if (!t || t.mask) { if (t?.mask) H.toast('Pick a photo layer.'); return false; } this.t = t; this.hole = mk(S.doc.w, S.doc.h); this.hg = cx(this.hole); this.bb = null; this.w = new Walker(2); this.move(p); return true; },
  size: () => S.tool === 'remove' ? S.opt.removeSize : S.opt.healSize,
  move(p) { const r = this.size() / 2; this.w.feed(p, (x, y) => { this.hg.fillStyle = '#fff'; this.hg.beginPath(); this.hg.arc(x, y, r, 0, 6.283); this.hg.fill(); this.bb = rectU(this.bb, { x: x - r, y: y - r, w: r * 2, h: r * 2 }); }); H.render(); },
  overlay(g, T) { if (!this.hole) return; g.save(); g.setTransform(T.z, 0, 0, T.z, T.ox, T.oy); g.globalAlpha = 0.5; const c = mk(this.hole.width, this.hole.height), q = cx(c); q.drawImage(this.hole, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#FF6B95'; q.fillRect(0, 0, c.width, c.height); g.drawImage(c, 0, 0); g.restore(); },
  async up() { const t = this.t, hole = this.hole, bb = this.bb; this.t = null; if (!bb) { this.hole = null; return; } const label = S.tool === 'remove' ? 'Remove object' : 'Heal'; S.lastRemove = { t, hole, bb, label, seed: 1 }; await fillHole(S.doc, t, hole, bb, label, 1); this.hole = null; H.render(); H.ui(); },
  cursor: () => heal.size(),
};
export async function retryRemove() { const r = S.lastRemove; if (!r) return; S.doc.hist.undo(); r.seed++; await fillHole(S.doc, r.t, r.hole, r.bb, r.label, r.seed * 7919); }
// ---------- selection tools ----------
const marquee = {
  down(p, e) { this.a = p; this.b = p; this.mode = e.shiftKey ? 'add' : e.altKey ? 'sub' : S.opt.selMode; return true; },
  move(p, e) { this.b = e.shiftKey && this.mode === 'new' ? { x: this.a.x + Math.sign(p.x - this.a.x) * Math.max(Math.abs(p.x - this.a.x), Math.abs(p.y - this.a.y)), y: this.a.y + Math.sign(p.y - this.a.y) * Math.max(Math.abs(p.x - this.a.x), Math.abs(p.y - this.a.y)) } : p; H.render(); },
  rect() { const a = this.a, b = this.b; return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }; },
  overlay(g, T) { if (!this.a) return; const r = this.rect(); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = '#fff'; g.setLineDash([5, 4]); g.lineWidth = 1.5 * S.dpr; g.beginPath(); if (S.opt.shape === 'ellipse') g.ellipse(T.ox + (r.x + r.w / 2) * T.z, T.oy + (r.y + r.h / 2) * T.z, r.w / 2 * T.z, r.h / 2 * T.z, 0, 0, 6.283); else g.rect(T.ox + r.x * T.z, T.oy + r.y * T.z, r.w * T.z, r.h * T.z); g.stroke(); g.restore(); },
  up() { const r = this.rect(); this.a = null; if (r.w < 2 || r.h < 2) { if (this.mode === 'new') { S.doc.sel = null; S.doc.selVer++; H.render(); H.ui(); } return; } selShape(S.doc, S.opt.shape, r, this.mode); },
};
const lasso = {
  down(p, e) { this.pts = [p]; this.mode = e.shiftKey ? 'add' : e.altKey ? 'sub' : S.opt.selMode; return true; },
  move(p) { const l = this.pts[this.pts.length - 1]; if (dist(l, p) * S.view.z > 2) this.pts.push(p); H.render(); },
  overlay(g, T) { if (!this.pts) return; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = '#fff'; g.lineWidth = 1.5 * S.dpr; g.setLineDash([5, 4]); g.beginPath(); this.pts.forEach((p, i) => { const x = T.ox + p.x * T.z, y = T.oy + p.y * T.z; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); g.restore(); },
  up() { const pts = this.pts; this.pts = null; if (pts.length < 3) return; selShape(S.doc, 'path', pts, this.mode); },
};
const wandT = { down(p, e) { wand(S.doc, p.x, p.y, e.shiftKey ? 'add' : e.altKey ? 'sub' : S.opt.selMode); return false; } };
// ---------- move & transform ----------
const move = {
  down(p, e) {
    const doc = S.doc; if (S.xf) return xf.down(p, e);
    if (S.opt.autoSel || e.ctrlKey || e.metaKey) { const hit = hitLayer(doc, p); if (hit) { doc.activeId = hit.id; H.layers(); } }
    const L = doc.active; if (!L || L.type === 'adjust') return false; if (L.lock) { H.toast('This layer is locked.'); return false; }
    this.L = L; this.a = p; this.x0 = L.x; this.y0 = L.y; this.mx0 = L.mx; this.my0 = L.my; this.mb = doc.meta(); return true;
  },
  move(p, e) { if (S.xf) return xf.move(p, e); const L = this.L; let dx = Math.round(p.x - this.a.x), dy = Math.round(p.y - this.a.y); if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } L.x = this.x0 + dx; L.y = this.y0 + dy; L.mx = this.mx0 + dx; L.my = this.my0 + dy; S.doc.touch(); H.render(); },
  up() { if (S.xf) return xf.up(); const L = this.L; if (!L) return; if (L.x !== this.x0 || L.y !== this.y0) S.doc.hist.push('Move ' + L.name, 'layer', [], this.mb, S.doc.meta()); this.L = null; H.layers(); },
  overlay(g, T) { if (S.xf) return xf.overlay(g, T); const L = S.doc.active; if (!L || L.type === 'adjust') return; const b = S.doc.bounds(L); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = 'rgba(255,107,149,.85)'; g.lineWidth = 1 * S.dpr; g.strokeRect(T.ox + b.x * T.z, T.oy + b.y * T.z, b.w * T.z, b.h * T.z); g.restore(); },
};
export function hitLayer(doc, p) {
  for (let i = doc.layers.length - 1; i >= 0; i--) { const L = doc.layers[i]; if (!L.vis || L.type === 'adjust') continue; const s = doc.source(L); const x = Math.floor(p.x - s.x), y = Math.floor(p.y - s.y); if (x < 0 || y < 0 || x >= s.c.width || y >= s.c.height) continue; if (cx(s.c).getImageData(x, y, 1, 1).data[3] > 20) return L; }
  return null;
}
export function startTransform() {
  const doc = S.doc, L = doc.active; if (!L || L.type === 'adjust') { H.toast('Pick a photo, paint or text layer to transform.'); return; }
  const s = doc.source(L); S.xf = { L, src: s.c, cx: s.x + s.c.width / 2, cy: s.y + s.c.height / 2, w: s.c.width, h: s.c.height, sx: 1, sy: 1, rot: 0 };
  S.live = { id: L.id, replace: true, draw: (g) => { const f = S.xf; g.save(); g.translate(f.cx, f.cy); g.rotate(f.rot); g.scale(f.sx, f.sy); g.drawImage(f.src, -f.w / 2, -f.h / 2); g.restore(); } };
  if (S.tool !== 'move') H.setTool('move'); H.render(); H.ui();
}
function xfCorners(f) { const c = Math.cos(f.rot), s = Math.sin(f.rot); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = a * f.w / 2 * f.sx, y = b * f.h / 2 * f.sy; return { x: f.cx + x * c - y * s, y: f.cy + x * s + y * c, a, b }; }); }
const xf = {
  down(p) {
    const f = S.xf, cs = xfCorners(f), tol = 12 / S.view.z;
    this.a = p; this.f0 = { ...f };
    const hit = cs.find((q) => dist(q, p) < tol); if (hit) { this.mode = 'scale'; this.h = hit; return true; }
    const near = cs.find((q) => dist(q, p) < tol * 3.5); if (near) { this.mode = 'rot'; this.a0 = Math.atan2(p.y - f.cy, p.x - f.cx); return true; }
    this.mode = 'move'; return true;
  },
  move(p, e) {
    const f = S.xf, f0 = this.f0;
    if (this.mode === 'move') { f.cx = f0.cx + p.x - this.a.x; f.cy = f0.cy + p.y - this.a.y; }
    else if (this.mode === 'rot') { let a = f0.rot + Math.atan2(p.y - f0.cy, p.x - f0.cx) - this.a0; if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); f.rot = a; }
    else { const c = Math.cos(-f0.rot), s = Math.sin(-f0.rot), vx = p.x - f0.cx, vy = p.y - f0.cy, lx = vx * c - vy * s, ly = vx * s + vy * c; let sx = Math.abs(lx) / (f0.w / 2), sy = Math.abs(ly) / (f0.h / 2); if (!e.shiftKey) { const k = Math.max(sx / Math.abs(f0.sx), sy / Math.abs(f0.sy)); sx = Math.abs(f0.sx) * k; sy = Math.abs(f0.sy) * k; } f.sx = Math.max(0.01, sx); f.sy = Math.max(0.01, sy); }
    S.doc.touch(); H.render();
  },
  up() {},
  overlay(g, T) { const cs = xfCorners(S.xf); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = '#FF6B95'; g.lineWidth = 1.5 * S.dpr; g.beginPath(); cs.forEach((q, i) => { const x = T.ox + q.x * T.z, y = T.oy + q.y * T.z; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.stroke(); g.fillStyle = '#fff'; for (const q of cs) { g.beginPath(); g.rect(T.ox + q.x * T.z - 5 * S.dpr, T.oy + q.y * T.z - 5 * S.dpr, 10 * S.dpr, 10 * S.dpr); g.fill(); g.stroke(); } g.restore(); },
};
export function commitTransform(apply = true) {
  const f = S.xf; if (!f) return; S.xf = null; S.live = null; const doc = S.doc, L = f.L;
  if (apply && (f.sx !== 1 || f.sy !== 1 || f.rot !== 0 || Math.abs(f.cx - (doc.bounds(L).x + f.w / 2)) > 0.01 || Math.abs(f.cy - (doc.bounds(L).y + f.h / 2)) > 0.01)) {
    if (L.type === 'text') { const mb = doc.meta(); const k = (f.sx + f.sy) / 2; L.text.size = Math.max(4, Math.round(L.text.size * k)); const b = doc.bounds(L); L.x += f.cx - (b.x + b.w / 2) ; L.y += f.cy - (b.y + b.h / 2); doc.textCache = {}; const nb = doc.bounds(L); L.x += f.cx - (nb.x + nb.w / 2); L.y += f.cy - (nb.y + nb.h / 2); L.x = Math.round(L.x); L.y = Math.round(L.y); doc.hist.push('Transform text', 'type', [], mb, doc.meta()); if (f.rot) H.toast('Text can be resized and moved here. Rotate it after turning it into pixels.'); }
    else {
      const cs = xfCorners(f), x0 = Math.floor(Math.min(...cs.map((q) => q.x))), y0 = Math.floor(Math.min(...cs.map((q) => q.y))), x1 = Math.ceil(Math.max(...cs.map((q) => q.x))), y1 = Math.ceil(Math.max(...cs.map((q) => q.y)));
      const c = mk(x1 - x0, y1 - y0), g = cx(c); g.imageSmoothingQuality = 'high'; g.translate(f.cx - x0, f.cy - y0); g.rotate(f.rot); g.scale(f.sx, f.sy); g.drawImage(f.src, -f.w / 2, -f.h / 2);
      replaceCanvases(doc, 'Transform ' + L.name, 'layer', [[L.id, c]], false, () => { const dx = x0 - L.x, dy = y0 - L.y; L.x = x0; L.y = y0; L.mx += dx; L.my += dy; });
    }
  }
  H.render(); H.layers(); H.ui();
}
// ---------- crop ----------
const RATIOS = { free: null, orig: 'orig', '1:1': 1, '4:5': 0.8, '3:2': 1.5, '16:9': 16 / 9, '9:16': 9 / 16 };
export { RATIOS };
const crop = {
  init() { const d = S.doc; S.crop = { x: 0, y: 0, w: d.w, h: d.h }; },
  down(p) { if (!S.crop) this.init(); const c = S.crop, tol = 14 / S.view.z; this.a = p; this.c0 = { ...c };
    const ex = [Math.abs(p.x - c.x) < tol ? -1 : Math.abs(p.x - c.x - c.w) < tol ? 1 : 0, Math.abs(p.y - c.y) < tol ? -1 : Math.abs(p.y - c.y - c.h) < tol ? 1 : 0];
    const full = c.x <= 0 && c.y <= 0 && c.w >= S.doc.w && c.h >= S.doc.h;
    this.edge = ex; this.mode = ex[0] || ex[1] ? 'edge' : (!full && p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h) ? 'move' : 'new'; if (this.mode === 'new') { S.crop = { x: p.x, y: p.y, w: 0, h: 0 }; this.c0 = { ...S.crop }; this.edge = [1, 1]; this.mode = 'edge'; } return true; },
  move(p) {
    const c0 = this.c0, dx = p.x - this.a.x, dy = p.y - this.a.y; let c = { ...c0 };
    if (this.mode === 'move') { c.x += dx; c.y += dy; if (c.w <= S.doc.w && c.h <= S.doc.h) { c.x = clamp(c.x, 0, S.doc.w - c.w); c.y = clamp(c.y, 0, S.doc.h - c.h); } }
    else { const [ex, ey] = this.edge; if (ex < 0) { c.x = c0.x + dx; c.w = c0.w - dx; } if (ex > 0) c.w = c0.w + dx; if (ey < 0) { c.y = c0.y + dy; c.h = c0.h - dy; } if (ey > 0) c.h = c0.h + dy;
      let r = RATIOS[S.opt.cropRatio]; if (r === 'orig') r = S.doc.w / S.doc.h; if (r) { if (ex && !ey) c.h = Math.abs(c.w) / r * Math.sign(c.h || 1); else c.w = Math.abs(c.h) * r * Math.sign(c.w || 1); if (ex < 0) c.x = c0.x + c0.w - c.w; if (ey < 0) c.y = c0.y + c0.h - c.h; } }
    if (c.w < 0) { c.x += c.w; c.w = -c.w; } if (c.h < 0) { c.y += c.h; c.h = -c.h; } S.crop = c; H.render();
  },
  up() { H.ui(); },
  overlay(g, T) {
    if (!S.crop) this.init(); const c = S.crop, W = g.canvas.width, Hh = g.canvas.height; const x = T.ox + c.x * T.z, y = T.oy + c.y * T.z, w = c.w * T.z, h = c.h * T.z;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = 'rgba(8,8,10,.62)'; g.beginPath(); g.rect(0, 0, W, Hh); g.rect(x, y, w, h); g.fill('evenodd');
    g.strokeStyle = '#fff'; g.lineWidth = 1.5 * S.dpr; g.strokeRect(x, y, w, h); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.beginPath(); for (let i = 1; i < 3; i++) { g.moveTo(x + w * i / 3, y); g.lineTo(x + w * i / 3, y + h); g.moveTo(x, y + h * i / 3); g.lineTo(x + w, y + h * i / 3); } g.stroke();
    g.fillStyle = '#fff'; const k = 16 * S.dpr, t = 4 * S.dpr; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const px = x + a * w, py = y + b * h; g.fillRect(px - (a ? k - t / 2 : t / 2), py - t / 2 - (b ? 0 : 0), k, t); g.fillRect(px - t / 2, py - (b ? k - t / 2 : t / 2), t, k); }
    g.restore();
  },
};
export function applyCrop() {
  const doc = S.doc, c = S.crop; if (!c) return; const r = { x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h) };
  S.crop = null; if (r.w < 2 || r.h < 2 || (r.x === 0 && r.y === 0 && r.w === doc.w && r.h === doc.h)) { H.render(); H.ui(); return; }
  doc.hist.meta('Crop', 'file', () => { doc.w = r.w; doc.h = r.h; for (const L of doc.layers) { L.x -= r.x; L.y -= r.y; L.mx -= r.x; L.my -= r.y; } });
  doc.sel = null; doc.selVer++; H.fit(); H.render(); H.ui(); H.layers();
}
// ---------- gradient / fill ----------
const grad = {
  down(p) { const t = needTarget(S.doc); if (!t) return false; if (S.opt.gradMode === 'fill') { bucket(t, p); return false; } this.t = t; this.a = p; this.b = p; return true; },
  move(p) { this.b = p; H.render(); },
  overlay(g, T) { if (!this.a) return; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = '#fff'; g.lineWidth = 2 * S.dpr; g.beginPath(); g.moveTo(T.ox + this.a.x * T.z, T.oy + this.a.y * T.z); g.lineTo(T.ox + this.b.x * T.z, T.oy + this.b.y * T.z); g.stroke(); for (const q of [this.a, this.b]) { g.beginPath(); g.arc(T.ox + q.x * T.z, T.oy + q.y * T.z, 5 * S.dpr, 0, 6.283); g.fillStyle = q === this.a ? S.fg : S.opt.gradTo === 'bg' ? S.bg : 'rgba(0,0,0,0)'; g.fill(); g.stroke(); } g.restore(); },
  up() {
    const t = this.t, a = this.a, b = this.b; this.a = null; if (!t || dist(a, b) < 2) { H.render(); return; }
    const c = mk(t.c.width, t.c.height), g = cx(c), ax = a.x - t.x, ay = a.y - t.y, bx = b.x - t.x, by = b.y - t.y;
    const gr = S.opt.gradMode === 'radial' ? g.createRadialGradient(ax, ay, 0, ax, ay, Math.hypot(bx - ax, by - ay)) : g.createLinearGradient(ax, ay, bx, by);
    const fg = t.mask ? '#ffffff' : S.fg, to = t.mask ? 'rgba(255,255,255,0)' : S.opt.gradTo === 'bg' ? S.bg : hexA(S.fg, 0);
    gr.addColorStop(0, fg); gr.addColorStop(1, to); g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height); clipSel(S.doc, g, t.x, t.y);
    const edit = new PixelEdit(S.doc, [t.L.id], t.mask); const tg = cx(t.c);
    if (t.mask) { tg.clearRect(0, 0, c.width, c.height); }
    tg.drawImage(c, 0, 0); edit.mark(t.L.id, { x: 0, y: 0, w: c.width, h: c.height }); edit.commit(t.mask ? 'Gradient mask' : 'Gradient', t.mask ? 'select' : 'paint'); H.render(); H.layers();
  },
};
function bucket(t, p) {
  const x = Math.floor(p.x - t.x), y = Math.floor(p.y - t.y); if (x < 0 || y < 0 || x >= t.c.width || y >= t.c.height) return;
  const g = cx(t.c), W = t.c.width, Hh = t.c.height, id = g.getImageData(0, 0, W, Hh), m = floodMask(id.data, W, Hh, x, y, S.opt.fillTol, true);
  const fc = mk(W, Hh), fid = new ImageData(W, Hh), [R, G, B] = rgb(t.mask ? '#ffffff' : S.fg); for (let i = 0; i < m.length; i++) if (m[i]) { fid.data[i * 4] = R; fid.data[i * 4 + 1] = G; fid.data[i * 4 + 2] = B; fid.data[i * 4 + 3] = 255; }
  cx(fc).putImageData(fid, 0, 0); clipSel(S.doc, cx(fc), t.x, t.y);
  const edit = new PixelEdit(S.doc, [t.L.id], t.mask); g.drawImage(fc, 0, 0); edit.mark(t.L.id, { x: 0, y: 0, w: W, h: Hh }); edit.commit('Fill', 'paint'); H.render(); H.layers();
}
// ---------- shapes ----------
const shape = {
  down(p) { this.a = p; this.b = p; return true; },
  move(p, e) { this.b = p; this.sq = e.shiftKey; H.render(); },
  r() { let { a, b } = this; let w = b.x - a.x, h = b.y - a.y; if (this.sq && S.opt.shapeKind !== 'line') { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; } return { x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), w: Math.abs(w), h: Math.abs(h), x2: a.x + w, y2: a.y + h }; },
  path(g, r, ox, oy) { g.beginPath(); const k = S.opt.shapeKind; if (k === 'ellipse') g.ellipse(r.x + r.w / 2 - ox, r.y + r.h / 2 - oy, r.w / 2, r.h / 2, 0, 0, 6.283); else if (k === 'line') { g.moveTo(this.a.x - ox, this.a.y - oy); g.lineTo(r.x2 - ox, r.y2 - oy); } else g.roundRect(r.x - ox, r.y - oy, r.w, r.h, Math.min(S.opt.shapeRadius, r.w / 2, r.h / 2)); },
  overlay(g, T) { if (!this.a) return; const r = this.r(); g.save(); g.setTransform(T.z, 0, 0, T.z, T.ox, T.oy); this.path(g, r, 0, 0); g.strokeStyle = '#fff'; g.lineWidth = 1.5 / T.z * S.dpr; g.setLineDash([5 / T.z, 4 / T.z]); g.stroke(); g.restore(); },
  up() {
    const r = this.r(); this.a = null; if (r.w < 2 && r.h < 2) { H.render(); return; } const doc = S.doc, sw = S.opt.shapeStroke, line = S.opt.shapeKind === 'line', pad = Math.ceil(sw + 2);
    const c = mk(r.w + pad * 2, r.h + pad * 2), g = cx(c), ox = r.x - pad, oy = r.y - pad; this.path(g, r, ox, oy);
    if (S.opt.shapeFill && !line) { g.fillStyle = S.fg; g.fill(); } else { g.strokeStyle = S.fg; g.lineWidth = sw; g.lineCap = 'round'; g.stroke(); }
    const mb = doc.meta(); doc.addPixel({ rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line' }[S.opt.shapeKind], c, Math.round(ox), Math.round(oy)); doc.hist.push('Shape', 'type', [], mb, doc.meta()); H.render(); H.layers();
  },
};
// ---------- text ----------
const text = {
  down(p) {
    const doc = S.doc; const hit = hitLayer(doc, p);
    if (hit && hit.type === 'text') { doc.activeId = hit.id; H.layers(); H.editText(hit); return false; }
    const t = Object.assign(defaultText(), S.opt.text || {}, { str: '' }); t.color = S.fg;
    if (!S.opt.text) t.size = Math.max(16, Math.round(Math.min(doc.w, doc.h) / 12));
    const mb = doc.meta(); const L = doc.addText(t, Math.round(p.x), Math.round(p.y - t.size * 0.95)); L.name = "Text"; S.textMb = mb; H.layers(); H.editText(L, true); return false;
  },
};
// ---------- pan ----------
const hand = { down(p, e) { this.s = { x: e.clientX, y: e.clientY, ox: S.view.ox, oy: S.view.oy }; return true; }, move(p, e) { S.view.ox = this.s.ox + e.clientX - this.s.x; S.view.oy = this.s.oy + e.clientY - this.s.y; H.render(); }, up() {} };
const subject = { down() { H.selectSubject(); return false; } };
export const T = { move, marquee, lasso, wand: wandT, subject, crop, remove: heal, heal, clone: paint, brush: paint, erase: paint, grad, dodge, liquify, text, shape, pick, hand };
export { paint, heal };
// Drop a half-finished action (second finger went down, or the pen took over) without touching history.
export function cancelTool(t) {
  const d = S.doc; S.live = null;
  if (t === paint || t === dodge || t === liquify) { const e = t.edit; if (e && t.t) { const st = e.mask ? d.mk : d.px; for (const id of e.ids) if (e.snap[id] && st[id]) { const g = cx(st[id]); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'copy'; g.drawImage(e.snap[id], 0, 0); g.restore(); } } t.t = null; t.buf = null; }
  else if (t === heal) { t.t = null; t.hole = null; t.bb = null; }
  else if (t === marquee || t === shape || t === grad) t.a = null;
  else if (t === lasso) t.pts = null;
  else if (t === move && !S.xf && t.L) { d.setMeta(t.mb); t.L = null; }
  d.touch(); H.render();
}
