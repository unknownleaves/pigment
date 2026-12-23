// Colour and light math. All work in 8-bit sRGB on Uint8ClampedArray RGBA buffers.
export function adjustNeutral() {
  return { exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, temp: 0, tint: 0, vibrance: 0, saturation: 0, hue: 0, fade: 0,
    curve: [[0, 0], [255, 255]], curveR: [[0, 0], [255, 255]], curveG: [[0, 0], [255, 255]], curveB: [[0, 0], [255, 255]],
    gradeS: [0, 0], gradeM: [0, 0], gradeH: [0, 0], bw: false, grain: 0 };
}
export const LOOKS = [
  ['Natural', {}],
  ['Golden', { temp: 22, vibrance: 18, contrast: 8, highlights: -20, gradeH: [40, 0.16], gradeS: [230, 0.08] }],
  ['Blue hour', { temp: -38, tint: 8, exposure: -0.35, saturation: -10, gradeS: [225, 0.25], gradeH: [200, 0.1] }],
  ['Silver', { bw: true, contrast: 24, curve: [[0, 8], [64, 52], [190, 205], [255, 250]] }],
  ['Faded print', { contrast: -18, saturation: -28, fade: 30, temp: 6 }],
  ['Velvet', { contrast: 22, saturation: 28, exposure: -0.2, shadows: -12, blacks: -10 }],
  ['Teal and amber', { gradeS: [190, 0.3], gradeH: [35, 0.28], contrast: 12, vibrance: 10 }],
  ['Punchy', { contrast: 30, vibrance: 30, shadows: 14, highlights: -14 }],
  ['Matte', { fade: 22, contrast: -6, saturation: -8, curve: [[0, 24], [128, 128], [255, 238]] }],
  ['Noir', { bw: true, contrast: 45, exposure: -0.25, blacks: -25, curve: [[0, 0], [70, 40], [200, 220], [255, 255]] }],
];
// Monotone cubic interpolation through control points -> 256 LUT
export function curveLut(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0]); const n = p.length, lut = new Float32Array(256);
  if (n < 2) { for (let i = 0; i < 256; i++) lut[i] = i; return lut; }
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) { if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b; if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; } }
  let k = 0;
  for (let x = 0; x < 256; x++) {
    if (x <= xs[0]) { lut[x] = ys[0]; continue; } if (x >= xs[n - 1]) { lut[x] = ys[n - 1]; continue; }
    while (x > xs[k + 1]) k++;
    const h = xs[k + 1] - xs[k], t = (x - xs[k]) / h, t2 = t * t, t3 = t2 * t;
    lut[x] = (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h * m[k + 1];
  }
  for (let i = 0; i < 256; i++) lut[i] = lut[i] < 0 ? 0 : lut[i] > 255 ? 255 : lut[i];
  return lut;
}
const sm = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const isId = (c) => c.length === 2 && c[0][0] === 0 && c[0][1] === 0 && c[1][0] === 255 && c[1][1] === 255;
function hueRGB(h) { h = ((h % 360) + 360) % 360 / 60; const f = (n) => { const k = (n + h) % 6; return Math.max(0, Math.min(1, Math.min(k, 4 - k))); }; return [f(5) - 0.5, f(3) - 0.5, f(1) - 0.5]; }
let cache = { key: '', v: null };
function prep(a) {
  const key = JSON.stringify(a); if (cache.key === key) return cache.v;
  // luminance tone LUT (0..255 -> 0..255 as float)
  const tone = new Float32Array(256), ex = Math.pow(2, a.exposure), c = a.contrast / 100, cf = c >= 0 ? 1 + c * 1.4 : 1 + c;
  for (let i = 0; i < 256; i++) {
    let v = i / 255; v = v * ex;
    v = v + a.shadows / 100 * 0.45 * (1 - sm(0, 0.55, v)) * (v < 1 ? Math.sqrt(Math.max(v, 0)) : 1) - a.highlights / 100 * -0.35 * sm(0.45, 1, v);
    v = v + a.whites / 100 * 0.25 * sm(0.6, 1, v) + a.blacks / 100 * 0.2 * (1 - sm(0, 0.35, v));
    v = (v - 0.5) * cf + 0.5; if (c > 0) v = v + (sm(0, 1, v) - v) * c * 0.35;
    v = v * (1 - a.fade / 100 * 0.25) + a.fade / 100 * 0.12;
    tone[i] = Math.max(0, Math.min(1.2, v)) * 255;
  }
  const lm = curveLut(a.curve), lr = curveLut(a.curveR), lg = curveLut(a.curveG), lb = curveLut(a.curveB);
  const curvesOn = !(isId(a.curve) && isId(a.curveR) && isId(a.curveG) && isId(a.curveB));
  const rgbL = [new Uint8ClampedArray(256), new Uint8ClampedArray(256), new Uint8ClampedArray(256)];
  for (let i = 0; i < 256; i++) { const m = lm[i] | 0; rgbL[0][i] = lr[m]; rgbL[1][i] = lg[m]; rgbL[2][i] = lb[m]; }
  const wb = [1 + a.temp / 100 * 0.22 + a.tint / 100 * 0.06, 1 - a.tint / 100 * 0.14, 1 - a.temp / 100 * 0.22 + a.tint / 100 * 0.06];
  const hr = a.hue * Math.PI / 180, cosA = Math.cos(hr), sinA = Math.sin(hr);
  const hm = [cosA + (1 - cosA) / 3, (1 - cosA) / 3 - Math.sqrt(1 / 3) * sinA, (1 - cosA) / 3 + Math.sqrt(1 / 3) * sinA, (1 - cosA) / 3 + Math.sqrt(1 / 3) * sinA, cosA + (1 - cosA) / 3, (1 - cosA) / 3 - Math.sqrt(1 / 3) * sinA, (1 - cosA) / 3 - Math.sqrt(1 / 3) * sinA, (1 - cosA) / 3 + Math.sqrt(1 / 3) * sinA, cosA + (1 - cosA) / 3];
  const gS = hueRGB(a.gradeS[0]).map((x) => x * a.gradeS[1] * 2), gM = hueRGB(a.gradeM[0]).map((x) => x * a.gradeM[1] * 2), gH = hueRGB(a.gradeH[0]).map((x) => x * a.gradeH[1] * 2);
  const v = { tone, rgbL, curvesOn, wb, hm, hueOn: a.hue !== 0, sat: 1 + a.saturation / 100, vib: a.vibrance / 100, gS, gM, gH, grade: a.gradeS[1] || a.gradeM[1] || a.gradeH[1], bw: a.bw, grain: a.grain };
  cache = { key, v }; return v;
}
export function applyAdjust(d, a) {
  const p = prep(a), { tone, rgbL, wb, hm, gS, gM, gH } = p; const n = d.length;
  let seed = 12345;
  for (let i = 0; i < n; i += 4) {
    if (d[i + 3] === 0) continue;
    let r = d[i] * wb[0], g = d[i + 1] * wb[1], b = d[i + 2] * wb[2];
    let L = 0.2126 * r + 0.7152 * g + 0.0722 * b; const li = L > 255 ? 255 : L | 0; const L2 = tone[li] + (tone[li < 255 ? li + 1 : 255] - tone[li]) * (L - li > 1 ? 0 : L - li);
    if (L > 0.5) { const k = L2 / L; r *= k; g *= k; b *= k; } else { r = g = b = L2; }
    if (p.grade) { const l = Math.min(1, Math.max(0, L2 / 255)), ws = (1 - l) * (1 - l), wh = l * l, wm = 1 - ws - wh; r += 255 * (gS[0] * ws + gM[0] * wm + gH[0] * wh) * 0.5; g += 255 * (gS[1] * ws + gM[1] * wm + gH[1] * wh) * 0.5; b += 255 * (gS[2] * ws + gM[2] * wm + gH[2] * wh) * 0.5; }
    if (p.hueOn) { const R = r * hm[0] + g * hm[1] + b * hm[2], G = r * hm[3] + g * hm[4] + b * hm[5], B = r * hm[6] + g * hm[7] + b * hm[8]; r = R; g = G; b = B; }
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (p.bw) { r = g = b = l; } else if (p.sat !== 1 || p.vib) {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx > 0 ? (mx - mn) / mx : 0;
      const k = p.sat * (1 + p.vib * (1 - s) * (p.vib > 0 ? 1.2 : 1));
      r = l + (r - l) * k; g = l + (g - l) * k; b = l + (b - l) * k;
    }
    r = r < 0 ? 0 : r > 255 ? 255 : r; g = g < 0 ? 0 : g > 255 ? 255 : g; b = b < 0 ? 0 : b > 255 ? 255 : b;
    if (p.curvesOn) { r = rgbL[0][r | 0]; g = rgbL[1][g | 0]; b = rgbL[2][b | 0]; }
    if (p.grain) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; const nz = ((seed >> 8) % 255 - 127) * p.grain / 100 * 0.35; r += nz; g += nz; b += nz; }
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
}
export function histogram(d, step = 1) {
  const h = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  for (let i = 0; i < d.length; i += 4 * step) { if (d[i + 3] < 8) continue; h[0][d[i]]++; h[1][d[i + 1]]++; h[2][d[i + 2]]++; }
  return h;
}
// Auto: stretch levels and neutralise a colour cast
export function autoParams(d) {
  const h = histogram(d, 4); let tot = 0; for (const v of h[1]) tot += v; if (!tot) return {};
  const pct = (H, q) => { let s = 0; for (let i = 0; i < 256; i++) { s += H[i]; if (s >= tot * q) return i; } return 255; };
  const lo = Math.min(pct(h[0], 0.005), pct(h[1], 0.005), pct(h[2], 0.005)), hi = Math.max(pct(h[0], 0.995), pct(h[1], 0.995), pct(h[2], 0.995));
  const mr = pct(h[0], 0.5), mg = pct(h[1], 0.5), mb = pct(h[2], 0.5); const mid = (mr + mg + mb) / 3;
  return { curve: [[lo, 0], [hi, 255]], temp: Math.max(-30, Math.min(30, (mb - mr) / 2)), tint: Math.max(-20, Math.min(20, ((mr + mb) / 2 - mg) / 2)), exposure: Math.max(-1, Math.min(1, Math.log2(118 / Math.max(20, mid)) * 0.6)), vibrance: 10 };
}
