// Pigment core: document, layers, rendering and the edit history (ink line + versions).
import { applyAdjust, adjustNeutral } from './adjust.js';

export const BLENDS = [['source-over', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'], ['lighten', 'Lighten'], ['color-dodge', 'Colour dodge'], ['color-burn', 'Colour burn'], ['hard-light', 'Hard light'], ['soft-light', 'Soft light'], ['difference', 'Difference'], ['exclusion', 'Exclusion'], ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Colour'], ['luminosity', 'Luminosity']];
// Category colours for the ink line
export const CAT = { file: '#8B8996', retouch: '#FF8A3D', select: '#6C7DFF', colour: '#FF6B95', light: '#FFD166', type: '#54D1C0', paint: '#F08A4B', layer: '#B48CFF' };

let uid = 1;
export const nid = () => uid++;
export function bumpId(n) { if (n >= uid) uid = n + 1; }
export function mk(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
export function cx(c) { return c.getContext('2d', { willReadFrequently: false }); }
export function cloneC(c) { const d = mk(c.width, c.height); cx(d).drawImage(c, 0, 0); return d; }
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export function rectU(a, b) { if (!a) return b; if (!b) return a; const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; }
export function rectI(r, w, h) { const x = clamp(Math.floor(r.x), 0, w), y = clamp(Math.floor(r.y), 0, h); return { x, y, w: clamp(Math.ceil(r.x + r.w), 0, w) - x, h: clamp(Math.ceil(r.y + r.h), 0, h) - y }; }

export function defaultText() { return { str: 'Your text', font: 'Inter', size: 120, weight: 800, italic: false, color: '#ffffff', lh: 1.0, ls: 0, align: 'left' }; }
export function defaultFx() { return { shadow: { on: false, color: '#2a0c26', op: 0.35, dist: 12, angle: 120, blur: 30 }, glow: { on: false, color: '#ffb070', op: 0.6, blur: 34 }, stroke: { on: false, color: '#000000', size: 4 }, overlay: { on: false, color: '#fff4e4', op: 1 } }; }

export class Doc {
  constructor(w, h, name = 'Untitled') {
    this.w = w; this.h = h; this.name = name; this.layers = []; this.px = {}; this.mk = {};
    this.sel = null; this.selVer = 0; this.ver = 0; this.path = null; this.saved = true;
    this.activeId = null; this.textCache = {};
    this.hist = new History(this);
  }
  get active() { return this.layers.find((l) => l.id === this.activeId) || null; }
  layer(id) { return this.layers.find((l) => l.id === id); }
  meta() { return { w: this.w, h: this.h, active: this.activeId, layers: this.layers.map((l) => structuredClone(l)), px: { ...this.px }, mk: { ...this.mk } }; }
  setMeta(m) { this.w = m.w; this.h = m.h; this.activeId = m.active; this.layers = m.layers.map((l) => structuredClone(l)); this.px = { ...m.px }; this.mk = { ...m.mk }; this.textCache = {}; this.touch(); }
  touch() { this.ver++; this.saved = false; }
  addPixel(name, canvas, x = 0, y = 0, at) {
    const id = nid(); const L = { id, name, type: 'pixel', vis: true, op: 1, blend: 'source-over', x, y, lock: false, mask: false, maskOn: true, mx: 0, my: 0, fx: defaultFx() };
    this.px[id] = canvas || mk(this.w, this.h); this.insert(L, at); return L;
  }
  addText(t, x, y, at) {
    const id = nid(); const L = { id, name: (t.str || 'Text').split('\n')[0].slice(0, 28), type: 'text', vis: true, op: 1, blend: 'source-over', x, y, lock: false, mask: false, maskOn: true, mx: 0, my: 0, text: t, fx: defaultFx() };
    this.insert(L, at); return L;
  }
  addAdjust(kind, params, at) {
    const id = nid(); const names = { light: 'Light and colour', curves: 'Curves', hue: 'Hue and saturation', look: 'Look' };
    const L = { id, name: names[kind] || 'Adjustment', type: 'adjust', vis: true, op: 1, blend: 'source-over', x: 0, y: 0, lock: false, mask: false, maskOn: true, mx: 0, my: 0, adj: Object.assign(adjustNeutral(), params || {}) };
    this.insert(L, at); return L;
  }
  insert(L, at) { const i = at ?? (this.active ? this.layers.indexOf(this.active) + 1 : this.layers.length); this.layers.splice(i, 0, L); this.activeId = L.id; this.touch(); }
  // pixel source of a layer in doc coordinates
  source(L) {
    if (L.type === 'pixel') return { c: this.px[L.id], x: L.x, y: L.y };
    if (L.type === 'text') return textSource(this, L);
    return null;
  }
  bounds(L) { const s = this.source(L); return s ? { x: s.x, y: s.y, w: s.c.width, h: s.c.height } : { x: 0, y: 0, w: this.w, h: this.h }; }
}

// ---------- text ----------
export function fontStr(t, scale = 1) { return `${t.italic ? 'italic ' : ''}${t.weight} ${t.size * scale}px "${t.font}", Inter, system-ui, sans-serif`; }
export function textSource(doc, L) {
  const t = L.text, key = JSON.stringify(t);
  let e = doc.textCache[L.id];
  if (!e || e.key !== key) {
    const m = cx(mk(1, 1)); m.font = fontStr(t); if ('letterSpacing' in m) m.letterSpacing = t.ls + 'px';
    const lines = String(t.str).split('\n'), lh = t.size * t.lh;
    const ws = lines.map((s) => m.measureText(s).width); const w = Math.max(1, ...ws);
    const pad = Math.ceil(t.size * 0.35);
    const c = mk(w + pad * 2, lh * (lines.length - 1) + t.size * 1.25 + pad * 2), g = cx(c);
    g.font = fontStr(t); if ('letterSpacing' in g) g.letterSpacing = t.ls + 'px'; g.fillStyle = t.color; g.textBaseline = 'alphabetic';
    lines.forEach((s, i) => { const off = t.align === 'center' ? (w - ws[i]) / 2 : t.align === 'right' ? w - ws[i] : 0; g.fillText(s, pad + off, pad + t.size * 0.95 + i * lh); });
    e = doc.textCache[L.id] = { key, c, pad };
  }
  return { c: e.c, x: L.x - e.pad, y: L.y - e.pad };
}

// ---------- layer effects ----------
function applyFx(g, src, fx, z) {
  // g is a viewport-sized context with the layer already drawn (identity transform). Returns nothing.
  const W = g.canvas.width, H = g.canvas.height; let base = null;
  const snap = () => base || (base = cloneC(g.canvas));
  if (fx.overlay.on) { g.save(); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = fx.overlay.op; g.fillStyle = fx.overlay.color; g.fillRect(0, 0, W, H); g.restore(); }
  const below = mk(W, H), b = cx(below);
  if (fx.stroke.on) { const s = snap(), r = fx.stroke.size * z, tc = mk(W, H), t = cx(tc); const n = 16; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; t.drawImage(s, Math.cos(a) * r, Math.sin(a) * r); } t.globalCompositeOperation = 'source-in'; t.fillStyle = fx.stroke.color; t.fillRect(0, 0, W, H); b.drawImage(tc, 0, 0); }
  if (fx.glow.on) { const s = snap(); b.save(); b.shadowColor = hexA(fx.glow.color, fx.glow.op); b.shadowBlur = fx.glow.blur * z; b.drawImage(s, 0, 0); b.drawImage(s, 0, 0); b.restore(); b.save(); b.globalCompositeOperation = 'destination-out'; b.drawImage(s, 0, 0); b.restore(); if (fx.stroke.on) { /* keep stroke */ } }
  if (fx.shadow.on) { const s = snap(), a = fx.shadow.angle * Math.PI / 180, d = fx.shadow.dist * z; const sc = mk(W, H), sg = cx(sc); sg.shadowColor = hexA(fx.shadow.color, fx.shadow.op); sg.shadowBlur = fx.shadow.blur * z; sg.shadowOffsetX = -Math.cos(a) * d + 10000; sg.shadowOffsetY = Math.sin(a) * d; sg.drawImage(s, -10000, 0); b.globalCompositeOperation = 'destination-over'; b.drawImage(sc, 0, 0); b.globalCompositeOperation = 'source-over'; }
  if (fx.stroke.on || fx.glow.on || fx.shadow.on) { g.save(); g.globalCompositeOperation = 'destination-over'; g.drawImage(below, 0, 0); g.restore(); }
}
export function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
const anyFx = (fx) => fx && (fx.shadow.on || fx.glow.on || fx.stroke.on || fx.overlay.on);

