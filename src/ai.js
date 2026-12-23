// On-device "Select subject" using open cut-out models (IS-Net / U2-Net, Apache-2.0), run with ONNX Runtime.
// The model downloads once, then is kept on this device. Pictures never leave it.
import { mk, cx } from './core.js';
const MODELS = {
  best: { url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx', size: 1024, mean: [0.5, 0.5, 0.5], std: [1, 1, 1], mb: 170, name: 'isnet-general-use' },
  fast: { url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx', size: 320, mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225], mb: 4.4, name: 'u2netp', local: './models/u2netp.onnx' },
};
export const modelInfo = (k) => MODELS[k];
let ortP = null; const sessions = {};
function loadOrt() {
  if (ortP) return ortP;
  ortP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = new URL('./vendor/ort.min.js', import.meta.url).href; s.onload = () => { const o = window.ort; o.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href; o.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1; res(o); }; s.onerror = () => rej(new Error('Could not load the AI engine')); document.head.appendChild(s); });
  return ortP;
}
function idb() { return new Promise((res, rej) => { const r = indexedDB.open('pigment-models', 1); r.onupgradeneeded = () => r.result.createObjectStore('m'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function getCached(name) { const db = await idb(); return new Promise((res) => { const q = db.transaction('m').objectStore('m').get(name); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); }
async function putCached(name, buf) { const db = await idb(); return new Promise((res) => { const t = db.transaction('m', 'readwrite'); t.objectStore('m').put(buf, name); t.oncomplete = () => res(); t.onerror = () => res(); }); }
const NAI = window.pigmentNative?.ai || null; let nativeOk = null;
async function useNative() { if (nativeOk === null) nativeOk = NAI ? await NAI.native().catch(() => false) : false; return nativeOk; }
export async function modelReady(k) { if (await useNative()) return NAI.ready(MODELS[k].name); return !!MODELS[k].local || !!(await getCached(MODELS[k].name)); }
async function download(m, onProgress) {
  if (m.local) { const r = await fetch(new URL(m.local, import.meta.url)); return r.arrayBuffer(); }
  if (window.pigmentNative?.download) return window.pigmentNative.download(m.url, onProgress);
  const r = await fetch(m.url); if (!r.ok) throw new Error('Download failed (' + r.status + ')');
  const total = +r.headers.get('content-length') || m.mb * 1048576; const reader = r.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onProgress?.(got / total); }
  const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; } return buf.buffer;
}
async function session(k, onProgress) {
  if (sessions[k]) return sessions[k]; const m = MODELS[k]; const ort = await loadOrt();
  let buf = m.local ? null : await getCached(m.name); if (!buf) { buf = await download(m, onProgress); if (!m.local) await putCached(m.name, buf); }
  const eps = navigator.gpu && !window.__forceWasm && !/Android/i.test(navigator.userAgent) ? ['webgpu', 'wasm'] : ['wasm'];
  try { sessions[k] = await ort.InferenceSession.create(new Uint8Array(buf), { executionProviders: eps }); } catch (e) { sessions[k] = await ort.InferenceSession.create(new Uint8Array(buf), { executionProviders: ['wasm'] }); }
  return sessions[k];
}
// Returns a canvas (same size as src) whose alpha is the subject mask.
export async function subjectMask(src, k = 'best', onProgress) {
  const m = MODELS[k], N = m.size; let ses = null, ort = null; if (!(await useNative())) { ses = await session(k, onProgress); ort = await loadOrt(); } const s = () => ses;
  const c = mk(N, N), g = cx(c); g.imageSmoothingQuality = 'high'; g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.drawImage(src, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data; let mx = 1; for (let i = 0; i < d.length; i += 4) mx = Math.max(mx, d[i], d[i + 1], d[i + 2]);
  const inp = new Float32Array(3 * N * N);
  for (let i = 0; i < N * N; i++) for (let ch = 0; ch < 3; ch++) inp[ch * N * N + i] = (d[i * 4 + ch] / mx - m.mean[ch]) / m.std[ch];
  let o;
  if (await useNative()) { if (!(await NAI.ready(m.name))) await NAI.download(m.name, onProgress); o = new Float32Array(await NAI.run(m.name, inp.buffer, [1, 3, N, N])); }
  else { const feeds = { [s().inputNames[0]]: new ort.Tensor('float32', inp, [1, 3, N, N]) }; const out = await s().run(feeds); o = out[s().outputNames[0]].data; }
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < N * N; i++) { if (o[i] < lo) lo = o[i]; if (o[i] > hi) hi = o[i]; }
  const id = g.createImageData(N, N); for (let i = 0; i < N * N; i++) { const v = (o[i] - lo) / Math.max(1e-6, hi - lo); id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255; id.data[i * 4 + 3] = Math.max(0, Math.min(255, (v - 0.04) / 0.92 * 255)); }
  g.putImageData(id, 0, 0);
  const r = mk(src.width, src.height), rg = cx(r); rg.imageSmoothingQuality = 'high'; rg.drawImage(c, 0, 0, src.width, src.height); return r;
}
