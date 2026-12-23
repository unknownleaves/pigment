// Files: open and save .pigment projects, images, Photoshop (PSD) and TIFF; platform bridges.
import { Doc, mk, cx, flatten, bumpId, defaultFx, nid, textSource } from './core.js';
import { adjustNeutral } from './adjust.js';
import { S } from './state.js';

export const NATIVE = window.pigmentNative || null;
export const CAP = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() ? window.Capacitor : null;
S.platform = NATIVE ? 'desktop' : CAP ? 'android' : 'web';

const toBlob = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));
const blobBuf = (b) => b.arrayBuffer();
const extOf = (n) => (n.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
export const baseName = (n) => n.replace(/\.[^.]+$/, '');

// ---------- .pigment ----------
const MAGIC = 'PIGMENT1';
export async function savePigment(doc) {
  const blobs = []; const add = async (c) => { if (!c) return -1; blobs.push(new Uint8Array(await blobBuf(await toBlob(c, 'image/png')))); return blobs.length - 1; };
  const layers = [];
  for (const L of doc.layers) { const o = structuredClone(L); o.px = L.type === 'pixel' ? await add(doc.px[L.id]) : -1; o.mkb = doc.mk[L.id] ? await add(doc.mk[L.id]) : -1; layers.push(o); }
  const th = flatten(doc, Math.min(1, 480 / Math.max(doc.w, doc.h))); const thumb = await add(th);
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, app: 'Pigment', w: doc.w, h: doc.h, name: doc.name, active: doc.activeId, layers, thumb, sizes: blobs.map((b) => b.length) }));
  let total = 8 + 4 + json.length; for (const b of blobs) total += b.length;
  const out = new Uint8Array(total); out.set(new TextEncoder().encode(MAGIC), 0); new DataView(out.buffer).setUint32(8, json.length, true); out.set(json, 12); let o = 12 + json.length; for (const b of blobs) { out.set(b, o); o += b.length; }
  return out.buffer;
}
async function imgFromBytes(u8) { const bmp = await createImageBitmap(new Blob([u8])); const c = mk(bmp.width, bmp.height); cx(c).drawImage(bmp, 0, 0); bmp.close?.(); return c; }
export async function loadPigment(buf, name) {
  const u8 = new Uint8Array(buf); if (new TextDecoder().decode(u8.slice(0, 8)) !== MAGIC) throw new Error('This is not a Pigment file.');
  const n = new DataView(buf).getUint32(8, true), meta = JSON.parse(new TextDecoder().decode(u8.slice(12, 12 + n)));
  const blobs = []; let o = 12 + n; for (const s of meta.sizes) { blobs.push(u8.slice(o, o + s)); o += s; }
  const doc = new Doc(meta.w, meta.h, meta.name || baseName(name || 'Untitled'));
  for (const L of meta.layers) { bumpId(L.id); const pxi = L.px, mki = L.mkb; delete L.px; delete L.mkb; if (!L.fx && L.type !== 'adjust') L.fx = defaultFx(); if (L.type === 'adjust') L.adj = Object.assign(adjustNeutral(), L.adj); doc.layers.push(L); if (pxi >= 0) doc.px[L.id] = await imgFromBytes(blobs[pxi]); if (mki >= 0) doc.mk[L.id] = await imgFromBytes(blobs[mki]); }
  doc.activeId = meta.active ?? doc.layers[doc.layers.length - 1]?.id; return doc;
}
export async function pigmentThumb(buf) { try { const u8 = new Uint8Array(buf); const n = new DataView(buf).getUint32(8, true), meta = JSON.parse(new TextDecoder().decode(u8.slice(12, 12 + n))); let o = 12 + n; for (let i = 0; i < meta.thumb; i++) o += meta.sizes[i]; return URL.createObjectURL(new Blob([u8.slice(o, o + meta.sizes[meta.thumb])], { type: 'image/png' })); } catch { return null; } }

// ---------- images ----------
export async function decodeImage(buf, name) {
  const e = extOf(name);
  if (e === 'tif' || e === 'tiff') { const U = window.UTIF; const ifds = U.decode(buf); U.decodeImage(buf, ifds[0]); const rgba = U.toRGBA8(ifds[0]); const c = mk(ifds[0].width, ifds[0].height); cx(c).putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length), c.width, c.height), 0, 0); return c; }
  const bmp = await createImageBitmap(new Blob([buf]), { imageOrientation: 'from-image', colorSpaceConversion: 'default' });
  const c = mk(bmp.width, bmp.height); cx(c).drawImage(bmp, 0, 0); bmp.close?.(); return c;
}
export async function docFromImage(buf, name) { const c = await decodeImage(buf, name); const doc = new Doc(c.width, c.height, baseName(name)); const L = doc.addPixel('Photo', c); return doc; }