// ---------- rendering ----------
// T = {z, ox, oy}: screen = doc * z + o. out = canvas of viewport size (device px).
// hooks: { live: {id, draw(g, T)} } lets tools preview strokes on the active layer.
export function composite(doc, out, T, hooks = {}) {
  const W = out.width, H = out.height, g = cx(out);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H);
  const smooth = T.z < 2;
  for (const L of doc.layers) {
    if (!L.vis || hooks.hide?.has(L.id)) continue;
    if (L.type === 'adjust') { adjustView(doc, L, out, T); continue; }
    const s = doc.source(L); if (!s) continue;
    const live = hooks.live && hooks.live.id === L.id ? hooks.live : null;
    const masked = L.mask && L.maskOn && doc.mk[L.id];
    if (!masked && !live && !anyFx(L.fx)) {
      g.setTransform(T.z, 0, 0, T.z, T.ox, T.oy); g.imageSmoothingEnabled = smooth; g.globalAlpha = L.op; g.globalCompositeOperation = L.blend;
      g.drawImage(s.c, s.x, s.y); continue;
    }
    const tc = tmp(W, H, 0), t = cx(tc); t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'source-over'; t.globalAlpha = 1; t.clearRect(0, 0, W, H);
    t.setTransform(T.z, 0, 0, T.z, T.ox, T.oy); t.imageSmoothingEnabled = smooth;
    if (live && live.replace) live.draw(t, T, s); else { t.drawImage(s.c, s.x, s.y); if (live) live.draw(t, T, s); }
    if (masked) { t.globalCompositeOperation = 'destination-in'; t.drawImage(doc.mk[L.id], L.mx, L.my); t.globalCompositeOperation = 'source-over'; }
    t.setTransform(1, 0, 0, 1, 0, 0);
    if (anyFx(L.fx)) applyFx(t, s, L.fx, T.z);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = L.op; g.globalCompositeOperation = L.blend; g.drawImage(tc, 0, 0);
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.setTransform(1, 0, 0, 1, 0, 0);
}
const tmps = [];
function tmp(W, H, i) { let c = tmps[i]; if (!c) c = tmps[i] = mk(W, H); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } return c; }

