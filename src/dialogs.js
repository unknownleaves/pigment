// Home screen and dialogs
import { S, H, esc } from './state.js';
import { mk, cx, flatten, CAT } from './core.js';
import { ic, logo } from './icons.js';
import * as IO from './io.js';
import { COMMANDS, cmd, newDoc, openFiles, resizeImage, canvasSize, VERSION, saveSettings } from './app.js';
import { TOOLS } from './tools.js';

const $ = (s, r = document) => r.querySelector(s);
const dlg = () => $('#dlg');
function show(html, cls = '') { const d = dlg(); d.className = cls; d.innerHTML = html; if (!d.open) d.showModal(); d.onclick = (e) => { if (e.target === d) d.close(); }; return d; }
const close = () => dlg().close();
export function confirmBox(title, text, ok = 'OK') { return new Promise((res) => { const d = show(`<div class="dl"><h1>${esc(title)}</h1><p>${esc(text)}</p><div class="foot"><button class="btn" data-r="0">Cancel</button><button class="pri" data-r="1">${esc(ok)}</button></div></div>`); d.onclose = () => res(d.returnValue === '1'); d.returnValue = ''; d.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { d.returnValue = b.dataset.r; d.close(); })); }); }
export function choice(title, text, opts) { return new Promise((res) => { const d = show(`<div class="dl"><h1>${esc(title)}</h1><p>${esc(text)}</p><div class="foot">${opts.map(([k, l], i) => `<button class="${i === 0 ? 'pri' : 'btn'}" data-r="${k}">${esc(l)}</button>`).reverse().join('')}</div></div>`); d.returnValue = 'cancel'; d.onclose = () => res(d.returnValue || 'cancel'); d.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { d.returnValue = b.dataset.r; d.close(); })); }); }
export function prompt(title, text, val) { return new Promise((res) => { const d = show(`<div class="dl"><h1>${esc(title)}</h1><label class="f">${esc(text)}<input type="number" id="pv" value="${esc(val)}" min="0"></label><div class="foot"><button class="btn" data-r="0">Cancel</button><button class="pri" data-r="1">OK</button></div></div>`); const i = $('#pv'); setTimeout(() => i.select(), 30); d.returnValue = ''; i.onkeydown = (e) => { if (e.key === 'Enter') { d.returnValue = '1'; d.close(); } }; d.onclose = () => res(d.returnValue === '1' ? i.value : null); d.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { d.returnValue = b.dataset.r; d.close(); })); }); }