// ---------- Photoshop ----------
const BM = { normal: 'source-over', multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken', lighten: 'lighten', 'color dodge': 'color-dodge', 'color burn': 'color-burn', 'hard light': 'hard-light', 'soft light': 'soft-light', difference: 'difference', exclusion: 'exclusion', hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity', 'linear dodge': 'lighter', 'pass through': 'source-over' };
const BMR = Object.fromEntries(Object.entries(BM).map(([a, b]) => [b, a]));
function mapAdjust(a) {
  const p = {};
  switch (a.type) {
    case 'brightness/contrast': p.exposure = (a.brightness || 0) / 100; p.contrast = (a.contrast || 0) * 0.8; return ['Brightness and contrast', p];
    case 'exposure': p.exposure = a.exposure || 0; return ['Exposure', p];
    case 'vibrance': p.vibrance = a.vibrance || 0; p.saturation = a.saturation || 0; return ['Vibrance', p];
    case 'hue/saturation': { const m = a.master || {}; p.hue = m.hue || 0; p.saturation = m.saturation || 0; p.exposure = (m.lightness || 0) / 100; return ['Hue and saturation', p]; }
    case 'black & white': p.bw = true; return ['Black and white', p];
    case 'curves': { const rgb = (a.rgb || a.composite || []).map((q) => [q.input, q.output]); if (rgb.length >= 2) p.curve = rgb; const ch = (k) => (a[k] || []).map((q) => [q.input, q.output]); if (ch('red').length >= 2) p.curveR = ch('red'); if (ch('green').length >= 2) p.curveG = ch('green'); if (ch('blue').length >= 2) p.curveB = ch('blue'); return ['Curves', p]; }
    case 'levels': { const r = a.rgb || {}; const lo = r.shadowInput ?? 0, hi = r.highlightInput ?? 255; p.curve = [[lo, r.shadowOutput ?? 0], [hi, r.highlightOutput ?? 255]]; return ['Levels', p]; }
  }
  return null;
}
export async function docFromPSD(buf, name) {
  const psd = window.agPsd.readPsd(buf, { skipThumbnail: true, useImageData: false });
  const doc = new Doc(psd.width, psd.height, baseName(name)); const rep = { pixel: 0, masks: 0, groups: 0, text: 0, adjust: 0, skippedAdjust: [], smart: 0, effects: 0, total: 0 };
  const walk = (list, hidden, op) => {
    for (const l of list || []) {
      rep.total++;
      if (l.children) { rep.groups++; walk(l.children, hidden || l.hidden, op * (l.opacity ?? 1)); continue; }
      const base = { vis: !(hidden || l.hidden), op: op * (l.opacity ?? 1), blend: BM[l.blendMode] || 'source-over' };
      if (l.adjustment) { const m = mapAdjust(l.adjustment); if (!m) { rep.skippedAdjust.push(l.name || l.adjustment.type); continue; } rep.adjust++; const L = doc.addAdjust('light', m[1], doc.layers.length); L.name = l.name || m[0]; Object.assign(L, base); addMask(L, l); continue; }
      if (!l.canvas) continue;
      if (l.text) rep.text++; else if (l.placedLayer) rep.smart++; else rep.pixel++;
      if (l.effects) rep.effects++;
      const L = doc.addPixel(l.name || 'Layer', l.canvas, l.left || 0, l.top || 0, doc.layers.length); Object.assign(L, base); addMask(L, l);
    }
  };
  const addMask = (L, l) => { if (l.mask && l.mask.canvas && !l.mask.disabled) { rep.masks++; const mc = mk(l.mask.canvas.width, l.mask.canvas.height), g = cx(mc); const id = cx(l.mask.canvas).getImageData(0, 0, mc.width, mc.height); for (let i = 0; i < id.data.length; i += 4) { id.data[i + 3] = id.data[i]; id.data[i] = id.data[i + 1] = id.data[i + 2] = 255; } g.putImageData(id, 0, 0); const full = mk(doc.w, doc.h), fg = cx(full); if ((l.mask.defaultColor ?? 0) > 127) { fg.fillStyle = '#fff'; fg.fillRect(0, 0, doc.w, doc.h); fg.clearRect(l.mask.left || 0, l.mask.top || 0, mc.width, mc.height); } fg.drawImage(mc, l.mask.left || 0, l.mask.top || 0); doc.mk[L.id] = full; L.mask = true; L.mx = 0; L.my = 0; } };
  walk(psd.children, false, 1);
  if (!doc.layers.length && psd.canvas) { doc.addPixel('Background', psd.canvas); rep.pixel++; }
  doc.activeId = doc.layers[doc.layers.length - 1]?.id; return { doc, rep };
}
export function savePSD(doc) {
  const children = [];
  for (const L of doc.layers) {
    if (L.type === 'adjust') continue;
    const s = doc.source(L); const o = { name: L.name, canvas: s.c, left: Math.round(s.x), top: Math.round(s.y), opacity: L.op, hidden: !L.vis, blendMode: BMR[L.blend] || 'normal' };
    if (L.mask && doc.mk[L.id]) { const m = doc.mk[L.id], c = mk(m.width, m.height), g = cx(c); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.drawImage(m, 0, 0); o.mask = { canvas: c, left: L.mx, top: L.my, defaultColor: 0 }; }
    children.push(o);
  }
  return window.agPsd.writePsd({ width: doc.w, height: doc.h, children, canvas: flatten(doc) }, { generateThumbnail: true });
}
export async function exportImage(doc, fmt, quality, scale = 1) {
  const c = flatten(doc, scale);
  if (fmt === 'jpg') { const w = mk(c.width, c.height), g = cx(w); g.fillStyle = '#fff'; g.fillRect(0, 0, w.width, w.height); g.drawImage(c, 0, 0); return blobBuf(await toBlob(w, 'image/jpeg', quality)); }
  if (fmt === 'webp') return blobBuf(await toBlob(c, 'image/webp', quality));
  if (fmt === 'tiff') { const d = cx(c).getImageData(0, 0, c.width, c.height).data; return window.UTIF.encodeImage(d.buffer, c.width, c.height); }
  if (fmt === 'psd') return savePSD(doc);
  return blobBuf(await toBlob(c, 'image/png'));
}
export async function openAny(buf, name) {
  const e = extOf(name);
  if (e === 'pigment') return { doc: await loadPigment(buf, name) };
  if (e === 'psd' || e === 'psb') return docFromPSD(buf, name);
  return { doc: await docFromImage(buf, name) };
}
export const OPEN_EXT = ['pigment', 'psd', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'tif', 'tiff', 'ico', 'svg'];