function adjustView(doc, L, out, T) {
  const W = out.width, H = out.height, g = cx(out);
  // clip to document area
  const x0 = clamp(Math.floor(T.ox), 0, W), y0 = clamp(Math.floor(T.oy), 0, H), x1 = clamp(Math.ceil(T.ox + doc.w * T.z), 0, W), y1 = clamp(Math.ceil(T.oy + doc.h * T.z), 0, H);
  if (x1 <= x0 || y1 <= y0) return;
  const id = g.getImageData(x0, y0, x1 - x0, y1 - y0);
  let orig = null, mask = null;
  const masked = L.mask && L.maskOn && doc.mk[L.id];
  if (masked || L.op < 1) orig = new Uint8ClampedArray(id.data);
  if (masked) { const mc = tmp(W, H, 1), m = cx(mc); m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, W, H); m.setTransform(T.z, 0, 0, T.z, T.ox, T.oy); m.drawImage(doc.mk[L.id], L.mx, L.my); m.setTransform(1, 0, 0, 1, 0, 0); mask = m.getImageData(x0, y0, x1 - x0, y1 - y0).data; }
  applyAdjust(id.data, L.adj);
  if (orig) { const d = id.data, op = L.op; for (let i = 0; i < d.length; i += 4) { const k = (mask ? mask[i + 3] / 255 : 1) * op; if (k >= 1) continue; d[i] = orig[i] + (d[i] - orig[i]) * k; d[i + 1] = orig[i + 1] + (d[i + 1] - orig[i + 1]) * k; d[i + 2] = orig[i + 2] + (d[i + 2] - orig[i + 2]) * k; d[i + 3] = orig[i + 3]; } }
  g.putImageData(id, x0, y0);
}

export function flatten(doc, scale = 1) { const c = mk(doc.w * scale, doc.h * scale); composite(doc, c, { z: scale, ox: 0, oy: 0 }); return c; }

