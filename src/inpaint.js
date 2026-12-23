// Fill a masked hole from the surrounding picture (multi-scale PatchMatch, as in content-aware fill).
// Runs as a module worker: postMessage({w,h,data,mask,seed}) -> {data}
const R = 3, P = 2 * R + 1;
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

function down(img, mask, w, h) {
  const W = w >> 1, H = h >> 1, o = new Float32Array(W * H * 3), m = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, n = 0, hole = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const i = (y * 2 + dy) * w + x * 2 + dx; if (mask[i]) { hole++; continue; } r += img[i * 3]; g += img[i * 3 + 1]; b += img[i * 3 + 2]; n++; }
    const j = y * W + x; if (n) { o[j * 3] = r / n; o[j * 3 + 1] = g / n; o[j * 3 + 2] = b / n; } m[j] = hole > 0 ? 1 : 0;
  }
  return { img: o, mask: m, w: W, h: H };
}
function diffuse(img, mask, w, h) {
  // first pass: blend across each row between the nearest known pixels (keeps horizons and edges straight)
  for (let y = 0; y < h; y++) { let x = 0; while (x < w) { if (!mask[y * w + x]) { x++; continue; } let e = x; while (e < w && mask[y * w + e]) e++; if (x > 0 && e < w) { const a = (y * w + x - 1) * 3, b = (y * w + e) * 3; for (let k = x; k < e; k++) { const t = (k - x + 1) / (e - x + 1), i = (y * w + k) * 3; for (let c = 0; c < 3; c++) img[i + c] = img[a + c] * (1 - t) + img[b + c] * t; mask[y * w + k] = 2; } } x = e; } }
  const known = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) { known[i] = mask[i] === 1 ? 0 : 1; if (mask[i]) mask[i] = 1; }
  let left = 0; for (let i = 0; i < w * h; i++) left += 1 - known[i];
  let guard = 0;
  while (left > 0 && guard++ < w + h) {
    const add = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (known[i]) continue; let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (!known[j]) continue; r += img[j * 3]; g += img[j * 3 + 1]; b += img[j * 3 + 2]; n++; }
      if (n) add.push(i, r / n, g / n, b / n);
    }
    for (let k = 0; k < add.length; k += 4) { const i = add[k]; img[i * 3] = add[k + 1]; img[i * 3 + 1] = add[k + 2]; img[i * 3 + 2] = add[k + 3]; known[i] = 1; left--; }
    if (!add.length) break;
  }
}
function solveLevel(L, nnfIn, iters, rand) {
  const { img, mask, w, h } = L;
  // dilate hole by R -> patches touching the hole can't be sources
  const bad = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) bad[Y * w + X] = 1; }
  const valid = (x, y) => x >= R && y >= R && x < w - R && y < h - R && !bad[y * w + x];
  const vlist = []; for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) if (!bad[y * w + x]) vlist.push(y * w + x);
  if (!vlist.length) return null;
  // target centres: inside the dilated hole, clamped so the patch fits
  const tg = []; for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) if (bad[y * w + x]) tg.push(y * w + x);
  // expected local texture (std of luminance) inside the hole, interpolated from around it
  const sd = new Float32Array(w * h * 3), lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = img[i * 3] * 0.3 + img[i * 3 + 1] * 0.59 + img[i * 3 + 2] * 0.11;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s1 = 0, s2 = 0, n = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h || mask[Y * w + X]) continue; const v = lum[Y * w + X]; s1 += v; s2 += v * v; n++; } const i = y * w + x; sd[i * 3] = n > 3 ? Math.sqrt(Math.max(0, s2 / n - (s1 / n) ** 2)) : 0; }
  const want = new Float32Array(w * h); { const m2 = Uint8Array.from(mask); diffuse(sd, m2, w, h); for (let i = 0; i < w * h; i++) want[i] = sd[i * 3]; }
  const have = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s1 = 0, s2 = 0, n = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const v = lum[Y * w + X]; s1 += v; s2 += v * v; n++; } have[y * w + x] = Math.sqrt(Math.max(0, s2 / n - (s1 / n) ** 2)); }
  const vy = 600 * (L.scale || 1) * (L.scale || 1) / Math.max(1, h * h / 400);
  const nnf = new Int32Array(w * h).fill(-1), dist = new Float32Array(w * h).fill(Infinity);
  const D = (t, s, best) => { const tx = t % w, ty = (t / w) | 0, sx = s % w, sy = (s / w) | 0; const tq = want[t] - have[s]; let d = (sy - ty) * (sy - ty) * vy + tq * tq * 600; for (let dy = -R; dy <= R; dy++) { let ti = ((ty + dy) * w + tx - R) * 3, si = ((sy + dy) * w + sx - R) * 3; for (let dx = 0; dx < P; dx++, ti += 3, si += 3) { const a = img[ti] - img[si], b = img[ti + 1] - img[si + 1], c = img[ti + 2] - img[si + 2]; d += a * a + b * b + c * c; } if (d >= best) return d; } return d; };
  for (const t of tg) { let s = nnfIn ? nnfIn(t) : -1; if (s < 0 || !valid(s % w, (s / w) | 0)) s = vlist[(rand() * vlist.length) | 0]; nnf[t] = s; dist[t] = D(t, s, Infinity); }
  const acc = new Float32Array(w * h * 4);
  for (let it = 0; it < iters; it++) {
    for (let pass = 0; pass < 2; pass++) {
      const fw = (it * 2 + pass) % 2 === 0, step = fw ? 1 : -1;
      for (let k = fw ? 0 : tg.length - 1; fw ? k < tg.length : k >= 0; k += step) {
        const t = tg[k], tx = t % w, ty = (t / w) | 0;
        const tryS = (s) => { if (s === nnf[t]) return; const sx = s % w, sy = (s / w) | 0; if (!valid(sx, sy)) return; const d = D(t, s, dist[t]); if (d < dist[t]) { dist[t] = d; nnf[t] = s; } };
        // propagation
        const a = t - step, b = t - step * w;
        if (tx - step >= 0 && tx - step < w && nnf[a] >= 0) tryS(nnf[a] + step);
        if (ty - step >= 0 && ty - step < h && nnf[b] >= 0) tryS(nnf[b] + step * w);
        // random search
        let rad = Math.max(w, h); const bx = nnf[t] % w, by = (nnf[t] / w) | 0;
        while (rad >= 1) { const x = Math.round(bx + (rand() * 2 - 1) * rad), y = Math.round(by + (rand() * 2 - 1) * rad); if (x >= 0 && y >= 0 && x < w && y < h) tryS(y * w + x); rad *= 0.5; }
      }
    }
    // vote
    acc.fill(0); let md = 0; for (const t of tg) md += dist[t]; md = md / tg.length / (P * P) + 1;
    for (const t of tg) {
      const tx = t % w, ty = (t / w) | 0, s = nnf[t], sx = s % w, sy = (s / w) | 0, wt = Math.exp(-dist[t] / (P * P) / (2 * md));
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const q = (ty + dy) * w + tx + dx; if (!mask[q]) continue; const si = ((sy + dy) * w + sx + dx) * 3; acc[q * 4] += img[si] * wt; acc[q * 4 + 1] += img[si + 1] * wt; acc[q * 4 + 2] += img[si + 2] * wt; acc[q * 4 + 3] += wt; }
    }
    if (L.sharp && it > 0) { const cp = new Float32Array(img); for (const t of tg) { if (!mask[t]) continue; const s = nnf[t], z = acc[t * 4 + 3]; for (let c = 0; c < 3; c++) img[t * 3 + c] = cp[s * 3 + c] * 0.75 + (z > 0 ? acc[t * 4 + c] / z : cp[s * 3 + c]) * 0.25; } }
    else for (let q = 0; q < w * h; q++) if (mask[q] && acc[q * 4 + 3] > 0) { const z = acc[q * 4 + 3]; img[q * 3] = acc[q * 4] / z; img[q * 3 + 1] = acc[q * 4 + 1] / z; img[q * 3 + 2] = acc[q * 4 + 2] / z; }
    for (const t of tg) dist[t] = D(t, nnf[t], Infinity);
  }
  if (L.final) { // copy real texture instead of an average on the last pass
    const cp = new Float32Array(img); for (const t of tg) { if (!mask[t]) continue; const s = nnf[t]; img[t * 3] = cp[s * 3]; img[t * 3 + 1] = cp[s * 3 + 1]; img[t * 3 + 2] = cp[s * 3 + 2]; }
    // soften seams: one light blend with the vote
    for (let q = 0; q < w * h; q++) if (mask[q] && acc[q * 4 + 3] > 0) { const z = acc[q * 4 + 3]; img[q * 3] = img[q * 3] * 0.7 + acc[q * 4] / z * 0.3; img[q * 3 + 1] = img[q * 3 + 1] * 0.7 + acc[q * 4 + 1] / z * 0.3; img[q * 3 + 2] = img[q * 3 + 2] * 0.7 + acc[q * 4 + 2] / z * 0.3; }
  }
  return nnf;
}
export function inpaint(w, h, data, hole, seed = 1) {
  const rand = rng(seed);
  const img = new Float32Array(w * h * 3); for (let i = 0; i < w * h; i++) { img[i * 3] = data[i * 4]; img[i * 3 + 1] = data[i * 4 + 1]; img[i * 3 + 2] = data[i * 4 + 2]; }
  const lv = [{ img, mask: Uint8Array.from(hole), w, h }];
  while (lv.length < 9) { const L = lv[lv.length - 1]; if (L.w < 48 || L.h < 48) break; let holes = 0; for (const v of L.mask) holes += v; if (holes < 60 && lv.length > 1) break; lv.push(down(L.img, L.mask, L.w, L.h)); }
  const top = lv[lv.length - 1]; diffuse(top.img, top.mask, top.w, top.h);
  let prev = null, pw = 0;
  for (let k = lv.length - 1; k >= 0; k--) {
    const L = lv[k];
    if (k < lv.length - 1) { // upsample previous result into this level's hole
      const C = lv[k + 1];
      for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const i = y * L.w + x; if (!L.mask[i]) continue; const X = Math.min(C.w - 1, x >> 1), Y = Math.min(C.h - 1, y >> 1), j = Y * C.w + X; L.img[i * 3] = C.img[j * 3]; L.img[i * 3 + 1] = C.img[j * 3 + 1]; L.img[i * 3 + 2] = C.img[j * 3 + 2]; }
    }
    const up = prev ? (t) => { const x = t % L.w, y = (t / L.w) | 0, X = Math.min(pw - 1, x >> 1), Y = (y >> 1), s = prev[Y * pw + X]; if (s < 0) return -1; const sx = Math.min(L.w - 1, (s % pw) * 2 + (x & 1)), sy = Math.min(L.h - 1, ((s / pw) | 0) * 2 + (y & 1)); return sy * L.w + sx; } : null;
    L.final = k === 0; L.sharp = k <= 2; L.scale = 1;
    const nnf = solveLevel(L, up, k === lv.length - 1 ? 10 : k === 0 ? 5 : 7, rand);
    if (nnf) { prev = nnf; pw = L.w; }
  }
  const out = new Uint8ClampedArray(data);
  for (let i = 0; i < w * h; i++) if (hole[i]) { out[i * 4] = img[i * 3]; out[i * 4 + 1] = img[i * 3 + 1]; out[i * 4 + 2] = img[i * 3 + 2]; out[i * 4 + 3] = 255; }
  return out;
}
if (typeof self !== 'undefined' && typeof window === 'undefined') {
  self.onmessage = (e) => { const { w, h, data, mask, seed } = e.data; const out = inpaint(w, h, data, mask, seed); self.postMessage({ data: out }, [out.buffer]); };
}