// ---------- local project store (Android and browser) ----------
function db() { return new Promise((res, rej) => { const r = indexedDB.open('pigment', 1); r.onupgradeneeded = () => r.result.createObjectStore('projects', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
export async function storePut(rec) { const d = await db(); return new Promise((res) => { const t = d.transaction('projects', 'readwrite'); t.objectStore('projects').put(rec); t.oncomplete = () => res(); }); }
export async function storeAll() { const d = await db(); return new Promise((res) => { const q = d.transaction('projects').objectStore('projects').getAll(); q.onsuccess = () => res(q.result.sort((a, b) => b.time - a.time)); q.onerror = () => res([]); }); }
export async function storeDel(id) { const d = await db(); return new Promise((res) => { const t = d.transaction('projects', 'readwrite'); t.objectStore('projects').delete(id); t.oncomplete = () => res(); }); }

// ---------- saving files to the device ----------
const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
export async function saveBytes(buf, name, kind = 'export') {
  if (NATIVE) { const p = await NATIVE.saveDialog(name); if (!p) return null; await NATIVE.writeFile(p, buf); return p; }
  if (CAP) {
    const FS = CAP.Plugins.Filesystem; const path = 'Pigment/' + name;
    try { await FS.writeFile({ path, data: b64(buf), directory: 'DOCUMENTS', recursive: true }); } catch (e) { await FS.writeFile({ path, data: b64(buf), directory: 'DATA', recursive: true }); return 'app storage/' + path; }
    return 'Documents/' + path;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf])); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return name;
}
export async function shareBytes(buf, name) {
  if (CAP) { const FS = CAP.Plugins.Filesystem; const r = await FS.writeFile({ path: name, data: b64(buf), directory: 'CACHE' }); await CAP.Plugins.Share.share({ title: name, files: [r.uri] }); return true; }
  if (navigator.canShare) { const f = new File([buf], name); if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return true; } }
  return false;
}
export { textSource, nid };