// ---------- home ----------
export async function home() {
  const h = $('#home'); const plat = S.platform;
  let recents = [];
  if (IO.NATIVE) recents = (await IO.NATIVE.recents().catch(() => [])).map((r) => ({ ...r, kind: 'file' }));
  else recents = (await IO.storeAll().catch(() => [])).map((r) => ({ ...r, kind: 'store' }));
  const top = recents[0];
  const when = (t) => { if (!t) return ''; const d = (Date.now() - t) / 864e5; return d < 1 ? 'Today' : d < 2 ? 'Yesterday' : d < 7 ? new Date(t).toLocaleDateString(undefined, { weekday: 'long' }) : new Date(t).toLocaleDateString(); };
  h.innerHTML = `<div class="homein"><div><div class="brand">${logo(44)}Pigment</div><div class="navl"><button class="on">${ic('folder', 19)}Recent</button><button data-h="settings">${ic('gear', 19)}Settings</button></div></div>
  <div class="homemain"><div class="heroRow">${top ? `<button class="hero" data-r="0"><img src="${esc(top.thumb || '')}" alt=""><span class="cap"><span><h1>${esc(IO.baseName(top.name))}</h1><p>${when(top.time)}${top.w ? `, ${top.w} × ${top.h}` : ''}</p></span><span class="pri" style="height:44px;padding:0 20px">Carry on</span></span></button>` : `<div class="hero" style="display:grid;place-items:center;text-align:center;background:radial-gradient(ellipse at 30% 30%,#3a2030,#141416 70%)"><div style="padding:30px">${logo(96)}<h1 style="margin-top:18px">Welcome to Pigment</h1><p style="color:var(--dim);margin-top:8px">Photo editing with layers, retouching, colour and painting. No account, and your pictures stay on this ${plat === 'android' ? 'phone' : 'computer'}.</p></div></div>`}
  <div class="acts"><button class="act pri" data-h="new">${ic('plus', 26)}<span><b>New</b><small>Poster, post, painting, any size</small></span></button><button class="act" data-h="open">${ic('folder', 26)}<span><b>Open</b><small>PSD, PNG, JPG, WebP, TIFF, Pigment</small></span></button>${plat === 'android' ? `<button class="act" data-h="camera">${ic('camera', 26)}<span><b>Photo</b><small>From your camera or gallery</small></span></button>` : `<div class="drop">Drop pictures anywhere<br>or press Ctrl V to paste</div>`}</div></div>
  <h2 style="margin:6px 0 0;font-size:15px;font-weight:600">Recent</h2>${recents.length ? `<div class="recent">${recents.slice(0, 15).map((r, i) => `<button data-r="${i}"><span class="rt">${r.thumb ? `<img src="${esc(r.thumb)}" alt="">` : ic('image', 30)}</span><b>${esc(IO.baseName(r.name))}</b><small>${when(r.time)}</small></button>`).join('')}</div>` : `<div class="empty">Pictures you save in Pigment will show up here.</div>`}
  <p style="color:var(--dim);font-size:12.5px;margin:8px 0 0">Pigment ${VERSION}</p></div></div>`;
  h.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.h === 'new') newDialog(); else if (b.dataset.h === 'open') cmd('open'); else if (b.dataset.h === 'settings') settings();
    else if (b.dataset.h === 'camera') { const i = $('#fileIn'); i.value = ''; i.accept = 'image/*'; i.onchange = () => openFiles([...i.files]); i.click(); }
    else if (b.dataset.r) { const r = recents[+b.dataset.r]; if (r.kind === 'file') { const f = await IO.NATIVE.readFile(r.path).catch(() => null); if (!f) { H.toast('That file has moved or been deleted.'); return; } openFiles([{ name: r.name, path: r.path, data: f }]); } else openFiles([{ name: r.name + '.pigment', data: r.bytes, storeId: r.id }]); }
  };
}
// ---------- new document ----------
const SIZES = [['Photo', 'Photo 3:2', 3000, 2000], ['Screen', 'Full HD', 1920, 1080], ['Screen', '4K wallpaper', 3840, 2160], ['Social', 'Square post', 1080, 1080], ['Social', 'Portrait post', 1080, 1350], ['Social', 'Story', 1080, 1920], ['Screen', 'Video thumbnail', 1280, 720], ['Print', 'A4 page, 300 ppi', 2480, 3508], ['Print', 'Poster 18 × 24 in', 5400, 7200], ['Print', 'Letter page', 2550, 3300], ['Paint', 'Paint canvas', 4000, 4000], ['Screen', 'Phone wallpaper', 1440, 3200]];
export function newDialog() {
  let sel = 3;
  const card = (i) => { const [, n, w, h] = SIZES[i]; const k = 64 / Math.max(w, h); return `<button data-i="${i}" class="${i === sel ? 'on' : ''}"><i><span style="width:${w * k}px;height:${h * k}px"></span></i><b>${n}</b>${w} × ${h}</button>`; };
  const d = show(`<div class="dl"><h1>Start something new</h1><div class="sizes" id="nsz">${SIZES.map((_, i) => card(i)).join('')}</div>
  <div class="row" style="flex-wrap:wrap"><label class="f">Name<input type="text" id="nname" value="Untitled"></label><label class="f">Width<input type="number" id="nw" value="${SIZES[sel][2]}" min="1" max="20000"></label><label class="f">Height<input type="number" id="nh" value="${SIZES[sel][3]}" min="1" max="20000"></label><label class="f">Background<select id="nbg"><option value="#ffffff">White</option><option value="#000000">Black</option><option value="clear">Clear</option><option value="fg">Main colour</option></select></label></div>
  <p id="nmem"></p><div class="foot"><button class="btn" data-x>Cancel</button><button class="pri" id="ngo">Create</button></div></div>`);
  const mem = () => { const w = +$('#nw').value, h = +$('#nh').value; $('#nmem').textContent = `${(w * h / 1e6).toFixed(1)} megapixels. Uses about ${Math.max(1, Math.round(w * h * 4 * 6 / 1048576))} MB of memory with a few layers.`; };
  $('#nsz').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; sel = +b.dataset.i; $('#nw').value = SIZES[sel][2]; $('#nh').value = SIZES[sel][3]; d.querySelectorAll('#nsz button').forEach((x) => x.classList.toggle('on', +x.dataset.i === sel)); mem(); };
  $('#nw').oninput = $('#nh').oninput = mem; mem();
  d.querySelector('[data-x]').onclick = close;
  $('#ngo').onclick = () => { const w = Math.min(20000, Math.max(1, +$('#nw').value | 0)), h = Math.min(20000, Math.max(1, +$('#nh').value | 0)); if (w * h > 2.6e8) { H.toast('That is too big. Try under 250 megapixels.'); return; } const bg = $('#nbg').value; close(); newDoc(w, h, bg === 'fg' ? S.fg : bg, $('#nname').value.trim() || 'Untitled'); };
}
// ---------- export ----------
export function exportDialog() {
  const doc = S.doc; let fmt = S.lastFmt || 'jpg', q = 0.86, scale = 1, est = null, tok = 0;
  const F = [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP'], ['tiff', 'TIFF'], ['psd', 'PSD']];
  const d = show(`<div class="dl"><h1>Export</h1><div class="seg" id="xf">${F.map(([k, n]) => `<button data-v="${k}" class="${k === fmt ? 'on' : ''}">${n}</button>`).join('')}</div>
  <div class="sl" id="xqw"><div class="r"><label for="xq">Quality</label><span id="xqv">86%</span></div><input type="range" id="xq" min="0.4" max="1" step="0.01" value="0.86"></div>
  <div class="row"><label class="f">Width<input type="number" id="xw" value="${doc.w}"></label><label class="f">Height<input type="number" id="xh" value="${doc.h}"></label></div>
  <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">${[['Full size', 1], ['Web', 2400], ['Instagram', 1080], ['Half', 0.5]].map(([n, v]) => `<button class="btn" data-p="${v}">${n}</button>`).join('')}</div>
  <p id="xnote"></p><div class="foot"><span style="flex:1;text-align:left"><b id="xsize" style="font-size:28px;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums">…</b></span>${IO.CAP || navigator.canShare ? `<button class="btn" id="xshare">${ic('up', 16)}Share</button>` : ''}<button class="btn" data-x>Cancel</button><button class="pri" id="xgo">Export</button></div></div>`);
  const upd = () => {
    d.querySelectorAll('#xf button').forEach((b) => b.classList.toggle('on', b.dataset.v === fmt)); $('#xqw').hidden = !['jpg', 'webp'].includes(fmt);
    $('#xnote').textContent = { jpg: 'Best for photos. No transparency: clear areas turn white.', png: 'Lossless, keeps transparency. Bigger files.', webp: 'Small files with transparency. Works on the web and most apps.', tiff: 'Lossless, for print and archiving.', psd: 'Opens in Photoshop with your layers and masks. Text becomes pixels; adjustment layers are baked into the preview only.' }[fmt] + ' Camera and location details are never included.';
    const t = ++tok; $('#xsize').textContent = '…'; clearTimeout(upd.t); upd.t = setTimeout(async () => { const s = fmt === 'psd' ? 1 : Math.min(1, 1600 / Math.max(doc.w * scale, doc.h * scale)); const b = await IO.exportImage(doc, fmt, q, scale * s); if (t !== tok) return; const mb = b.byteLength / (s * s) / 1048576; $('#xsize').textContent = (mb < 1 ? Math.round(mb * 1024) + ' KB' : mb.toFixed(1) + ' MB') + (s < 1 ? ' approx.' : ''); }, 250);
  };
  $('#xf').onclick = (e) => { const b = e.target.closest('button'); if (b) { fmt = b.dataset.v; upd(); } };
  $('#xq').oninput = (e) => { q = +e.target.value; $('#xqv').textContent = Math.round(q * 100) + '%'; upd(); };
  const setScale = (s) => { scale = s; $('#xw').value = Math.round(doc.w * s); $('#xh').value = Math.round(doc.h * s); upd(); };
  $('#xw').onchange = (e) => setScale(Math.max(1, +e.target.value) / doc.w); $('#xh').onchange = (e) => setScale(Math.max(1, +e.target.value) / doc.h);
  d.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { const v = +b.dataset.p; setScale(v > 10 ? Math.min(1, v / Math.max(doc.w, doc.h)) : v); }));
  d.querySelector('[data-x]').onclick = close;
  const make = async () => { H.busy('Exporting'); try { const b = await IO.exportImage(doc, fmt, q, fmt === 'psd' ? 1 : scale); return b; } finally { H.busy(false); } };
  $('#xgo').onclick = async () => { const b = await make(); S.lastFmt = fmt; const p = await IO.saveBytes(b, doc.name + '.' + fmt); if (p) { close(); H.toast('Exported ' + (IO.NATIVE ? p.split(/[\\/]/).pop() : p)); } };
  if ($('#xshare')) $('#xshare').onclick = async () => { const b = await make(); try { if (!(await IO.shareBytes(b, doc.name + '.' + fmt))) H.toast('Sharing is not available here.'); else close(); } catch (e) { if (e?.name !== 'AbortError') H.toast('Could not share: ' + (e.message || e)); } };
  upd();
}
export function sizeDialog(kind) {
  const doc = S.doc; let lock = true; const r = doc.w / doc.h;
  const d = show(`<div class="dl"><h1>${kind === 'image' ? 'Image size' : 'Canvas size'}</h1><p>${kind === 'image' ? 'Resizes every layer.' : 'Adds or trims space around the picture. Nothing is stretched.'}</p><div class="row"><label class="f">Width<input type="number" id="sw" value="${doc.w}"></label><label class="f">Height<input type="number" id="sh" value="${doc.h}"></label></div><button class="tog on" id="slk"><span class="k"></span><span class="t">Keep proportions</span></button><div class="foot"><button class="btn" data-x>Cancel</button><button class="pri" id="sgo">Apply</button></div></div>`);
  $('#slk').onclick = () => { lock = !lock; $('#slk').classList.toggle('on', lock); };
  $('#sw').oninput = (e) => { if (lock) $('#sh').value = Math.round(e.target.value / r); }; $('#sh').oninput = (e) => { if (lock) $('#sw').value = Math.round(e.target.value * r); };
  d.querySelector('[data-x]').onclick = close;
  $('#sgo').onclick = () => { const w = Math.max(1, +$('#sw').value | 0), h = Math.max(1, +$('#sh').value | 0); close(); if (kind === 'image') resizeImage(w, h); else canvasSize(w, h); };
}
// ---------- import report ----------
export function importReport(r, name) {
  const items = [];
  const ok = (t, s, n) => items.push(`<li><span class="bad" style="background:#7FD8C8">${ic('check', 16, 2.2)}</span><span style="flex:1"><b style="font-weight:550">${t}</b><br><small class="dim">${s}</small></span><span class="dim">${n}</span></li>`);
  const warn = (t, s) => items.push(`<li><span class="bad" style="background:#FFD166">${ic('info', 16, 2.2)}</span><span style="flex:1"><b style="font-weight:550">${t}</b><br><small class="dim">${s}</small></span></li>`);
  if (r.pixel) ok('Photo and paint layers', 'Same order, names, opacity and blend modes', r.pixel);
  if (r.masks) ok('Masks', 'Still editable', r.masks);
  if (r.adjust) ok('Adjustment layers', 'Turned into Pigment colour layers you can edit', r.adjust);
  if (r.groups) warn(`${r.groups} group${r.groups > 1 ? 's' : ''} opened as separate layers`, 'Every layer inside is kept, in order. Pigment does not have folders yet.');
  if (r.text) warn(`${r.text} text layer${r.text > 1 ? 's' : ''} came in as pictures of the text`, 'They look the same. To change the words, add new text over them.');
  if (r.smart) warn(`${r.smart} smart object${r.smart > 1 ? 's' : ''} flattened`, 'They look the same, but the original inside can\u2019t be opened.');
  if (r.effects) warn('Layer effects are already drawn into the pixels', 'Shadows and glows from Photoshop look right but can\u2019t be changed.');
  if (r.skippedAdjust.length) warn(`${r.skippedAdjust.length} adjustment${r.skippedAdjust.length > 1 ? 's' : ''} Pigment can\u2019t read yet`, esc(r.skippedAdjust.slice(0, 4).join(', ')) + '. Left out; the rest of the picture is untouched.');
  const good = r.pixel + r.masks + r.adjust, total = r.total;
  if (!items.length) return;
  const d = show(`<div class="dl rep"><h1>${esc(name)} is open</h1><p>Here is what to check before you carry on. Your PSD file isn\u2019t changed.</p><ul>${items.join('')}</ul><div class="foot"><button class="pri" data-x>Start editing</button></div></div>`); d.querySelector('[data-x]').onclick = close;
}
// ---------- versions ----------
export function versions() {
  const doc = S.doc, h = doc.hist; const nodes = [...h.nodes.values()]; const pos = new Map(); let row = 0;
  const lay = (n, x, y) => { pos.set(n.id, { x, y }); n.kids.forEach((k, i) => { if (i > 0) row++; lay(k, x + 1, i === 0 ? y : row); }); };
  lay(h.root, 0, 0);
  const W = (Math.max(...[...pos.values()].map((p) => p.x)) + 1) * 46 + 60, Hh = (row + 1) * 64 + 40;
  let svg = `<svg width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">`;
  for (const n of nodes) if (n.parent) { const a = pos.get(n.parent.id), b = pos.get(n.id); svg += `<path d="M${30 + a.x * 46} ${30 + a.y * 64}C${30 + a.x * 46 + 23} ${30 + a.y * 64} ${30 + b.x * 46 - 23} ${30 + b.y * 64} ${30 + b.x * 46} ${30 + b.y * 64}" stroke="${CAT[n.cat]}" stroke-width="5" fill="none"/>`; }
  const path = new Set(h.path(h.cur).map((n) => n.id));
  for (const n of nodes) { const p = pos.get(n.id); svg += `<g class="n" data-n="${n.id}"><title>${esc(n.label)}</title><circle cx="${30 + p.x * 46}" cy="${30 + p.y * 64}" r="${n === h.cur ? 11 : 8}" fill="${CAT[n.cat]}" stroke="${n === h.cur ? '#fff' : '#111113'}" stroke-width="${n === h.cur ? 3 : 4}"/>${n.kids.length !== 1 || n === h.cur ? `<text x="${30 + p.x * 46}" y="${30 + p.y * 64 + 26}" fill="${path.has(n.id) ? '#F3F2F5' : '#A9A7B1'}" font-size="11.5" text-anchor="middle">${esc(n.label.slice(0, 18))}</text>` : ''}</g>`; }
  svg += '</svg>';
  const d = show(`<div class="dl"><h1>Versions</h1><p>Going back never throws work away. Edit from an earlier point and the line splits, so you keep both. Click any dot to jump there.</p><div class="vtree">${svg}</div><p style="font-size:12.5px">Versions last while this picture is open. Save a copy to keep one for good.</p><div class="foot"><button class="pri" data-x>Done</button></div></div>`);
  d.querySelector('[data-x]').onclick = close;
  d.querySelectorAll('g.n').forEach((g) => (g.onclick = () => { h.goto(h.nodes.get(+g.dataset.n)); H.afterHist(); versions(); }));
}
// ---------- find any tool ----------
export function palette() {
  const items = [...COMMANDS.map(([k, n, key, icn, words]) => ({ k, n, key, icn, words, run: () => cmd(k) })), ...TOOLS.map(([k, n, key, icn]) => ({ k: 't-' + k, n: n + ' tool', key, icn, words: 'tool', run: () => H.setTool(k) }))];
  const alias = { 'content-aware': 'removeSel', 'spot healing': 't-heal', 'healing brush': 't-heal', 'clone stamp': 't-clone', 'quick selection': 't-wand', 'magic eraser': 't-wand', 'free transform': 'transform', 'gaussian blur': 'blur', 'unsharp mask': 'sharpen', levels: 'adjust', curves: 'adjust', 'hue/saturation': 'adjust', 'brightness/contrast': 'adjust', 'paint bucket': 't-grad', 'rasterize': 'raster', 'save for web': 'export', 'generative fill': 'removeSel', 'select and mask': 'subject', 'layer via copy': 'dup', 'history': 'versions' };
  let q = '', on = 0;
  const d = show(`<div class="pal"><input id="pq" placeholder="Find any tool or action. Photoshop names work too." aria-label="Search"><ul id="pl" role="listbox"></ul></div>`, 'pal');
  const list = () => { const s = q.toLowerCase().trim(); let r = items.filter((it) => !s || (it.n + ' ' + it.words).toLowerCase().includes(s) || s.split(' ').every((w) => (it.n + ' ' + it.words).toLowerCase().includes(w))); for (const [a, k] of Object.entries(alias)) if (s && a.includes(s)) { const it = items.find((i) => i.k === k); if (it && !r.includes(it)) r.unshift(it); } return r.slice(0, 40); };
  const draw = () => { const r = list(); on = Math.min(on, r.length - 1); $('#pl').innerHTML = r.length ? r.map((it, i) => `<li data-i="${i}" class="${i === on ? 'on' : ''}" role="option"><span class="ic">${ic(it.icn, 17)}</span><span><b>${esc(it.n)}</b></span>${it.key ? `<kbd>${esc(it.key)}</kbd>` : ''}</li>`).join('') : `<li><span class="dim">Nothing matches. Try another word.</span></li>`; $('#pl').querySelector('.on')?.scrollIntoView({ block: 'nearest' }); return r; };
  let r = draw(); const inp = $('#pq'); setTimeout(() => inp.focus(), 20);
  inp.oninput = () => { q = inp.value; on = 0; r = draw(); };
  inp.onkeydown = (e) => { if (e.key === 'ArrowDown') { on = Math.min(on + 1, r.length - 1); draw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { on = Math.max(on - 1, 0); draw(); e.preventDefault(); } else if (e.key === 'Enter') { const it = r[on]; close(); if (it) it.run(); } };
  $('#pl').onclick = (e) => { const li = e.target.closest('li[data-i]'); if (!li) return; const it = r[+li.dataset.i]; close(); it.run(); };
}
// ---------- settings ----------
export async function settings() {
  const n = IO.NATIVE; const u = S.update || {};
  const keys = [['Move', 'V'], ['Marquee', 'M'], ['Lasso', 'L'], ['Magic wand', 'W'], ['Crop', 'C'], ['Remove object', 'R'], ['Spot heal', 'J'], ['Clone', 'S'], ['Brush', 'B'], ['Eraser', 'E'], ['Gradient and fill', 'G'], ['Dodge and burn', 'O'], ['Text', 'T'], ['Shape', 'U'], ['Eyedropper', 'I'], ['Pan', 'H or hold Space'], ['Brush size', '[ and ]'], ['Swap colours', 'X'], ['Undo / redo', 'Ctrl Z / Ctrl Shift Z'], ['Free transform', 'Ctrl T'], ['New layer', 'Ctrl Shift N'], ['Duplicate layer', 'Ctrl J'], ['Merge down', 'Ctrl E'], ['Select all / deselect', 'Ctrl A / Ctrl D'], ['Invert selection', 'Ctrl Shift I'], ['Remove selected object', 'Shift Delete'], ['Find any tool', 'Ctrl K'], ['Spread layers apart', 'Tab'], ['Before and after', '\\'], ['Fit / 100%', 'Ctrl 0 / Ctrl 1']];
  const m = (k) => S.settings.model === k;
  const d = show(`<div class="dl"><h1>Settings</h1>
  ${n ? `<div style="display:flex;align-items:center;gap:16px;padding:18px 20px;border-radius:16px;background:${u.state === 'ready' ? 'var(--acc)' : 'var(--g2)'};color:${u.state === 'ready' ? 'var(--on)' : 'inherit'}"><div style="flex:1"><b style="font-size:16px">${u.state === 'ready' ? `Version ${esc(u.version)} is ready` : u.state === 'downloading' ? `Downloading version ${esc(u.version)}, ${Math.round(u.pct || 0)}%` : u.state === 'none' ? 'Pigment is up to date' : `Pigment ${VERSION}`}</b><div style="font-size:13px;opacity:.85">${u.state === 'ready' ? 'Restart to finish. Unsaved work will ask to be saved first.' : u.state === 'error' ? esc(u.msg || 'Could not check for updates.') : 'Updates download in the background from GitHub.'}</div></div>${u.state === 'ready' ? `<button class="btn" id="supd" style="background:var(--on);color:#fff">Restart now</button>` : `<button class="btn" id="schk">Check now</button>`}</div>` : S.platform === 'android' ? `<div style="display:flex;align-items:center;gap:16px;padding:18px 20px;border-radius:16px;background:var(--g2)"><div style="flex:1"><b style="font-size:16px">Pigment ${VERSION}</b><div style="font-size:13px;color:var(--dim)" id="supdA">Checking for a newer version…</div></div></div>` : ''}
  ${n ? `<h2 style="margin:8px 0 0;font-size:16px">Select subject</h2><p>Runs on this computer. Fast is built in; Best downloads once.</p><div class="seg" id="smod"><button data-v="best" class="${m('best') ? 'on' : ''}">Best edges, 170 MB</button><button data-v="fast" class="${m('fast') ? 'on' : ''}">Fast, built in</button></div>` : ''}
  <h2 style="margin:8px 0 0;font-size:16px">Shortcuts</h2><p>The same keys as Photoshop for the jobs they share.</p><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 24px">${keys.map(([a, b]) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--ln);font-size:13px"><span>${a}</span><kbd>${b}</kbd></div>`).join('')}</div>
  <h2 style="margin:8px 0 0;font-size:16px">Privacy</h2><p>Pigment has no account, no tracking and no ads. Nothing you open is uploaded. The only internet use is checking for updates and the one-time cut-out model download.</p>
  <h2 style="margin:8px 0 0;font-size:16px">Licence</h2><p>Copyright © 2026 unknownleaves. All rights reserved. You need the owner\u2019s written permission to use, copy or share Pigment.</p><div class="row"><button class="btn" data-legal="LICENSE.txt">Read the licence</button><button class="btn" data-legal="THIRD_PARTY_NOTICES.txt">Open-source notices</button></div>
  <div class="foot"><a class="link" href="https://github.com/unknownleaves/pigment" target="_blank" rel="noopener">github.com/unknownleaves/pigment</a><span class="grow"></span><button class="pri" data-x>Done</button></div></div>`);
  d.querySelector('[data-x]').onclick = close;
  d.querySelectorAll('[data-legal]').forEach((b) => (b.onclick = async () => { const t = await (await fetch('./legal/' + b.dataset.legal)).text(); const l = show(`<div class="dl"><h1>${esc(b.textContent)}</h1><pre style="margin:0;white-space:pre-wrap;font:12.5px/1.5 Geist,sans-serif;user-select:text;max-height:60vh;overflow:auto">${esc(t)}</pre><div class="foot"><button class="pri" data-x>Back</button></div></div>`); l.querySelector('[data-x]').onclick = settings; }));
  if ($('#smod')) $('#smod').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.settings.model = b.dataset.v; saveSettings(); d.querySelectorAll('#smod button').forEach((x) => x.classList.toggle('on', x === b)); };
  if ($('#schk')) $('#schk').onclick = async () => { $('#schk').textContent = 'Checking…'; await n.checkUpdate(); setTimeout(settings, 1500); };
  if ($('#supd')) $('#supd').onclick = async () => { if (S.doc && !S.doc.saved) { const r = await choice('Save first?', 'Pigment will restart to update.', [['save', 'Save and restart'], ['discard', 'Restart without saving'], ['cancel', 'Cancel']]); if (r === 'cancel') return; if (r === 'save') await cmd('save'); } n.installUpdate(); };
  if ($('#supdA')) { try { const r = await fetch('https://api.github.com/repos/unknownleaves/pigment/releases/latest'); const j = await r.json(); const v = (j.tag_name || '').replace(/^v/, ''); const apk = (j.assets || []).find((a) => a.name.endsWith('.apk')); const el = $('#supdA'); if (!el) return; if (v && v !== VERSION && apk) { el.innerHTML = `Version ${esc(v)} is out. <a class="link" href="${esc(apk.browser_download_url)}" target="_blank" rel="noopener">Download it</a>`; } else el.textContent = 'You have the newest version.'; } catch { const el = $('#supdA'); if (el) el.textContent = 'Could not check right now.'; } }
}
