// Right-hand panel: Layers (Edit and Stack), Colour, and Draw.
import { S, H, esc } from './state.js';
import { mk, cx, flatten, composite, BLENDS, clamp, defaultFx } from './core.js';
import { LOOKS, adjustNeutral, curveLut, histogram, autoParams } from './adjust.js';
import { PRESETS } from './tools.js';
import { ic } from './icons.js';
import { stackSheets, setSpread, cmd, layerAct, saveSettings } from './app.js';

const $ = (s, r = document) => r.querySelector(s);
const P = () => $('#panel');
export const FONTS = ['Inter', 'Geist', 'Big Shoulders Display', 'Bebas Neue', 'Playfair Display', 'Space Grotesk', 'Caveat', 'JetBrains Mono', 'Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Impact', 'Verdana', 'Trebuchet MS', 'Segoe UI'];
let localFonts = null;
async function loadLocalFonts() { if (localFonts || !window.queryLocalFonts) return; try { const f = await window.queryLocalFonts(); localFonts = [...new Set(f.map((x) => x.family))].sort(); buildPanel(); } catch { localFonts = []; } }

const sl = (id, label, v, min, max, step, fmt) => `<div class="sl"><div class="r"><label for="${id}">${label}</label><span id="${id}-v">${fmt ? fmt(v) : v}</span></div><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}"></div>`;
const tg = (id, label, on, sub) => `<button class="tog ${on ? 'on' : ''}" id="${id}" aria-pressed="${on}"><span class="k"></span><span class="t">${label}${sub ? `<small>${sub}</small>` : ''}</span></button>`;
const sgn = (v) => (v > 0 ? '+' : '') + (Math.round(v * 100) / 100);

export function layerThumbs(d, size) {
  const m = new Map(); const k = size / Math.max(d.w, d.h); const w = Math.max(1, Math.round(d.w * k)), h = Math.max(1, Math.round(d.h * k));
  for (const L of d.layers) {
    const c = mk(w, h), g = cx(c);
    if (L.type === 'adjust') { const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,138,61,.45)'); gr.addColorStop(0.55, 'rgba(255,107,149,.32)'); gr.addColorStop(1, 'rgba(84,104,255,.4)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    else { const s = d.source(L); g.drawImage(s.c, s.x * k, s.y * k, s.c.width * k, s.c.height * k); }
    m.set(L.id, c);
  }
  return m;
}
function maskThumb(d, L, w, h) { const c = mk(w, h), g = cx(c); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const k = w / d.w; g.drawImage(d.mk[L.id], L.mx * k, L.my * k, d.mk[L.id].width * k, d.mk[L.id].height * k); return c; }

// ---------- history helpers for property edits ----------
let pend = null;
function begin() { if (!pend && S.doc) pend = S.doc.meta(); }
function commit(label, cat = 'layer') { const d = S.doc; if (!pend || !d) return; d.hist.push(label, cat, [], pend, d.meta()); pend = null; }

export function buildPanel() {
  const p = P(); if (!S.doc) { p.innerHTML = ''; return; }
  const st = p.scrollTop; const ws = S.ws;
  if (ws === 'colour') colourPanel(p); else if (ws === 'draw') drawPanel(p); else layersPanel(p);
  p.scrollTop = st;
}

