// Copies libraries and fonts into src/ so the app works offline on every platform.
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), nm = (p) => path.join(R, 'node_modules', p), out = (p) => path.join(R, 'src', p);
fs.mkdirSync(out('vendor'), { recursive: true }); fs.mkdirSync(out('fonts'), { recursive: true });
const cp = (a, b) => fs.copyFileSync(nm(a), out(b));
cp('ag-psd/dist/bundle.js', 'vendor/agpsd.js'); cp('pako/dist/pako.min.js', 'vendor/pako.js'); cp('utif2/UTIF.js', 'vendor/utif.js');
cp('onnxruntime-web/dist/ort.wasm.min.js', 'vendor/ort.min.js'); cp('onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', 'vendor/ort-wasm-simd-threaded.wasm'); cp('onnxruntime-web/dist/ort-wasm-simd-threaded.mjs', 'vendor/ort-wasm-simd-threaded.mjs');
for (const f of fs.readdirSync(out('vendor'))) if (/^ort[.-]/.test(f) && !['ort.min.js', 'ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs'].includes(f)) fs.unlinkSync(out('vendor/' + f));
const F = [['@fontsource-variable/geist', 'geist-latin-wght-normal.woff2', 'Geist', '100 900'], ['@fontsource-variable/inter', 'inter-latin-wght-normal.woff2', 'Inter', '100 900'], ['@fontsource/big-shoulders-display', 'big-shoulders-display-latin-900-normal.woff2', 'Big Shoulders Display', '900'], ['@fontsource/big-shoulders-display', 'big-shoulders-display-latin-700-normal.woff2', 'Big Shoulders Display', '700'], ['@fontsource/bebas-neue', 'bebas-neue-latin-400-normal.woff2', 'Bebas Neue', '400'], ['@fontsource-variable/playfair-display', 'playfair-display-latin-wght-normal.woff2', 'Playfair Display', '400 900'], ['@fontsource-variable/space-grotesk', 'space-grotesk-latin-wght-normal.woff2', 'Space Grotesk', '300 700'], ['@fontsource-variable/caveat', 'caveat-latin-wght-normal.woff2', 'Caveat', '400 700'], ['@fontsource-variable/jetbrains-mono', 'jetbrains-mono-latin-wght-normal.woff2', 'JetBrains Mono', '100 800']];
let css = '';
for (const [pkg, file, fam, w] of F) { const src = nm(pkg + '/files/' + file); if (!fs.existsSync(src)) { console.warn('missing font', src); continue; } fs.copyFileSync(src, out('fonts/' + file)); css += `@font-face{font-family:"${fam}";src:url(${file}) format("woff2");font-weight:${w};font-display:swap}\n`; }
fs.writeFileSync(out('fonts/fonts.css'), css);
if (fs.existsSync(path.join(R, 'build/icon.png'))) fs.copyFileSync(path.join(R, 'build/icon.png'), out('icon.png'));
fs.mkdirSync(out('legal'), { recursive: true });
fs.copyFileSync(path.join(R, 'LICENSE'), out('legal/LICENSE.txt')); fs.copyFileSync(path.join(R, 'THIRD_PARTY_NOTICES.txt'), out('legal/THIRD_PARTY_NOTICES.txt'));
console.log('vendored');