// ---------- history: a tree of edits ----------
// Each node: {id, parent, kids, label, cat, patches:[{id, mask, x,y, before, after}] , metaBefore, metaAfter, t}
// patch before/after are ImageData (rect) or {canvas} for whole replacement.
export class History {
  constructor(doc) { this.doc = doc; this.nodes = new Map(); this.root = { id: 0, parent: null, kids: [], label: 'Opened', cat: 'file', patches: [], t: Date.now() }; this.nodes.set(0, this.root); this.cur = this.root; this.n = 1; this.listeners = []; this.lastKid = new Map(); }
  on(f) { this.listeners.push(f); }
  emit() { this.listeners.forEach((f) => f()); }
  // Record an edit. fn performs the change. opts.layers: ids whose pixels change (whole canvases snapshotted lazily via begin/endPixels)
  push(label, cat, patches, metaBefore, metaAfter) {
    const n = { id: this.n++, parent: this.cur, kids: [], label, cat, patches: patches || [], metaBefore, metaAfter, t: Date.now() };
    this.cur.kids.push(n); this.lastKid.set(this.cur.id, n); this.nodes.set(n.id, n); this.cur = n; this.doc.touch(); this.emit(); return n;
  }
  // convenience: structural change
  meta(label, cat, fn) { const b = this.doc.meta(); fn(); const a = this.doc.meta(); this.push(label, cat, [], b, a); }
  apply(n, dir) {
    const d = this.doc;
    if (dir < 0) { for (let i = n.patches.length - 1; i >= 0; i--) putPatch(d, n.patches[i], 'before'); if (n.metaBefore) d.setMeta(n.metaBefore); }
    else { if (n.metaAfter) d.setMeta(n.metaAfter); for (const p of n.patches) putPatch(d, p, 'after'); }
    d.touch();
  }
  path(n) { const p = []; while (n) { p.unshift(n); n = n.parent; } return p; }
  goto(target) {
    if (target === this.cur) return;
    const a = this.path(this.cur), b = this.path(target); let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
    for (let k = a.length - 1; k >= i; k--) this.apply(a[k], -1);
    for (let k = i; k < b.length; k++) { this.apply(b[k], 1); if (b[k].parent) this.lastKid.set(b[k].parent.id, b[k]); }
    this.cur = target; this.emit();
  }
  undo() { if (this.cur.parent) this.goto(this.cur.parent); }
  redo() { const k = this.lastKid.get(this.cur.id) || this.cur.kids[this.cur.kids.length - 1]; if (k) this.goto(k); }
  // the visible line: root -> cur -> following last-visited children
  line() { const p = this.path(this.cur); let n = this.cur; for (;;) { const k = this.lastKid.get(n.id) || n.kids[n.kids.length - 1]; if (!k) break; p.push(k); n = k; } return p; }
  branches() { let c = 0; for (const n of this.nodes.values()) if (n.kids.length > 1) c += n.kids.length - 1; return c + 1; }
  reset(label = 'Opened') { this.nodes = new Map(); this.root = { id: 0, parent: null, kids: [], label, cat: 'file', patches: [], t: Date.now() }; this.nodes.set(0, this.root); this.cur = this.root; this.n = 1; this.lastKid = new Map(); this.emit(); }
}
function putPatch(d, p, k) {
  const store = p.mask ? d.mk : d.px; const v = p[k];
  if (v && v.canvas) { store[p.id] = v.canvas; return; }
  if (v === null) { delete store[p.id]; return; }
  const c = store[p.id]; if (!c) return; cx(c).putImageData(v, p.x, p.y);
}
// Pixel edit helper: call begin(ids) before mutating canvases, end() after; it records rect patches.
export class PixelEdit {
  constructor(doc, ids, mask = false) { this.doc = doc; this.mask = mask; this.ids = ids; this.snap = {}; const st = mask ? doc.mk : doc.px; for (const id of ids) this.snap[id] = st[id] ? cloneC(st[id]) : null; this.dirty = {}; }
  mark(id, r) { this.dirty[id] = rectU(this.dirty[id], r); }
  patches() {
    const st = this.mask ? this.doc.mk : this.doc.px, out = [];
    for (const id of this.ids) {
      const now = st[id], was = this.snap[id];
      if (!was || !now || was.width !== now.width || was.height !== now.height) { out.push({ id, mask: this.mask, before: was ? { canvas: was } : null, after: now ? { canvas: cloneC(now) } : null }); continue; }
      const r0 = this.dirty[id]; if (!r0) continue; const r = rectI(r0, now.width, now.height); if (r.w <= 0 || r.h <= 0) continue;
      out.push({ id, mask: this.mask, x: r.x, y: r.y, before: cx(was).getImageData(r.x, r.y, r.w, r.h), after: cx(now).getImageData(r.x, r.y, r.w, r.h) });
    }
    return out;
  }
  commit(label, cat, metaBefore, metaAfter) { const p = this.patches(); if (!p.length && !metaAfter) return null; return this.doc.hist.push(label, cat, p, metaBefore, metaAfter); }
}
// Replace whole canvases in one step (filters, transforms, resize)
export function replaceCanvases(doc, label, cat, changes, mask = false, metaFn) {
  const st = mask ? doc.mk : doc.px; const mb = metaFn ? doc.meta() : undefined;
  const patches = changes.map(([id, c]) => { const p = { id, mask, before: st[id] ? { canvas: st[id] } : null, after: { canvas: c } }; st[id] = c; return p; });
  if (metaFn) metaFn(); const ma = metaFn ? doc.meta() : undefined;
  doc.touch(); return doc.hist.push(label, cat, patches, mb, ma);
}