// ---------- layers ----------
function layersPanel(p) {
  const d = S.doc, L = d.active, thumbs = layerThumbs(d, 96);
  let h = `<div class="panel"><div class="ph"><h2>Layers</h2>${S.ws === 'edit' ? `<button class="link" id="openStack">Spread apart</button>` : `<span class="dim">${d.layers.length}</span>`}</div>`;
  if (S.ws === 'edit') h += `<div class="mini3d" id="mini3d"></div>`;
  else h += sl('spread', 'Spread', 60, 20, 120, 1);
  h += `<div id="lrows" style="display:flex;flex-direction:column;gap:2px;margin:0 -8px">` + [...d.layers].reverse().map((l) => `<div class="lrow ${l.id === d.activeId ? 'on' : ''} ${l.vis ? '' : 'off'}" data-id="${l.id}" draggable="false"><span class="th" data-th="${l.id}"></span>${l.mask && d.mk[l.id] ? `<button class="mth ${S.opt.maskEdit && l.id === d.activeId ? 'on' : ''}" data-mth="${l.id}" aria-label="Edit mask of ${esc(l.name)}" title="Click to paint on the mask"></button>` : ''}<button class="nm" data-pick="${l.id}"><b>${esc(l.name)}</b><small>${sub(l)}</small></button><button class="eye" data-eye="${l.id}" aria-label="${l.vis ? 'Hide' : 'Show'} ${esc(l.name)}">${ic('eye', 16)}</button></div>`).join('') + `</div>`;
  h += `<div class="grid3"><button class="btn" data-la="new" title="New layer">${ic('plus', 16)}Layer</button><button class="btn" data-la="adjust" title="Adjustment layer">${ic('adjust', 16)}Adjust</button><button class="btn" data-la="mask" title="Mask">${ic('mask', 16)}Mask</button><button class="btn" data-la="dup" title="Duplicate">${ic('copy', 16)}Copy</button><button class="btn" data-la="merge" title="Merge down">${ic('merge', 16)}Merge</button><button class="btn" data-la="del" title="Delete layer">${ic('trash', 16)}Delete</button></div>`;
  if (L) h += props(L);
  h += `</div>`; p.innerHTML = h;
  p.querySelectorAll('[data-th]').forEach((el) => { const c = thumbs.get(+el.dataset.th); if (c) el.appendChild(c); });
  p.querySelectorAll('[data-mth]').forEach((el) => { const l = d.layer(+el.dataset.mth); el.appendChild(maskThumb(d, l, 26, 32)); });
  if (S.ws === 'edit') { const m = $('#mini3d'); stackSheets(m, 150, 15, true); m.onclick = () => {}; $('#openStack').onclick = () => { S.ws = 'stack'; $('#stack3d').hidden = false; H.ui(); }; }
  else { const s = $('#spread'); s.oninput = () => setSpread(+s.value); }
  p.querySelector('#lrows').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.eye) layerAct('vis', +b.dataset.eye);
    else if (b.dataset.pick) { if (d.activeId === +b.dataset.pick && !e.detail) return; d.activeId = +b.dataset.pick; S.opt.maskEdit = false; if (e.detail === 2) rename(d.layer(d.activeId)); H.ui(); }
    else if (b.dataset.mth) { d.activeId = +b.dataset.mth; S.opt.maskEdit = !S.opt.maskEdit || false; if (S.opt.maskEdit && !['brush', 'erase', 'grad'].includes(S.tool)) H.setTool('brush'); H.toast(S.opt.maskEdit ? 'Painting on the mask: black hides, white shows.' : 'Painting on the layer again.'); H.ui(); }
  };
  rowDrag(p.querySelector('#lrows'));
  p.querySelectorAll('[data-la]').forEach((b) => (b.onclick = () => layerAct(b.dataset.la)));
  if (L) bindProps(p, L);
}
const sub = (l) => l.type === 'adjust' ? 'Adjustment' + (l.mask ? ', masked' : '') : l.type === 'text' ? 'Text' : (l.mask ? 'Pixels, masked' : 'Pixels') + (l.blend !== 'source-over' ? ', ' + BLENDS.find((b) => b[0] === l.blend)[1] : '') + (l.op < 1 ? ', ' + Math.round(l.op * 100) + '%' : '') + (l.lock ? ', locked' : '');
function rename(L) { const n = prompt('Layer name', L.name); if (n && n.trim()) { S.doc.hist.meta('Rename layer', 'layer', () => { L.name = n.trim().slice(0, 60); }); H.layers(); } }
function rowDrag(list) {
  let drag = null;
  list.addEventListener('pointerdown', (e) => { const row = e.target.closest('.lrow'); if (!row || e.target.closest('.eye,.mth')) return; drag = { row, y: e.clientY, id: +row.dataset.id, moved: false }; });
  list.addEventListener('pointermove', (e) => { if (!drag) return; if (Math.abs(e.clientY - drag.y) > 6) { drag.moved = true; list.setPointerCapture(e.pointerId); } if (!drag.moved) return; list.querySelectorAll('.lrow').forEach((r) => r.classList.remove('drop-above', 'drop-below')); const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('.lrow'); if (t && t !== drag.row) { const r = t.getBoundingClientRect(); t.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-above' : 'drop-below'); drag.to = t; drag.above = e.clientY < r.top + r.height / 2; } });
  list.addEventListener('pointerup', () => { if (!drag) return; const g = drag; drag = null; if (!g.moved || !g.to) return; const d = S.doc, L = d.layer(g.id), T0 = d.layer(+g.to.dataset.id); d.hist.meta('Reorder', 'layer', () => { d.layers.splice(d.layers.indexOf(L), 1); const j = d.layers.indexOf(T0); d.layers.splice(g.above ? j + 1 : j, 0, L); }); H.render(); H.layers(); });
}
function props(L) {
  const d = S.doc; let h = `<div class="hr"></div><div class="ph"><h2>${esc(L.name)}</h2><button class="link" id="lrename">Rename</button></div>`;
  h += `<div class="row"><select id="lblend" aria-label="Blend mode" style="flex:1">${BLENDS.map(([v, n]) => `<option value="${v}" ${L.blend === v ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="btn ${L.lock ? 'on' : ''}" id="llock" aria-label="Lock layer" title="Lock">${ic('lock', 16)}</button></div>`;
  h += sl('lop', 'Opacity', Math.round(L.op * 100), 0, 100, 1, (v) => v + '%');
  if (L.mask) h += `<div class="ph"><h2>Mask</h2><span class="dim">${L.maskOn ? 'On' : 'Off'}</span></div><div class="grid2"><button class="btn ${S.opt.maskEdit ? 'on' : ''}" id="medit">${ic('brush', 15)}Paint mask</button><button class="btn" id="mtog">${L.maskOn ? 'Turn off' : 'Turn on'}</button><button class="btn" id="minv">Invert</button>${L.type === 'pixel' ? `<button class="btn" id="mapply">Apply</button>` : ''}<button class="btn" id="mdel">Delete</button></div>`;
  if (L.type === 'text') h += textProps(L);
  if (L.type === 'adjust') h += `<button class="pri" id="toColour">${ic('sliders', 16)}Edit colour and light</button>`;
  if (L.type !== 'adjust') h += fxProps(L);
  return h;
}
function textProps(L) {
  const t = L.text, fonts = [...new Set([t.font, ...FONTS, ...(localFonts || [])])];
  return `<div class="hr"></div><div class="ph"><h2>Text</h2>${window.queryLocalFonts && !localFonts ? '<button class="link" id="lfonts">Show my fonts</button>' : ''}</div>
  <textarea class="inp" id="ttext" rows="2" style="height:auto;min-height:60px;padding:8px 10px;resize:vertical;user-select:text">${esc(t.str)}</textarea>
  <select id="tfont" aria-label="Font" style="font-family:'${esc(t.font)}'">${fonts.map((f) => `<option ${f === t.font ? 'selected' : ''} style="font-family:'${esc(f)}'">${esc(f)}</option>`).join('')}</select>
  <div class="row"><select id="tweight" aria-label="Weight" style="flex:1">${[300, 400, 500, 600, 700, 800, 900].map((w) => `<option value="${w}" ${t.weight === w ? 'selected' : ''}>${{ 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' }[w]}</option>`).join('')}</select><input type="color" id="tcolor" value="${t.color}" aria-label="Text colour"><button class="btn ${t.italic ? 'on' : ''}" id="tital" aria-label="Italic"><i>I</i></button></div>
  <div class="seg" id="talign">${['left', 'center', 'right'].map((a) => `<button data-v="${a}" class="${t.align === a ? 'on' : ''}">${a === 'center' ? 'Centre' : a[0].toUpperCase() + a.slice(1)}</button>`).join('')}</div>
  ${sl('tsize', 'Size', t.size, 4, 1000, 1, (v) => v + ' px')}${sl('tlh', 'Line spacing', Math.round(t.lh * 100), 60, 250, 1, (v) => v + '%')}${sl('tls', 'Letter spacing', t.ls, -40, 200, 1, (v) => v + ' px')}
  <button class="btn" id="traster">Turn into pixels</button>`;
}
function fxProps(L) {
  const f = L.fx || defaultFx();
  return `<div class="hr"></div><div class="ph"><h2>Layer effects</h2></div>
  ${tg('fxshadow', 'Drop shadow', f.shadow.on, f.shadow.on ? `${f.shadow.dist} px away, ${f.shadow.blur} px soft` : '')}${f.shadow.on ? `<div class="row"><input type="color" id="fxshadowc" value="${f.shadow.color}" aria-label="Shadow colour"><div style="flex:1">${sl('fxshadowb', 'Softness', f.shadow.blur, 0, 200, 1, (v) => v + ' px')}</div></div>${sl('fxshadowd', 'Distance', f.shadow.dist, 0, 200, 1, (v) => v + ' px')}${sl('fxshadowo', 'Strength', Math.round(f.shadow.op * 100), 0, 100, 1, (v) => v + '%')}` : ''}
  ${tg('fxglow', 'Outer glow', f.glow.on)}${f.glow.on ? `<div class="row"><input type="color" id="fxglowc" value="${f.glow.color}" aria-label="Glow colour"><div style="flex:1">${sl('fxglowb', 'Size', f.glow.blur, 0, 200, 1, (v) => v + ' px')}</div></div>` : ''}
  ${tg('fxstroke', 'Outline', f.stroke.on)}${f.stroke.on ? `<div class="row"><input type="color" id="fxstrokec" value="${f.stroke.color}" aria-label="Outline colour"><div style="flex:1">${sl('fxstrokes', 'Thickness', f.stroke.size, 1, 60, 1, (v) => v + ' px')}</div></div>` : ''}
  ${tg('fxoverlay', 'Colour overlay', f.overlay.on)}${f.overlay.on ? `<div class="row"><input type="color" id="fxoverlayc" value="${f.overlay.color}" aria-label="Overlay colour"><div style="flex:1">${sl('fxoverlayo', 'Strength', Math.round(f.overlay.op * 100), 0, 100, 1, (v) => v + '%')}</div></div>` : ''}`;
}
function live(el, fn, label, cat, re) { if (!el) return; el.addEventListener('pointerdown', begin); el.addEventListener('focus', begin); el.addEventListener('input', (e) => { begin(); fn(e.target); S.doc.touch(); if (S.doc.active?.type === 'text') S.doc.textCache = {}; H.render(); H.placeText?.(); const v = $('#' + el.id + '-v'); if (v && el.type === 'range') v.textContent = fmtFor(el); }); el.addEventListener('change', () => { commit(label, cat); if (re) H.layers(); }); }
const fmtFor = (el) => ({ lop: '%', tsize: ' px', tlh: '%', tls: ' px', fxshadowb: ' px', fxshadowd: ' px', fxshadowo: '%', fxglowb: ' px', fxstrokes: ' px', fxoverlayo: '%' }[el.id] ? el.value + { lop: '%', tsize: ' px', tlh: '%', tls: ' px', fxshadowb: ' px', fxshadowd: ' px', fxshadowo: '%', fxglowb: ' px', fxstrokes: ' px', fxoverlayo: '%' }[el.id] : el.value);
function bindProps(p, L) {
  const d = S.doc;
  $('#lrename').onclick = () => rename(L);
  live($('#lblend'), (e) => (L.blend = e.value), 'Blend mode', 'layer', true);
  live($('#lop'), (e) => (L.op = e.value / 100), 'Opacity', 'layer', true);
  $('#llock').onclick = () => { layerAct('lock'); };
  if ($('#medit')) { $('#medit').onclick = () => { S.opt.maskEdit = !S.opt.maskEdit; if (S.opt.maskEdit && !['brush', 'erase', 'grad'].includes(S.tool)) H.setTool('brush'); H.ui(); }; $('#mtog').onclick = () => { d.hist.meta(L.maskOn ? 'Mask off' : 'Mask on', 'select', () => (L.maskOn = !L.maskOn)); H.render(); H.layers(); }; $('#minv').onclick = () => layerAct('invMask'); $('#mdel').onclick = () => layerAct('delMask'); if ($('#mapply')) $('#mapply').onclick = () => layerAct('applyMask'); }
  if ($('#toColour')) $('#toColour').onclick = () => { S.ws = 'colour'; H.ui(); };
  if (L.type === 'text') {
    const t = L.text;
    live($('#ttext'), (e) => { t.str = e.value; L.name = (e.value.split('\n')[0] || 'Text').slice(0, 28); }, 'Edit text', 'type');
    live($('#tfont'), (e) => { t.font = e.value; document.fonts?.load?.(`20px "${e.value}"`).then(() => { d.textCache = {}; H.render(); }); }, 'Font', 'type');
    live($('#tweight'), (e) => (t.weight = +e.value), 'Font weight', 'type'); live($('#tcolor'), (e) => (t.color = e.value), 'Text colour', 'type');
    live($('#tsize'), (e) => (t.size = +e.value), 'Text size', 'type'); live($('#tlh'), (e) => (t.lh = e.value / 100), 'Line spacing', 'type'); live($('#tls'), (e) => (t.ls = +e.value), 'Letter spacing', 'type');
    $('#tital').onclick = () => { d.hist.meta('Italic', 'type', () => (t.italic = !t.italic)); d.textCache = {}; H.render(); H.layers(); };
    $('#talign').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; d.hist.meta('Align text', 'type', () => (t.align = b.dataset.v)); d.textCache = {}; H.render(); H.layers(); };
    $('#traster').onclick = () => layerAct('raster'); if ($('#lfonts')) $('#lfonts').onclick = loadLocalFonts;
  }
  if (L.type !== 'adjust') {
    if (!L.fx) L.fx = defaultFx(); const f = L.fx;
    for (const k of ['shadow', 'glow', 'stroke', 'overlay']) { const b = $('#fx' + k); if (b) b.onclick = () => { d.hist.meta((f[k].on ? 'Remove ' : 'Add ') + { shadow: 'shadow', glow: 'glow', stroke: 'outline', overlay: 'colour overlay' }[k], 'type', () => (f[k].on = !f[k].on)); H.render(); H.layers(); }; live($('#fx' + k + 'c'), (e) => (f[k].color = e.value), 'Effect colour', 'type'); }
    live($('#fxshadowb'), (e) => (f.shadow.blur = +e.value), 'Shadow', 'type'); live($('#fxshadowd'), (e) => (f.shadow.dist = +e.value), 'Shadow', 'type'); live($('#fxshadowo'), (e) => (f.shadow.op = e.value / 100), 'Shadow', 'type');
    live($('#fxglowb'), (e) => (f.glow.blur = +e.value), 'Glow', 'type'); live($('#fxstrokes'), (e) => (f.stroke.size = +e.value), 'Outline', 'type'); live($('#fxoverlayo'), (e) => (f.overlay.op = e.value / 100), 'Colour overlay', 'type');
  }
}

// ---------- colour ----------
let curveCh = 'curve', histC = { ver: -1 }, looksC = { key: '' };
function adjTarget(create) {
  const d = S.doc; let L = d.active; if (L && L.type === 'adjust') return L; if (!create) return null;
  const mb = d.meta(); L = d.addAdjust('light', {}, d.layers.length); pend = pend || mb; return L;
}
const SL = [['exposure', 'Exposure', -3, 3, 0.05, sgn], ['contrast', 'Contrast', -100, 100, 1, sgn], ['highlights', 'Highlights', -100, 100, 1, sgn], ['shadows', 'Shadows', -100, 100, 1, sgn], ['whites', 'Whites', -100, 100, 1, sgn], ['blacks', 'Blacks', -100, 100, 1, sgn]];
const SC = [['temp', 'Warmth', -100, 100, 1, sgn, 'linear-gradient(90deg,#5aa0ff,#ddd,#ffb04d)'], ['tint', 'Tint', -100, 100, 1, sgn, 'linear-gradient(90deg,#4dd17a,#ddd,#f06bd6)'], ['vibrance', 'Vibrance', -100, 100, 1, sgn], ['saturation', 'Saturation', -100, 100, 1, sgn], ['hue', 'Hue shift', -180, 180, 1, (v) => v + '°'], ['fade', 'Fade', 0, 100, 1, (v) => v], ['grain', 'Grain', 0, 100, 1, (v) => v]];
function colourPanel(p) {
  const d = S.doc, L = adjTarget(false), a = L ? L.adj : adjustNeutral();
  let h = `<div class="panel"><div class="ph"><h2>${L ? esc(L.name) : 'Colour and light'}</h2><button class="link" id="cauto">${ic('spark', 14)} Auto</button></div>`;
  if (!L) h += `<p class="dim" style="margin:-6px 0 0;font-size:12.5px">Changes go on their own layer, so you can tweak or remove them later.${d.sel ? ' Only the selected area changes.' : ''}</p>`;
  h += `<canvas class="hist" id="chist" width="536" height="160" aria-label="Histogram"></canvas>`;
  h += `<div class="ph"><h2>Looks</h2></div><div class="looks" id="clooks">${LOOKS.map(([n], i) => `<button data-look="${i}"><canvas width="140" height="100"></canvas>${n}</button>`).join('')}</div>`;
  h += `<div class="ph"><h2>Light</h2></div>` + SL.map(([k, n, mn, mx, st, f]) => sl('c-' + k, n, a[k], mn, mx, st, f)).join('');
  h += `<div class="ph"><h2>Colour</h2></div>` + SC.map(([k, n, mn, mx, st, f, bg]) => sl('c-' + k, n, a[k], mn, mx, st, f).replace('<input', bg ? `<input style="accent-color:#fff;background:${bg};border-radius:6px;height:8px;appearance:none;-webkit-appearance:none;margin:10px 0"` : '<input')).join('') + tg('c-bw', 'Black and white', a.bw);
  h += `<div class="ph"><h2>Curves</h2><div class="seg" id="cch" style="width:150px">${[['curve', 'RGB'], ['curveR', 'R'], ['curveG', 'G'], ['curveB', 'B']].map(([k, n]) => `<button data-v="${k}" class="${curveCh === k ? 'on' : ''}">${n}</button>`).join('')}</div></div><canvas class="curve" id="ccurve" width="536" height="536" aria-label="Curves. Drag the line, double-click a point to remove it."></canvas>`;
  h += `<div class="ph"><h2>Colour grade</h2></div><div class="wheels">${[['gradeS', 'Shadows'], ['gradeM', 'Midtones'], ['gradeH', 'Highlights']].map(([k, n]) => `<div><div class="wheel" data-w="${k}"><i></i></div>${n}</div>`).join('')}</div>`;
  if (L) h += `<div class="grid2"><button class="btn" id="creset">Reset</button><button class="btn" id="cnew">${ic('plus', 15)}New layer</button></div>`;
  h += `</div>`; p.innerHTML = h;
  // sliders
  for (const [k, n] of [...SL, ...SC]) { const el = $('#c-' + k); el.addEventListener('pointerdown', begin); el.addEventListener('input', () => { begin(); const T = adjTarget(true); T.adj[k] = +el.value; $('#c-' + k + '-v').textContent = ([...SL, ...SC].find((q) => q[0] === k)[5])(+el.value); d.touch(); H.render(); }); el.addEventListener('change', () => { commit(n, 'colour'); H.layers(); }); }
  $('#c-bw').onclick = () => { begin(); const T = adjTarget(true); T.adj.bw = !T.adj.bw; commit('Black and white', 'colour'); H.render(); H.layers(); };
  $('#cauto').onclick = () => H.autoFix();
  if ($('#creset')) { $('#creset').onclick = () => { begin(); L.adj = adjustNeutral(); commit('Reset colour', 'colour'); H.render(); H.layers(); }; $('#cnew').onclick = () => { begin(); const mb = pend; pend = null; const n = d.addAdjust('light', {}, d.layers.length); d.hist.push('Add adjustment', 'colour', [], mb, d.meta()); H.layers(); }; }
  $('#cch').onclick = (e) => { const b = e.target.closest('button'); if (b) { curveCh = b.dataset.v; buildPanel(); } };
  $('#clooks').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; begin(); const T = adjTarget(true); const [n, pr] = LOOKS[+b.dataset.look]; T.adj = Object.assign(adjustNeutral(), structuredClone(pr)); if (T.name === 'Light and colour' || T.name.startsWith('Look')) T.name = 'Look: ' + n; commit('Look: ' + n, 'colour'); H.render(); H.layers(); };
  drawHist(); drawLooks(); curveEditor($('#ccurve'), a); wheels(a);
}
H.autoFix = () => { const d = S.doc; const c = flatten(d, Math.min(1, 600 / Math.max(d.w, d.h))); const pr = autoParams(cx(c).getImageData(0, 0, c.width, c.height).data); begin(); const T = adjTarget(true); Object.assign(T.adj, adjustNeutral(), pr); if (T.name === 'Light and colour') T.name = 'Auto fix'; commit('Auto fix', 'colour'); if (S.ws !== 'colour') { S.ws = 'colour'; } H.render(); H.ui(); H.toast('Fixed light and colour. Fine-tune any slider.'); };
function drawHist() {
  const d = S.doc, c = $('#chist'); if (!c) return;
  if (histC.ver !== d.ver) { const f = flatten(d, Math.min(1, 400 / Math.max(d.w, d.h))); histC = { ver: d.ver, h: histogram(cx(f).getImageData(0, 0, f.width, f.height).data) }; }
  const g = cx(c), W = c.width, Hh = c.height; g.clearRect(0, 0, W, Hh); g.globalCompositeOperation = 'screen';
  histC.h.forEach((ch, i) => { let m = 1; const s = [...ch].map((v, j) => (ch[Math.max(0, j - 1)] + v * 2 + ch[Math.min(255, j + 1)]) / 4); m = [...s].sort((a, b) => a - b)[252] || 1; g.fillStyle = ['rgba(255,90,90,.6)', 'rgba(80,210,150,.55)', 'rgba(84,104,255,.65)'][i]; g.beginPath(); g.moveTo(0, Hh); s.forEach((v, j) => g.lineTo(j / 255 * W, Hh - Math.min(1, v / m) * Hh * 0.94)); g.lineTo(W, Hh); g.fill(); });
  g.globalCompositeOperation = 'source-over';
}
function drawLooks() {
  const d = S.doc, host = $('#clooks'); if (!host) return; const key = d.ver + '|' + d.activeId;
  if (looksC.key !== key) { const L = adjTarget(false); const hide = new Set(L ? [L.id] : []); const k = 140 / Math.max(d.w, d.h) * 1.4; const c = mk(Math.round(d.w * k), Math.round(d.h * k)); composite(d, c, { z: k, ox: 0, oy: 0 }, { hide }); looksC = { key, base: cx(c).getImageData(0, 0, c.width, c.height), w: c.width, h: c.height }; }
  const L = adjTarget(false);
  import('./adjust.js').then(({ applyAdjust }) => {
    host.querySelectorAll('button').forEach((b, i) => {
      const cv = b.querySelector('canvas'); const id = new ImageData(new Uint8ClampedArray(looksC.base.data), looksC.w, looksC.h); applyAdjust(id.data, Object.assign(adjustNeutral(), structuredClone(LOOKS[i][1])));
      const t = mk(looksC.w, looksC.h); cx(t).putImageData(id, 0, 0); const g = cx(cv); const s = Math.max(cv.width / t.width, cv.height / t.height); g.drawImage(t, (cv.width - t.width * s) / 2, (cv.height - t.height * s) / 2, t.width * s, t.height * s);
      b.classList.toggle('on', !!L && L.name === 'Look: ' + LOOKS[i][0]);
    });
  });
}
function curveEditor(c, a) {
  const g = cx(c), W = c.width, col = { curve: '#fff', curveR: '#ff6b6b', curveG: '#54D1A0', curveB: '#6C7DFF' }[curveCh];
  const pts = () => (adjTarget(false)?.adj || a)[curveCh];
  const drawC = () => { g.clearRect(0, 0, W, W); g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1; g.beginPath(); for (let i = 1; i < 4; i++) { g.moveTo(i * W / 4, 0); g.lineTo(i * W / 4, W); g.moveTo(0, i * W / 4); g.lineTo(W, i * W / 4); } g.stroke(); g.strokeStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.moveTo(0, W); g.lineTo(W, 0); g.stroke(); const lut = curveLut(pts()); g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); for (let i = 0; i < 256; i++) { const x = i / 255 * W, y = W - lut[i] / 255 * W; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); for (const [x, y] of pts()) { g.beginPath(); g.arc(x / 255 * W, W - y / 255 * W, 9, 0, 6.283); g.fillStyle = '#FF6B95'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); } };
  drawC(); let dragI = -1;
  const pos = (e) => { const r = c.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width * 255, 0, 255), clamp(255 - (e.clientY - r.top) / r.height * 255, 0, 255)]; };
  c.onpointerdown = (e) => { begin(); const T = adjTarget(true); const p = pos(e); let arr = T.adj[curveCh]; let i = arr.findIndex(([x, y]) => Math.hypot(x - p[0], y - p[1]) < 14); if (i < 0) { arr.push([Math.round(p[0]), Math.round(p[1])]); arr.sort((q, r) => q[0] - r[0]); i = arr.findIndex(([x, y]) => x === Math.round(p[0])); } dragI = i; c.setPointerCapture(e.pointerId); S.doc.touch(); drawC(); H.render(); };
  c.onpointermove = (e) => { if (dragI < 0) return; const arr = adjTarget(true).adj[curveCh]; const p = pos(e); const lo = dragI > 0 ? arr[dragI - 1][0] + 2 : 0, hi = dragI < arr.length - 1 ? arr[dragI + 1][0] - 2 : 255; arr[dragI] = [Math.round(clamp(p[0], lo, hi)), Math.round(p[1])]; S.doc.touch(); drawC(); H.render(); };
  c.onpointerup = () => { if (dragI < 0) return; dragI = -1; commit('Curves', 'colour'); H.layers(); };
  c.ondblclick = (e) => { const T = adjTarget(false); if (!T) return; const p = pos(e); const arr = T.adj[curveCh]; const i = arr.findIndex(([x, y]) => Math.hypot(x - p[0], y - p[1]) < 14); if (i > 0 && i < arr.length - 1) { begin(); arr.splice(i, 1); commit('Curves', 'colour'); H.render(); H.layers(); } };
}
function wheels(a) {
  document.querySelectorAll('.wheel').forEach((w) => {
    const k = w.dataset.w, dot = w.querySelector('i');
    const put = (v) => { const r = v[1] / 0.5 * 0.5, an = (v[0] - 90) * Math.PI / 180; dot.style.left = (50 + Math.cos(-an + Math.PI) * r * 100 * 0) + 50 * 0 + (50 + Math.cos(an) * r * 100) + '%'; dot.style.left = (50 + Math.cos(an) * r * 100) + '%'; dot.style.top = (50 + Math.sin(an) * r * 100) + '%'; };
    put((adjTarget(false)?.adj || a)[k]);
    const set = (e) => { const r = w.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5; const m = Math.min(0.5, Math.hypot(x, y)); const hue = (Math.atan2(y, x) * 180 / Math.PI + 90 + 360) % 360; const T = adjTarget(true); T.adj[k] = [Math.round(hue), Math.round(m / 0.5 * 0.5 * 100) / 100]; put(T.adj[k]); S.doc.touch(); H.render(); };
    w.onpointerdown = (e) => { begin(); w.setPointerCapture(e.pointerId); w._d = true; set(e); }; w.onpointermove = (e) => { if (w._d) set(e); }; w.onpointerup = () => { if (!w._d) return; w._d = false; commit('Colour grade', 'colour'); H.layers(); };
    w.ondblclick = () => { const T = adjTarget(false); if (!T) return; begin(); T.adj[k] = [0, 0]; put(T.adj[k]); commit('Colour grade', 'colour'); H.render(); };
  });
}

// ---------- draw ----------
const feelT = (v) => v < 35 ? 'Firm' : v > 65 ? 'Light touch' : 'Natural';
const SW = ['#FFC27A', '#F08A4B', '#C9571F', '#8E1B12', '#F2D9C9', '#D78FA6', '#9A6FB5', '#4C56B8', '#2B3A67', '#3A222B', '#8B8996', '#FFFFFF', '#000000', '#FF6B95', '#54D1C0', '#FFD166'];
let picSw = { ver: -1, list: [] };
const hex2hsv = (hex) => { const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), dd = mx - mn; let h = 0; if (dd) h = mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; return [(h * 60 + 360) % 360, mx ? dd / mx : 0, mx]; };
const hsv2hex = (h, s, v) => { const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return '#' + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); };
function drawPanel(p) {
  const B = S.brush; const [hh, ss, vv] = hex2hsv(S.fg);
  if (picSw.ver !== S.doc.ver) { const f = flatten(S.doc, Math.min(1, 64 / Math.max(S.doc.w, S.doc.h))), dd = cx(f).getImageData(0, 0, f.width, f.height).data, buckets = new Map(); for (let i = 0; i < dd.length; i += 4) { if (dd[i + 3] < 128) continue; const k = (dd[i] >> 5) << 6 | (dd[i + 1] >> 5) << 3 | (dd[i + 2] >> 5); const e = buckets.get(k) || [0, 0, 0, 0]; e[0] += dd[i]; e[1] += dd[i + 1]; e[2] += dd[i + 2]; e[3]++; buckets.set(k, e); } picSw = { ver: S.doc.ver, list: [...buckets.values()].sort((a, b) => b[3] - a[3]).slice(0, 8).map((e) => '#' + [e[0], e[1], e[2]].map((x) => Math.round(x / e[3]).toString(16).padStart(2, '0')).join('')) }; }
  let h = `<div class="panel"><div class="ph"><h2>Colour</h2><span class="dim">${S.fg.toUpperCase()}</span></div><div class="picker"><div class="sv" id="psv" style="background:linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,${hsv2hex(hh, 1, 1)})"><i style="left:${ss * 100}%;top:${(1 - vv) * 100}%;background:${S.fg}"></i></div><div class="hue" id="phue"><i style="left:${hh / 360 * 100}%"></i></div><div class="row"><input type="text" id="phex" value="${S.fg}" aria-label="Colour code" style="flex:1"><input type="color" id="pnative" value="${S.fg}" aria-label="System colour picker"></div></div>
  <div class="ph"><h2>From this picture</h2></div><div class="swatches">${picSw.list.map((c) => `<button data-c="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}</div>
  <div class="swatches">${SW.map((c) => `<button data-c="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}</div>
  <div class="ph"><h2>Brushes</h2></div><div class="brushes" id="pbr">${Object.entries(PRESETS).map(([k, [n]]) => `<button data-b="${k}" class="${B.preset === k ? 'on' : ''}"><canvas width="240" height="68"></canvas>${n}</button>`).join('')}</div>
  ${sl('bsize', 'Size', B.size, 1, 800, 1, (v) => v + ' px')}${sl('bhard', 'Hardness', Math.round(B.hard * 100), 0, 100, 1, (v) => v + '%')}${sl('bop', 'Opacity', Math.round(B.op * 100), 1, 100, 1, (v) => v + '%')}${sl('bflow', 'Flow', Math.round(B.flow * 100), 1, 100, 1, (v) => v + '%')}${sl('bsp', 'Spacing', Math.round(B.spacing * 100), 2, 100, 1, (v) => v + '%')}${sl('bsm', 'Steady my hand', Math.round(B.smooth * 100), 0, 100, 1, (v) => v + '%')}
  ${tg('bps', 'Pressure changes size', B.pSize, 'With a pen or stylus')}${tg('bpo', 'Pressure changes opacity', B.pOp)}${tg('bpt', 'Tilt to shade', B.tilt, 'Lean the pen over for a wider, softer line')}${sl('bfeel', 'Pen feel', Math.round(B.feel * 100), 0, 100, 1, feelT)}
  <div class="ph"><h2>Fingers</h2></div><div class="seg" id="bfin">${[['auto', 'Auto'], ['draw', 'Draw'], ['pan', 'Move page']].map(([k, n]) => `<button data-v="${k}" class="${S.settings.finger === k ? 'on' : ''}">${n}</button>`).join('')}</div><p class="dim" style="margin:-6px 0 0;font-size:12px">Auto: fingers draw until you use a pen, then they move the page. Flip the pen to erase.</p></div>`;
  p.innerHTML = h;
  const setFg = (c) => { S.fg = c; H.ui(); };
  const sv = $('#psv'), hu = $('#phue');
  const dragOn = (el, f) => { el.onpointerdown = (e) => { el.setPointerCapture(e.pointerId); el._d = 1; f(e); }; el.onpointermove = (e) => el._d && f(e); el.onpointerup = () => { el._d = 0; H.ui(); }; };
  dragOn(sv, (e) => { const r = sv.getBoundingClientRect(); const s = clamp((e.clientX - r.left) / r.width, 0, 1), v = 1 - clamp((e.clientY - r.top) / r.height, 0, 1); S.fg = hsv2hex(hex2hsv(S.fg)[0] || hh, s, v); sv.querySelector('i').style.cssText = `left:${s * 100}%;top:${(1 - v) * 100}%;background:${S.fg}`; $('#rail .fg').style.background = S.fg; });
  dragOn(hu, (e) => { const r = hu.getBoundingClientRect(); const h2 = clamp((e.clientX - r.left) / r.width, 0, 1) * 359.9; const [, s, v] = hex2hsv(S.fg); S.fg = hsv2hex(h2, s || 0.01, v || 0.01); hu.querySelector('i').style.left = h2 / 360 * 100 + '%'; sv.style.background = `linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,${hsv2hex(h2, 1, 1)})`; $('#rail .fg').style.background = S.fg; });
  $('#phex').onchange = (e) => { const v = e.target.value.trim(); if (/^#?[0-9a-f]{6}$/i.test(v)) setFg(v[0] === '#' ? v : '#' + v); };
  $('#pnative').oninput = (e) => setFg(e.target.value);
  p.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => setFg(b.dataset.c)));
  p.querySelectorAll('#pbr button').forEach((b) => { const k = b.dataset.b; drawBrushPreview(b.querySelector('canvas'), k); b.onclick = () => { const [, hard, flow, sp] = PRESETS[k]; Object.assign(B, { preset: k, hard, flow, spacing: sp }); if (!['brush', 'erase'].includes(S.tool)) H.setTool('brush'); H.ui(); }; });
  const bs = (id, k, div = 1) => { const el = $('#' + id); el.oninput = () => { B[k] = +el.value / div; $('#' + id + '-v').textContent = el.value + (id === 'bsize' ? ' px' : '%'); H.render(); }; el.onchange = () => H.ui(); };
  bs('bsize', 'size'); bs('bhard', 'hard', 100); bs('bop', 'op', 100); bs('bflow', 'flow', 100); bs('bsp', 'spacing', 100); bs('bsm', 'smooth', 100);
  $('#bfeel').oninput = (e) => { B.feel = e.target.value / 100; $('#bfeel-v').textContent = feelT(+e.target.value); };
  $('#bpt').onclick = () => { B.tilt = !B.tilt; H.ui(); };
  $('#bfin').onclick = (e) => { const b = e.target.closest('button'); if (b) { S.settings.finger = b.dataset.v; saveSettings(); buildPanel(); } };
  $('#bps').onclick = () => { B.pSize = !B.pSize; H.ui(); }; $('#bpo').onclick = () => { B.pOp = !B.pOp; H.ui(); };
}
function drawBrushPreview(c, k) {
  const g = cx(c); const [, hard, flow, sp] = PRESETS[k]; const W = c.width, Hh = c.height;
  const st = (s) => { const d = Math.ceil(s) + 2, t = mk(d, d), q = cx(t); if (k === 'bristle') { for (let i = 0; i < s * 2; i++) { const a = i * 2.39, r = Math.sqrt(i / (s * 2)) * s / 2; q.fillStyle = `rgba(243,242,245,${0.3 + (i % 5) / 8})`; q.beginPath(); q.arc(d / 2 + Math.cos(a) * r, d / 2 + Math.sin(a) * r, s * 0.05 + 0.5, 0, 6.3); q.fill(); } } else { const gr = q.createRadialGradient(d / 2, d / 2, 0, d / 2, d / 2, s / 2); gr.addColorStop(0, 'rgba(243,242,245,1)'); gr.addColorStop(Math.min(0.99, hard), 'rgba(243,242,245,1)'); gr.addColorStop(1, 'rgba(243,242,245,0)'); q.fillStyle = gr; q.beginPath(); q.arc(d / 2, d / 2, s / 2, 0, 6.3); q.fill(); } return t; };
  for (let i = 0; i <= 60; i++) { const t = i / 60, x = 16 + t * (W - 32), y = Hh / 2 + Math.sin(t * 5.5) * Hh * 0.22, s = (k === 'ink' || k === 'pencil' ? 6 : 22) * (0.4 + 0.6 * Math.sin(t * 3.1)); const stp = st(Math.max(2, s)); g.globalAlpha = Math.min(1, flow * 1.6); for (let j = 0; j < Math.max(1, 1 / sp / 6); j++) g.drawImage(stp, x - stp.width / 2 + j, y - stp.height / 2); }
}
