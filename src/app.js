import { S, H, isCoarse, esc } from './state.js';
import { Doc, mk, cx, cloneC, composite, flatten, clamp, CAT, BLENDS, replaceCanvases, PixelEdit, defaultText, defaultFx, fontStr } from './core.js';
import { TOOLS, T, cancelTool, PRESETS, startTransform, commitTransform, applyCrop, RATIOS, retryRemove, fillHole } from './tools.js';
import { selEdges, selectAll, deselect, invertSel, featherSel, growSel, selFromLayer, selFromCanvas, selBounds } from './select.js';
import { ic, logo } from './icons.js';
import { buildPanel, layerThumbs } from './panels.js';
import * as D from './dialogs.js';
import * as IO from './io.js';
import { subjectMask, modelReady, modelInfo } from './ai.js';

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'), stage = $('#stage'), under = $('#under'), view = $('#view'), over = $('#over');
export const VERSION = '1.0.0';
document.body.classList.toggle('mac', /Mac/.test(navigator.platform) && !!IO.NATIVE);
if (IO.NATIVE && !/Mac/.test(navigator.platform)) document.body.classList.add('wincaption');
if (S.platform === 'android') S.settings.model = 'fast';
try { Object.assign(S.settings, JSON.parse(localStorage.getItem('pigment.settings') || '{}')); } catch {}
export const saveSettings = () => { try { localStorage.setItem('pigment.settings', JSON.stringify(S.settings)); } catch {} };

// ---------- toasts and busy ----------
let toastT; H.toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); };
H.busy = (m) => { $('#busy').hidden = !m; if (m) $('#busyMsg').textContent = m; };

// ---------- rail ----------
function buildRail() {
  const r = $('#rail');
  r.innerHTML = TOOLS.map(([id, name, key, icon]) => `<button class="t" data-tool="${id}" aria-label="${name}" title="${name}${key ? ' (' + key + ')' : ''}">${ic(icon, 19)}</button>`).join('') + `<div class="sw"><button class="fg" aria-label="Foreground colour" title="Foreground colour (X swaps)"></button><button class="bg" aria-label="Background colour" title="Background colour"></button></div>`;
  r.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tool) setTool(b.dataset.tool); else if (b.classList.contains('fg')) { setWs('draw'); } else if (b.classList.contains('bg')) { [S.fg, S.bg] = [S.bg, S.fg]; ui(); } };
}
function setTool(t) {
  if (S.xf && t !== 'move') commitTransform(true);
  if (S.tool === 'crop' && t !== 'crop') { S.crop = null; }
  S.tool = t; if (t === 'subject') { H.selectSubject(); S.tool = 'marquee'; }
  ui(); render();
}
H.setTool = setTool;
function setWs(w) { S.ws = w; $('#stack3d').hidden = w !== 'stack'; if (isCoarse() || innerWidth <= 820) app.classList.add('sheet'); ui(); }

// ---------- view ----------
let W = 1, Hh = 1;
function resize() { const r = stage.getBoundingClientRect(); S.dpr = Math.min(2, devicePixelRatio || 1); W = Math.max(1, Math.round(r.width * S.dpr)); Hh = Math.max(1, Math.round(r.height * S.dpr)); for (const c of [under, view, over]) { c.width = W; c.height = Hh; } render(); }
new ResizeObserver(resize).observe(stage);
function fit() { const d = S.doc; if (!d) return; const r = stage.getBoundingClientRect(); const pad = innerWidth <= 820 ? 16 : 40, bottom = innerWidth <= 820 ? 70 : 76; const z = Math.min((r.width - pad * 2) / d.w, (r.height - pad - bottom) / d.h, 8); S.view = { z, ox: (r.width - d.w * z) / 2, oy: Math.max(pad / 2, (r.height - bottom - d.h * z) / 2) }; render(); ui(); }
H.fit = fit;
function zoomAt(z, sx, sy) { const v = S.view; z = clamp(z, 0.02, 64); const dx = (sx - v.ox) / v.z, dy = (sy - v.oy) / v.z; v.ox = sx - dx * z; v.oy = sy - dy * z; v.z = z; render(); metaUi(); }
const TT = () => ({ z: S.view.z * S.dpr, ox: S.view.ox * S.dpr, oy: S.view.oy * S.dpr });
let rq = false; function render() { if (!rq) { rq = true; requestAnimationFrame(draw); } }
H.render = render;
let showOrig = false;
function draw() {
  rq = false; const d = S.doc; const g = cx(under); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#0D0D0F'; g.fillRect(0, 0, W, Hh);
  if (!d) { cx(view).clearRect(0, 0, W, Hh); cx(over).clearRect(0, 0, W, Hh); return; }
  const t = TT(); const x = t.ox, y = t.oy, w = d.w * t.z, h = d.h * t.z;
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 40 * S.dpr; g.shadowOffsetY = 14 * S.dpr; g.fillStyle = '#26262b'; g.fillRect(x, y, w, h); g.restore();
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); const k = 10 * S.dpr; g.fillStyle = '#323238'; for (let yy = Math.max(y, 0) - ((Math.max(y, 0) - y) % k); yy < Math.min(Hh, y + h); yy += k) for (let xx = Math.max(x, 0) - ((Math.max(x, 0) - x) % k); xx < Math.min(W, x + w); xx += k) if (((Math.round((xx - x) / k) + Math.round((yy - y) / k)) & 1) === 0) g.fillRect(xx, yy, k, k); g.restore();
  if (showOrig && d.hist) { const hide = new Set(d.layers.filter((L) => L.type === 'adjust').map((L) => L.id)); composite(d, view, t, { hide }); }
  else composite(d, view, t, { live: S.live });
  const v = cx(view); v.save(); v.globalCompositeOperation = 'destination-in'; v.fillStyle = '#000'; v.fillRect(x, y, w, h); v.restore();
  drawOver(t);
}
let ants = null, antsKey = '', antPhase = 0;
function drawOver(t) {
  const g = cx(over); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, Hh); const d = S.doc;
  if (d.sel) {
    const key = d.selVer + '|' + t.z + '|' + t.ox + '|' + t.oy + '|' + W + '|' + Hh;
    if (key !== antsKey) { antsKey = key; ants = selEdges(d, W, Hh, t); }
    if (ants) { g.save(); g.globalAlpha = 0.28; g.fillStyle = '#2834BE'; g.fillRect(t.ox, t.oy, d.w * t.z, d.h * t.z); g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1; g.drawImage(ants.c, 0, 0); g.restore();
      const p = ants.pts; g.fillStyle = '#000'; for (let i = 0; i < p.length; i += 2) g.fillRect(p[i], p[i + 1], 1, 1); g.fillStyle = '#fff'; for (let i = 0; i < p.length; i += 2) if (((p[i] + p[i + 1] + antPhase) >> 2) & 1) g.fillRect(p[i], p[i + 1], 1, 1); }
  }
  const tool = T[S.tool]; if (tool?.overlay) tool.overlay(g, t); else if (S.xf) T.move.overlay(g, t);
  if (S.tool === 'clone' && S.cloneSrc) { g.save(); g.strokeStyle = '#fff'; g.lineWidth = 1.5 * S.dpr; const cx0 = t.ox + S.cloneSrc.x * t.z, cy0 = t.oy + S.cloneSrc.y * t.z; g.beginPath(); g.moveTo(cx0 - 9 * S.dpr, cy0); g.lineTo(cx0 + 9 * S.dpr, cy0); g.moveTo(cx0, cy0 - 9 * S.dpr); g.lineTo(cx0, cy0 + 9 * S.dpr); g.stroke(); g.restore(); }
  if (cursor && tool?.cursor && (penHover || !isCoarse())) { const r = tool.cursor() / 2 * t.z; g.save(); g.lineWidth = S.dpr; g.strokeStyle = 'rgba(0,0,0,.7)'; g.beginPath(); g.arc(cursor.x * S.dpr, cursor.y * S.dpr, Math.max(2, r) + S.dpr, 0, 6.283); g.stroke(); g.strokeStyle = '#fff'; g.beginPath(); g.arc(cursor.x * S.dpr, cursor.y * S.dpr, Math.max(2, r), 0, 6.283); g.stroke(); g.restore(); }
}
setInterval(() => { if (S.doc?.sel && document.visibilityState === 'visible' && !matchMedia('(prefers-reduced-motion: reduce)').matches) { antPhase = (antPhase + 1) & 7; drawOver(TT()); } }, 140);

// ---------- pointer input ----------
let cursor = null, penHover = false, active = null, pans = new Map(), pinch = null, spaceDown = false, holdT = null;
const docPt = (e) => { const r = over.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top; return { x: (sx - S.view.ox) / S.view.z, y: (sy - S.view.oy) / S.view.z, sx, sy, pr: e.pointerType === 'pen' ? penCurve(e.pressure) : 1, tl: e.pointerType === 'pen' ? Math.min(1, Math.hypot(e.tiltX || 0, e.tiltY || 0) / 65) : 0 }; };
// Pen feel: 0 = firm (press hard for a full line), 1 = light touch
const penCurve = (p) => Math.pow(clamp(p || 0, 0, 1), Math.pow(2, (0.5 - S.brush.feel) * 3));
let penId = null, penAt = 0;
const fingerPans = () => S.settings.finger === 'pan' || (S.settings.finger !== 'draw' && S.penSeen);
over.addEventListener('pointerdown', (e) => {
  if (!S.doc) return;
  if (e.pointerType === 'pen') { // the pen always wins: a palm or finger already down is dropped
    if (!S.penSeen) { S.penSeen = true; if (S.settings.finger === 'auto' && navigator.maxTouchPoints > 0) H.toast('Pen found. Fingers now move and zoom the page.'); }
    if (active && penId === null) { clearInterval(active.iv); cancelTool(active.tool); active = null; }
    clearTimeout(holdT); holdT = null; pinch = null; pans.clear(); penId = e.pointerId; penAt = Date.now();
  } else if (e.pointerType === 'touch' && (penId !== null || Date.now() - penAt < 400)) return; // palm while drawing
  over.setPointerCapture(e.pointerId); pans.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.pointerType === 'touch' && pans.size === 2) { // two fingers: pan and zoom, cancel the stroke
    if (active) { clearInterval(active.iv); cancelTool(active.tool); active = null; } clearTimeout(holdT); holdT = null;
    const [a, b] = [...pans.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, z: S.view.z, ox: S.view.ox, oy: S.view.oy }; render(); return;
  }
  if (pans.size > 1) return;
  const p = docPt(e); let tool = T[S.tool];
  if (e.button === 1 || spaceDown || e.button === 2 && false) tool = T.hand;
  if (e.pointerType === 'touch' && fingerPans()) tool = T.hand;
  if (e.altKey && S.tool === 'brush') tool = T.pick;
  if (e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32))) { e.penEraser = true; tool = T.erase; } // eraser end
  else if (e.pointerType === 'pen' && e.button === 2) tool = T.pick; // side button picks a colour
  if (e.pointerType === 'touch' && S.tool === 'clone') { holdT = setTimeout(() => { S.cloneSrc = { x: p.x, y: p.y }; H.toast('Clone source set.'); active = null; render(); }, 550); }
  if (!tool) return;
  const started = tool.down(p, e); active = started ? { tool, started } : null;
  if (active && tool.hold) active.iv = setInterval(() => tool.hold(), 40);
  render();
});
over.addEventListener('pointermove', (e) => {
  if (penId !== null && e.pointerId !== penId) return;
  const r = over.getBoundingClientRect(); penHover = e.pointerType === 'pen'; cursor = { x: e.clientX - r.left, y: e.clientY - r.top }; if (pans.has(e.pointerId)) pans.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pans.size >= 2) { const [a, b] = [...pans.values()]; const dd = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top; const z = clamp(pinch.z * dd / pinch.d, 0.02, 64); const px = (pinch.cx - r.left - pinch.ox) / pinch.z, py = (pinch.cy - r.top - pinch.oy) / pinch.z; S.view = { z, ox: mx - px * z, oy: my - py * z }; render(); return; }
  if (holdT && e.pointerType === 'touch') { clearTimeout(holdT); holdT = null; }
  if (active) { const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; for (const ev of (evs.length ? evs : [e])) active.tool.move?.(docPt(ev), ev); }
  else render();
});
const endPtr = (e) => {
  if (penId !== null) { if (e.pointerId !== penId) { pans.delete(e.pointerId); return; } penId = null; penAt = Date.now(); }
  else if (e.pointerType === 'touch' && !pans.has(e.pointerId)) return;
  pans.delete(e.pointerId); clearTimeout(holdT); holdT = null;
  if (pinch) { if (pans.size < 2) pinch = null; metaUi(); return; }
  if (active) { const a = active; active = null; clearInterval(a.iv); a.tool.up?.(docPt(e), e); }
  render();
};
over.addEventListener('pointerup', endPtr); over.addEventListener('pointercancel', endPtr);
over.addEventListener('pointerleave', () => { cursor = null; render(); });
over.addEventListener('contextmenu', (e) => e.preventDefault());
over.addEventListener('wheel', (e) => {
  if (!S.doc) return; e.preventDefault(); const r = over.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
  const mouse = e.deltaMode === 1 || (Math.abs(e.deltaY) >= 50 && e.deltaX === 0 && Number.isInteger(e.deltaY));
  if (e.ctrlKey || e.metaKey || e.altKey || mouse) zoomAt(S.view.z * Math.exp(-e.deltaY * (e.ctrlKey && !mouse ? 0.01 : 0.0018)), sx, sy);
  else { S.view.ox -= e.deltaX; S.view.oy -= e.deltaY; render(); }
}, { passive: false });
over.addEventListener('dblclick', (e) => { if (S.tool === 'hand') fit(); if (S.tool === 'crop') applyCrop(); if (S.xf) commitTransform(true); });

// ---------- UI refresh ----------
function metaUi() { const d = S.doc; $('#docName').textContent = d ? d.name + (d.saved ? '' : ' •') : 'Pigment'; $('#docMeta').textContent = d ? `${d.w} × ${d.h} px · ${Math.round(S.view.z * 100)}% · ${d.layers.length} layer${d.layers.length === 1 ? '' : 's'}` : ''; }
function ui() {
  app.classList.toggle('nodoc', !S.doc);
  document.querySelectorAll('#rail .t').forEach((b) => b.classList.toggle('on', b.dataset.tool === S.tool));
  const sw = $('#rail .sw'); if (sw) { sw.querySelector('.fg').style.background = S.fg; sw.querySelector('.bg').style.background = S.bg; }
  document.querySelectorAll('#ws button').forEach((b) => b.classList.toggle('on', b.dataset.ws === S.ws));
  over.style.cursor = { hand: 'grab', move: 'move', text: 'text', pick: 'crosshair' }[S.tool] || (T[S.tool]?.cursor && !isCoarse() ? 'none' : 'crosshair');
  metaUi(); ctxBar(); buildPanel(); ink(); stack3d();
}
H.ui = ui;
let layersT = 0; H.layers = () => { cancelAnimationFrame(layersT); layersT = requestAnimationFrame(() => { metaUi(); buildPanel(); ink(); stack3d(); }); };

// ---------- tool options bar ----------
const opt = (k, label, min, max, step, fmt = (v) => v, obj = S.opt) => `<label class="opt">${label}<input type="range" data-o="${k}" data-obj="${obj === S.brush ? 'b' : 'o'}" min="${min}" max="${max}" step="${step}" value="${obj[k]}"><b>${fmt(obj[k])}</b></label>`;
const seg = (k, opts) => `<div class="seg" data-seg="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${S.opt[k] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const tog = (k, l) => `<button class="btn ${S.opt[k] ? 'on' : ''}" data-tog="${k}">${S.opt[k] ? ic('check', 15, 2.2) : ''}${l}</button>`;
const sep = '<span class="sep"></span>';
const px = (v) => Math.round(v) + ' px', pct = (v) => Math.round(v * 100) + '%';
function ctxBar() {
  const c = $('#ctx'); if (!S.doc) { c.innerHTML = ''; return; }
  const tool = TOOLS.find((t) => t[0] === S.tool); let h = `<span class="name">${tool ? tool[1] : ''}</span>${sep}`;
  const b = S.brush;
  const brushOpts = opt('size', 'Size', 1, 600, 1, px, b) + opt('hard', 'Hardness', 0, 1, 0.01, pct, b) + opt('op', 'Opacity', 0.01, 1, 0.01, pct, b) + opt('flow', 'Flow', 0.01, 1, 0.01, pct, b);
  switch (S.tool) {
    case 'move': h += S.xf ? `<button class="pri" data-act="xfOk">Apply</button><button class="btn" data-act="xfCancel">Cancel</button>${sep}<span class="dim" style="font-size:12.5px;white-space:nowrap">Drag corners to resize, just outside them to rotate. Shift: free resize.</span>` : `${tog('autoSel', 'Pick layer on click')}<button class="btn" data-act="transform">${ic('transform', 16)}Transform</button><button class="btn" data-act="fit">Fit</button>`; break;
    case 'marquee': h += seg('shape', [['rect', 'Rectangle'], ['ellipse', 'Ellipse']]) + sep + seg('selMode', [['new', 'New'], ['add', 'Add'], ['sub', 'Take away']]) + sep + opt('feather', 'Feather', 0, 100, 1, px) + selActs(); break;
    case 'lasso': h += seg('selMode', [['new', 'New'], ['add', 'Add'], ['sub', 'Take away']]) + sep + opt('feather', 'Feather', 0, 100, 1, px) + selActs(); break;
    case 'wand': h += opt('wandTol', 'Tolerance', 0, 160, 1) + tog('contig', 'Touching only') + tog('sampleAll', 'All layers') + sep + seg('selMode', [['new', 'New'], ['add', 'Add'], ['sub', 'Take away']]) + selActs(); break;
    case 'crop': h += `<select data-sel="cropRatio" aria-label="Ratio">${Object.keys(RATIOS).map((k) => `<option value="${k}" ${S.opt.cropRatio === k ? 'selected' : ''}>${k === 'free' ? 'Free' : k === 'orig' ? 'Original ratio' : k}</option>`).join('')}</select><button class="pri" data-act="cropOk">Crop</button><button class="btn" data-act="cropCancel">Reset</button>`; break;
    case 'remove': h += opt('removeSize', 'Size', 6, 600, 1, px) + sep + `<span class="dim" style="font-size:12.5px;white-space:nowrap">Paint over anything you want gone. Runs on this device.</span>` + (S.lastRemove ? `${sep}<button class="btn" data-act="retry">Try again</button>` : '') + (S.doc.sel ? `${sep}<button class="btn" data-act="removeSel">Remove selection</button>` : ''); break;
    case 'heal': h += opt('healSize', 'Size', 4, 300, 1, px) + sep + `<span class="dim" style="font-size:12.5px;white-space:nowrap">Click spots, dust or blemishes.</span>`; break;
    case 'clone': h += opt('size', 'Size', 1, 600, 1, px, b) + opt('hard', 'Hardness', 0, 1, 0.01, pct, b) + opt('op', 'Opacity', 0.01, 1, 0.01, pct, b) + tog('cloneAll', 'All layers') + sep + `<span class="dim" style="font-size:12.5px;white-space:nowrap">${isCoarse() ? 'Long-press' : 'Alt-click'} to set where to copy from</span>`; break;
    case 'brush': case 'erase': h += brushOpts + sep + `<button class="btn ${b.pSize ? 'on' : ''}" data-btog="pSize">Pen pressure</button>` + opt('smooth', 'Steady', 0, 1, 0.01, pct, b) + (S.doc.active?.mask || S.doc.active?.type === 'adjust' ? sep + tog('maskEdit', 'Paint on mask') : ''); break;
    case 'grad': h += seg('gradMode', [['linear', 'Linear'], ['radial', 'Radial'], ['fill', 'Fill']]) + sep + seg('gradTo', [['bg', 'To 2nd colour'], ['clear', 'To clear']]) + (S.opt.gradMode === 'fill' ? opt('fillTol', 'Tolerance', 0, 160, 1) : ''); break;
    case 'dodge': h += seg('dodgeMode', [['dodge', 'Lighten'], ['burn', 'Darken']]) + sep + opt('size', 'Size', 1, 600, 1, px, b) + opt('dodgeExp', 'Strength', 0.01, 1, 0.01, pct); break;
    case 'liquify': h += seg('liqMode', [['push', 'Push'], ['swell', 'Swell'], ['shrink', 'Shrink'], ['twirl', 'Twirl']]) + sep + opt('size', 'Size', 4, 800, 1, px, b) + opt('liqStr', 'Strength', 0.05, 1, 0.01, pct); break;
    case 'shape': h += seg('shapeKind', [['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['line', 'Line']]) + sep + tog('shapeFill', 'Filled') + opt('shapeRadius', 'Corners', 0, 300, 1, px) + opt('shapeStroke', 'Line', 1, 120, 1, px); break;
    case 'text': h += `<span class="dim" style="font-size:12.5px;white-space:nowrap">Click to add text, or click text to edit it. Styles are in the panel.</span>${sep}<button class="btn" data-act="newText">${ic('plus', 15)}Add text</button>`; break;
    case 'pick': h += `<span class="dim" style="font-size:12.5px">Click the picture to pick a colour</span>`; break;
    case 'hand': h += `<button class="btn" data-act="fit">Fit</button><button class="btn" data-act="z100">100%</button><button class="btn" data-act="zin">${ic('plus', 15)}</button><button class="btn" data-act="zout">${ic('dots', 15)}</button>`; break;
  }
  h += `${sep}<button class="btn" data-act="orig" title="Show the picture without adjustments (\\)">${showOrig ? 'Show edit' : 'Before'}</button>`;
  c.innerHTML = h;
}
const selActs = () => S.doc?.sel ? `${sep}<button class="btn" data-act="selMask">Mask layer</button><button class="btn" data-act="selCopy">To new layer</button><button class="btn" data-act="deselect">Deselect</button>` : `${sep}<button class="btn" data-act="subject">${ic('subject', 16)}Select subject</button>`;
$('#ctx').addEventListener('input', (e) => { const i = e.target; if (i.dataset.o) { const o = i.dataset.obj === 'b' ? S.brush : S.opt; o[i.dataset.o] = +i.value; i.nextElementSibling.textContent = i.closest('label').querySelector('b').textContent = fmtOpt(i.dataset.o, +i.value); render(); } });
const fmtOpt = (k, v) => ['size', 'feather', 'removeSize', 'healSize', 'shapeRadius', 'shapeStroke'].includes(k) ? px(v) : ['hard', 'op', 'flow', 'smooth', 'dodgeExp', 'liqStr'].includes(k) ? pct(v) : String(v);
$('#ctx').addEventListener('change', (e) => { const s = e.target; if (s.dataset.sel) { S.opt[s.dataset.sel] = s.value; if (s.dataset.sel === 'cropRatio') { T.crop.init(); const r = RATIOS[s.value] === 'orig' ? S.doc.w / S.doc.h : RATIOS[s.value]; if (r) { const c = S.crop; if (c.w / c.h > r) { c.x += (c.w - c.h * r) / 2; c.w = c.h * r; } else { c.y += (c.h - c.w / r) / 2; c.h = c.w / r; } } render(); } } });
$('#ctx').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.closest('[data-seg]')) { S.opt[b.closest('[data-seg]').dataset.seg] = b.dataset.v; ctxBar(); render(); return; }
  if (b.dataset.tog) { S.opt[b.dataset.tog] = !S.opt[b.dataset.tog]; ctxBar(); render(); return; }
  if (b.dataset.btog) { S.brush[b.dataset.btog] = !S.brush[b.dataset.btog]; ctxBar(); return; }
  const a = b.dataset.act; if (a) cmd(a);
});

// ---------- 3D stack ----------
export function stackSheets(host, w, gap, small) {
  const d = S.doc; if (!d) { host.innerHTML = ''; return; }
  const n = d.layers.length, hh = w * d.h / d.w, thumbs = layerThumbs(d, small ? 120 : 360);
  host.innerHTML = d.layers.map((L, i) => `<div class="sheet3d ${L.id === d.activeId ? 'on' : ''}" data-id="${L.id}" style="width:${w}px;height:${hh}px;margin:${-hh / 2}px 0 0 ${-w / 2}px;transform:translateY(${-(i - (n - 1) / 2) * gap}px) rotateX(58deg) rotateZ(-36deg);opacity:${L.vis ? 1 : 0.25}"></div>`).join('') + (small ? '' : d.layers.map((L, i) => `<div class="lbl" style="left:calc(50% + ${w * 0.62}px);top:calc(50% + ${-(i - (n - 1) / 2) * gap - 8}px)"><b style="font-weight:${L.id === d.activeId ? 650 : 500};color:${L.id === d.activeId ? 'var(--acc)' : 'inherit'}">${esc(L.name)}</b><small>${L.type === 'adjust' ? 'Adjustment' : L.type === 'text' ? 'Text' : L.mask ? 'Pixels with mask' : 'Pixels'}, ${Math.round(L.op * 100)}%</small></div>`).join(''));
  host.querySelectorAll('.sheet3d').forEach((el) => { const c = thumbs.get(+el.dataset.id); if (c) el.appendChild(c); el.onclick = () => { d.activeId = +el.dataset.id; H.layers(); ctxBar(); }; });
}
let spread = 60;
function stack3d() { if (S.ws !== 'stack' || !S.doc) return; const host = $('#stack3d'); const r = stage.getBoundingClientRect(); const w = Math.min(520, r.width * 0.42); const gap = Math.min(spread, (r.height - 220) / Math.max(1, S.doc.layers.length)); host.innerHTML = '<div style="position:absolute;inset:0;transform:translateX(-12%)"></div>'; stackSheets(host.firstChild, w, gap); }
export const setSpread = (v) => { spread = v; stack3d(); };

// ---------- ink line ----------
function ink() {
  const bar = $('#inkbar'), d = S.doc; if (!d) { bar.innerHTML = ''; return; }
  const line = d.hist.line(), cur = d.hist.cur, ci = line.indexOf(cur);
  bar.innerHTML = line.map((n, i) => `<button data-n="${n.id}" class="${n === cur ? 'cur' : i > ci ? 'fut' : ''}" style="background:${CAT[n.cat] || '#888'}" title="${esc(n.label)}" aria-label="${esc(n.label)}${n === cur ? ', current' : ''}">${i === 0 || n === cur || i % Math.max(1, Math.ceil(line.length / 9)) === 0 ? `<span>${esc(n.label)}</span>` : ''}</button>`).join('');
  bar.scrollLeft = bar.scrollWidth;
  $('#verBtn').textContent = d.hist.branches() > 1 ? `Versions (${d.hist.branches()})` : 'Versions';
}
$('#inkbar').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const d = S.doc; d.hist.goto(d.hist.nodes.get(+b.dataset.n)); afterHist(); };
function afterHist() { if (S.xf) { S.xf = null; S.live = null; } render(); H.layers(); ctxBar(); }
H.afterHist = afterHist;

// ---------- documents ----------
export function setDoc(doc, label = 'Opened') {
  S.doc = doc; S.xf = null; S.live = null; S.crop = null; S.lastRemove = null; doc.hist.reset(label); doc.saved = true; doc.hist.on(() => { ink(); metaUi(); });
  if (!doc.activeId && doc.layers.length) doc.activeId = doc.layers[doc.layers.length - 1].id;
  app.classList.remove('nodoc'); requestAnimationFrame(() => { resize(); fit(); ui(); });
}
H.setDoc = setDoc;
export function newDoc(w, h, bgc, name) { const d = new Doc(w, h, name || 'Untitled'); const c = mk(w, h); if (bgc && bgc !== 'clear') { const g = cx(c); g.fillStyle = bgc; g.fillRect(0, 0, w, h); } d.addPixel(bgc === 'clear' ? 'Layer 1' : 'Background', c); setDoc(d, 'New'); }
export async function openFiles(files) {
  for (const f of files) {
    try {
      H.busy('Opening ' + f.name); const buf = f.data || await f.arrayBuffer();
      if (S.doc && !/\.(pigment|psd)$/i.test(f.name) && S.addAsLayer !== false && f.asLayer) { const c = await IO.decodeImage(buf, f.name); addImageLayer(c, IO.baseName(f.name)); continue; }
      const r = await IO.openAny(buf, f.name); r.doc.path = f.path || null; if (/\.pigment$/i.test(f.name)) r.doc.storeId = f.storeId || null; setDoc(r.doc);
      if (f.path && IO.NATIVE) IO.NATIVE.addRecent({ path: f.path, name: f.name, thumb: await thumbUrl(r.doc) });
      if (r.rep) D.importReport(r.rep, f.name);
    } catch (e) { console.error(e); H.toast('Could not open ' + f.name + ': ' + (e.message || e)); }
  }
  H.busy(false);
}
H.openFiles = openFiles;
function addImageLayer(c, name) { const d = S.doc; const mb = d.meta(); const x = Math.round((d.w - c.width) / 2), y = Math.round((d.h - c.height) / 2); d.addPixel(name || 'Pasted', c, x, y); d.hist.push('Add ' + (name || 'picture'), 'layer', [], mb, d.meta()); render(); H.layers(); }
H.addImageLayer = addImageLayer;
async function thumbUrl(doc) { const c = flatten(doc, Math.min(1, 360 / Math.max(doc.w, doc.h))); return c.toDataURL('image/jpeg', 0.8); }
export async function save(as = false) {
  const d = S.doc; if (!d) return; commitTransform(true);
  H.busy('Saving'); try {
    const buf = await IO.savePigment(d); const name = d.name + '.pigment';
    if (IO.NATIVE) { let p = !as && d.path && /\.pigment$/i.test(d.path) ? d.path : await IO.NATIVE.saveDialog(name); if (!p) { H.busy(false); return; } await IO.NATIVE.writeFile(p, buf); d.path = p; d.name = IO.baseName(p.split(/[\\/]/).pop()); IO.NATIVE.addRecent({ path: p, name: d.name + '.pigment', thumb: await thumbUrl(d) }); }
    else { d.storeId = d.storeId || 'p' + Date.now(); await IO.storePut({ id: d.storeId, name: d.name, time: Date.now(), thumb: await thumbUrl(d), w: d.w, h: d.h, bytes: buf }); if (as || S.platform === 'web') await IO.saveBytes(buf, name); }
    d.saved = true; metaUi(); H.toast('Saved ' + d.name);
  } catch (e) { H.toast('Could not save: ' + (e.message || e)); }
  H.busy(false);
}
async function openDialog() {
  if (IO.NATIVE) { const fs = await IO.NATIVE.openDialog(); if (fs?.length) openFiles(fs.map((f) => ({ name: f.name, path: f.path, data: f.data }))); return; }
  const inp = $('#fileIn'); inp.value = ''; inp.onchange = () => openFiles([...inp.files]); inp.click();
}
async function placeDialog() {
  if (IO.NATIVE) { const fs = await IO.NATIVE.openDialog(); for (const f of fs || []) { const c = await IO.decodeImage(f.data, f.name); addImageLayer(c, IO.baseName(f.name)); } return; }
  const inp = $('#fileIn'); inp.value = ''; inp.onchange = async () => { for (const f of inp.files) { const c = await IO.decodeImage(await f.arrayBuffer(), f.name); addImageLayer(c, IO.baseName(f.name)); } }; inp.click();
}
function goHome() { if (S.doc && !S.doc.saved && !confirm('Leave without saving? Your changes since the last save will be lost.')) return; commitTransform(false); S.doc = null; D.home(); ui(); render(); }

// ---------- layer actions ----------
export function layerAct(a, id) {
  const d = S.doc; if (!d) return; const L = id ? d.layer(id) : d.active; const h = d.hist;
  switch (a) {
    case 'new': h.meta('New layer', 'layer', () => { const nL = d.addPixel('Layer ' + (d.layers.length + 1), mk(d.w, d.h)); }); break;
    case 'dup': if (!L) return; h.meta('Duplicate ' + L.name, 'layer', () => { const c = structuredClone(L); c.id = undefined; const i = d.layers.indexOf(L); const n = L.type === 'pixel' ? d.addPixel(L.name + ' copy', cloneC(d.px[L.id]), L.x, L.y, i + 1) : L.type === 'text' ? d.addText(structuredClone(L.text), L.x, L.y, i + 1) : d.addAdjust('light', structuredClone(L.adj), i + 1); Object.assign(n, { name: L.name + ' copy', op: L.op, blend: L.blend, vis: L.vis, fx: structuredClone(L.fx), mask: L.mask, mx: L.mx, my: L.my }); if (L.mask && d.mk[L.id]) d.mk[n.id] = cloneC(d.mk[L.id]); }); break;
    case 'del': if (!L) return; if (d.layers.length === 1 && L.type === 'pixel') { H.toast('A document needs at least one layer.'); return; } h.meta('Delete ' + L.name, 'layer', () => { const i = d.layers.indexOf(L); d.layers.splice(i, 1); d.activeId = d.layers[Math.max(0, i - 1)]?.id ?? null; }); break;
    case 'up': case 'down': { if (!L) return; const i = d.layers.indexOf(L), j = a === 'up' ? i + 1 : i - 1; if (j < 0 || j >= d.layers.length) return; h.meta('Reorder', 'layer', () => { d.layers.splice(i, 1); d.layers.splice(j, 0, L); }); break; }
    case 'vis': if (!L) return; h.meta((L.vis ? 'Hide ' : 'Show ') + L.name, 'layer', () => { L.vis = !L.vis; }); break;
    case 'lock': if (!L) return; L.lock = !L.lock; break;
    case 'mask': if (!L) return; if (L.mask) { L.maskOn = !L.maskOn; d.touch(); break; } h.meta('Add mask', 'select', () => { const c = mk(d.w, d.h), g = cx(c); if (d.sel) g.drawImage(d.sel, 0, 0); else { g.fillStyle = '#fff'; g.fillRect(0, 0, d.w, d.h); } d.mk[L.id] = c; L.mask = true; L.maskOn = true; L.mx = 0; L.my = 0; }); if (d.sel) deselect(d); break;
    case 'delMask': if (!L?.mask) return; h.meta('Delete mask', 'select', () => { delete d.mk[L.id]; L.mask = false; S.opt.maskEdit = false; }); break;
    case 'applyMask': { if (!L?.mask || L.type !== 'pixel') return; const c = cloneC(d.px[L.id]), g = cx(c); g.globalCompositeOperation = 'destination-in'; g.drawImage(d.mk[L.id], L.mx - L.x, L.my - L.y); replaceCanvases(d, 'Apply mask', 'select', [[L.id, c]], false, () => { delete d.mk[L.id]; L.mask = false; }); break; }
    case 'invMask': { if (!L?.mask) return; const m = d.mk[L.id], c = mk(m.width, m.height), g = cx(c); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'destination-out'; g.drawImage(m, 0, 0); replaceCanvases(d, 'Invert mask', 'select', [[L.id, c]], true); break; }
    case 'merge': { if (!L) return; const i = d.layers.indexOf(L); const B = d.layers[i - 1]; if (!B || B.type !== 'pixel') { H.toast('Merge down needs a photo or paint layer underneath.'); return; } const sub = new Doc(d.w, d.h); sub.layers = [structuredClone(B), structuredClone(L)]; sub.px = d.px; sub.mk = d.mk; sub.textCache = {};
      const bb = [d.bounds(B), L.type === 'adjust' ? d.bounds(B) : d.bounds(L)]; const x0 = Math.min(bb[0].x, bb[1].x), y0 = Math.min(bb[0].y, bb[1].y), x1 = Math.max(bb[0].x + bb[0].w, bb[1].x + bb[1].w), y1 = Math.max(bb[0].y + bb[0].h, bb[1].y + bb[1].h); sub.layers[0].op = 1; sub.layers[0].blend = 'source-over'; sub.layers[0].vis = true;
      const c = mk(x1 - x0, y1 - y0); composite(sub, c, { z: 1, ox: -x0, oy: -y0 }); replaceCanvases(d, 'Merge down', 'layer', [[B.id, c]], false, () => { B.x = x0; B.y = y0; d.layers.splice(d.layers.indexOf(L), 1); delete d.mk[B.id]; B.mask = false; d.activeId = B.id; }); break; }
    case 'flatten': { const c = flatten(d); replaceCanvases(d, 'Flatten', 'layer', [], false, () => { const n = { ...d.layers[0] }; d.layers = []; d.px = {}; d.mk = {}; const L2 = d.addPixel('Background', c); }); break; }
    case 'raster': { if (!L || L.type !== 'text') return; const s = d.source(L); h.meta('Turn text into pixels', 'type', () => { const i = d.layers.indexOf(L); const n = d.addPixel(L.name, cloneC(s.c), s.x, s.y, i); Object.assign(n, { op: L.op, blend: L.blend, fx: L.fx, mask: L.mask, mx: L.mx, my: L.my }); if (L.mask) d.mk[n.id] = d.mk[L.id]; d.layers.splice(d.layers.indexOf(L), 1); d.activeId = n.id; }); break; }
    case 'adjust': h.meta('Add adjustment', 'colour', () => { const at = d.layers.length; const n = d.addAdjust('light', {}, at); if (d.sel) { const c = mk(d.w, d.h); cx(c).drawImage(d.sel, 0, 0); d.mk[n.id] = c; n.mask = true; } }); setWs('colour'); break;
    case 'fromSel': selFromLayer(d, L); break;
  }
  render(); H.layers(); ctxBar();
}
H.layerAct = layerAct;

// ---------- selection & clipboard actions ----------
let clip = null;
function copySel(cut) {
  const d = S.doc, L = d.active; if (!L || L.type === 'adjust') return null; const s = d.source(L);
  const c = mk(d.w, d.h), g = cx(c); g.drawImage(s.c, s.x, s.y); if (d.sel) { g.globalCompositeOperation = 'destination-in'; g.drawImage(d.sel, 0, 0); }
  const b = selBounds(d) || { x: 0, y: 0, w: d.w, h: d.h }; const out = mk(b.w, b.h); cx(out).drawImage(c, -b.x, -b.y);
  if (cut && L.type === 'pixel' && d.sel) { const e = new PixelEdit(d, [L.id]), lg = cx(d.px[L.id]); lg.save(); lg.globalCompositeOperation = 'destination-out'; lg.drawImage(d.sel, -L.x, -L.y); lg.restore(); e.mark(L.id, { x: b.x - L.x, y: b.y - L.y, w: b.w, h: b.h }); e.commit('Cut', 'retouch'); }
  clip = { c: out, x: b.x, y: b.y }; try { out.toBlob((bl) => navigator.clipboard?.write?.([new ClipboardItem({ 'image/png': bl })]).catch(() => {})); } catch {}
  return clip;
}
function pasteClip(c, x, y, name = 'Pasted') { const d = S.doc; const mb = d.meta(); d.addPixel(name, c, x ?? Math.round((d.w - c.width) / 2), y ?? Math.round((d.h - c.height) / 2)); d.hist.push('Paste', 'layer', [], mb, d.meta()); render(); H.layers(); }
function deleteSel() { const d = S.doc, L = d.active; if (!d.sel || !L) return; if (L.type !== 'pixel') { H.toast('Delete works on photo and paint layers.'); return; } const e = new PixelEdit(d, [L.id]), g = cx(d.px[L.id]); g.save(); g.globalCompositeOperation = 'destination-out'; g.drawImage(d.sel, -L.x, -L.y); g.restore(); e.mark(L.id, { x: 0, y: 0, w: d.px[L.id].width, h: d.px[L.id].height }); e.commit('Delete pixels', 'retouch'); render(); H.layers(); }
function fillSel(color) { const d = S.doc, L = d.active; if (!L || L.type !== 'pixel') { H.toast('Pick a photo or paint layer to fill.'); return; } const c = mk(d.px[L.id].width, d.px[L.id].height), g = cx(c); g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); if (d.sel) { g.globalCompositeOperation = 'destination-in'; g.drawImage(d.sel, -L.x, -L.y); } const e = new PixelEdit(d, [L.id]); cx(d.px[L.id]).drawImage(c, 0, 0); e.mark(L.id, { x: 0, y: 0, w: c.width, h: c.height }); e.commit('Fill', 'paint'); render(); H.layers(); }
async function removeSel() { const d = S.doc, L = d.active; if (!d.sel) { H.toast('Select the area to remove first, or paint over it with Remove object.'); return; } if (!L || L.type !== 'pixel') { H.toast('Pick the photo layer to remove from.'); return; } const bb = selBounds(d); if (!bb) return; const hole = mk(d.w, d.h), g = cx(hole); g.filter = 'blur(2px)'; g.drawImage(d.sel, 0, 0); g.filter = 'none'; g.drawImage(d.sel, 0, 0); const t = { L, c: d.px[L.id], x: L.x, y: L.y }; S.lastRemove = { t, hole, bb, label: 'Remove object', seed: 1 }; deselect(d); await fillHole(d, t, hole, bb, 'Remove object', 1); ctxBar(); }
H.selectSubject = async () => {
  const d = S.doc; if (!d) return; const k = S.settings.model || 'best'; const m = modelInfo(k);
  const ready = await modelReady(k).catch(() => false);
  if (!ready && !(await D.confirmBox('Download the cut-out model?', `Select subject runs on this ${S.platform === 'android' ? 'phone' : 'computer'}, so your pictures are never uploaded. It needs a one-time ${m.mb >= 10 ? Math.round(m.mb) : m.mb} MB download first.`, 'Download'))) return;
  H.busy(ready ? 'Finding the subject' : 'Downloading the cut-out model');
  try { const src = flatten(d, Math.min(1, 2048 / Math.max(d.w, d.h))); const m2 = await subjectMask(src, k, (p) => H.busy(`Downloading the cut-out model, ${Math.round(p * 100)}%`)); H.busy('Finding the subject'); const c = mk(d.w, d.h), g = cx(c); g.imageSmoothingQuality = 'high'; g.drawImage(m2, 0, 0, d.w, d.h); selFromCanvas(d, c, 'new'); H.toast('Subject selected. Mask it, cut it out, or remove the background.'); if (!['marquee', 'lasso', 'wand'].includes(S.tool)) S.tool = 'marquee'; }
  catch (e) { console.error(e); H.toast('Select subject did not work: ' + (e.message || e)); }
  H.busy(false); ui();
};
async function removeBg() { const d = S.doc; await H.selectSubject(); if (!d.sel) return; const L = d.active; if (!L || L.type === 'adjust') return; layerAct('mask'); H.toast('Background hidden with a mask. Paint the mask to fix edges.'); }

// ---------- filters ----------
function filterLayer(label, fn) {
  const d = S.doc, L = d.active; if (!L || L.type !== 'pixel') { H.toast('Filters work on photo and paint layers.'); return; }
  const src = d.px[L.id], out = fn(src); if (d.sel) { const m = cloneC(out), g = cx(m); g.globalCompositeOperation = 'destination-in'; g.drawImage(d.sel, -L.x, -L.y); const r = cloneC(src), rg = cx(r); rg.globalCompositeOperation = 'destination-out'; rg.drawImage(d.sel, -L.x, -L.y); rg.globalCompositeOperation = 'source-over'; rg.drawImage(m, 0, 0); replaceCanvases(d, label, 'retouch', [[L.id, r]]); }
  else replaceCanvases(d, label, 'retouch', [[L.id, out]]); render(); H.layers();
}
const F = {
  blur: (r) => (src) => { const c = mk(src.width, src.height), g = cx(c); g.filter = `blur(${r}px)`; g.drawImage(src, 0, 0); return c; },
  sharpen: (amt, r) => (src) => { const b = F.blur(r)(src), s = cx(src).getImageData(0, 0, src.width, src.height), bd = cx(b).getImageData(0, 0, src.width, src.height).data, d = s.data; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) d[i + k] = d[i + k] + (d[i + k] - bd[i + k]) * amt; const c = mk(src.width, src.height); cx(c).putImageData(s, 0, 0); return c; },
  noise: (a) => (src) => { const s = cx(src).getImageData(0, 0, src.width, src.height), d = s.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * a * 2.55; d[i] += n; d[i + 1] += n; d[i + 2] += n; } const c = mk(src.width, src.height); cx(c).putImageData(s, 0, 0); return c; },
  invert: () => (src) => { const c = mk(src.width, src.height), g = cx(c); g.filter = 'invert(1)'; g.drawImage(src, 0, 0); return c; },
  bw: () => (src) => { const c = mk(src.width, src.height), g = cx(c); g.filter = 'grayscale(1)'; g.drawImage(src, 0, 0); return c; },
  pixelate: (n) => (src) => { const w = Math.max(1, Math.round(src.width / n)), h = Math.max(1, Math.round(src.height / n)), t = mk(w, h); cx(t).drawImage(src, 0, 0, w, h); const c = mk(src.width, src.height), g = cx(c); g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, src.width, src.height); return c; },
};
export function resizeImage(w, h) {
  const d = S.doc, sx = w / d.w, sy = h / d.h; const ch = [];
  for (const L of d.layers) if (L.type === 'pixel') { const s = d.px[L.id], c = mk(Math.max(1, s.width * sx), Math.max(1, s.height * sy)), g = cx(c); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, c.width, c.height); ch.push([L.id, c]); }
  const mch = []; for (const L of d.layers) if (L.mask && d.mk[L.id]) { const s = d.mk[L.id], c = mk(Math.max(1, s.width * sx), Math.max(1, s.height * sy)); cx(c).drawImage(s, 0, 0, c.width, c.height); mch.push([L.id, c]); }
  const mb = d.meta(); const p1 = ch.map(([id, c]) => { const p = { id, mask: false, before: { canvas: d.px[id] }, after: { canvas: c } }; d.px[id] = c; return p; }); const p2 = mch.map(([id, c]) => { const p = { id, mask: true, before: { canvas: d.mk[id] }, after: { canvas: c } }; d.mk[id] = c; return p; });
  d.w = w; d.h = h; for (const L of d.layers) { L.x = Math.round(L.x * sx); L.y = Math.round(L.y * sy); L.mx = Math.round(L.mx * sx); L.my = Math.round(L.my * sy); if (L.type === 'text') L.text.size = Math.max(2, Math.round(L.text.size * (sx + sy) / 2)); } d.textCache = {};
  d.hist.push('Image size', 'file', [...p1, ...p2], mb, d.meta()); d.sel = null; fit(); H.layers();
}
export function canvasSize(w, h, anchor = 'c') { const d = S.doc; const ox = anchor === 'c' ? Math.round((w - d.w) / 2) : 0, oy = anchor === 'c' ? Math.round((h - d.h) / 2) : 0; d.hist.meta('Canvas size', 'file', () => { d.w = w; d.h = h; for (const L of d.layers) { L.x += ox; L.y += oy; L.mx += ox; L.my += oy; } }); d.sel = null; fit(); H.layers(); }

// ---------- commands (palette, keys, buttons) ----------
export const COMMANDS = [
  ['new', 'New document', 'Ctrl N', 'plus', 'file'], ['open', 'Open', 'Ctrl O', 'folder', 'file'], ['place', 'Add a picture as a layer', '', 'image', 'file psd place import'], ['save', 'Save', 'Ctrl S', 'save', 'file'], ['saveAs', 'Save as', 'Ctrl Shift S', 'save', 'file'], ['export', 'Export', 'Ctrl Shift E', 'up', 'file save as png jpg webp psd tiff'], ['home', 'Home', '', 'home', 'close'],
  ['undo', 'Undo', 'Ctrl Z', 'undo', ''], ['redo', 'Redo', 'Ctrl Shift Z', 'redo', 'step forward'], ['versions', 'Versions', '', 'branch', 'history snapshots'],
  ['newLayer', 'New layer', 'Ctrl Shift N', 'plus', 'layer'], ['dup', 'Duplicate layer', 'Ctrl J', 'copy', 'layer via copy'], ['delLayer', 'Delete layer', '', 'trash', 'layer'], ['merge', 'Merge down', 'Ctrl E', 'merge', 'layer'], ['flatten', 'Flatten image', '', 'stack', 'layers'], ['mask', 'Add layer mask', '', 'mask', 'mask'], ['raster', 'Turn text into pixels', '', 'text', 'rasterize'],
  ['adjust', 'Add adjustment layer', '', 'adjust', 'curves levels brightness contrast hue saturation exposure vibrance colour balance'], ['auto', 'Auto fix colour and light', 'Ctrl Shift L', 'spark', 'auto tone auto colour auto contrast'],
  ['selAll', 'Select all', 'Ctrl A', 'marquee', ''], ['deselect', 'Deselect', 'Ctrl D', 'x', ''], ['invertSel', 'Invert selection', 'Ctrl Shift I', 'split', 'inverse'], ['subject', 'Select subject', '', 'subject', 'ai person object'], ['removeBg', 'Remove background', '', 'subject', 'cut out ai'], ['feather', 'Feather selection', 'Shift F6', 'drop', 'soften edge'], ['grow', 'Grow selection by 4 px', '', 'plus', 'expand'], ['shrink', 'Shrink selection by 4 px', '', 'dots', 'contract'],
  ['removeSel', 'Remove selected object', 'Shift Delete', 'wand', 'content-aware fill remove object generative fill'], ['selCopy', 'Selection to new layer', '', 'copy', 'layer via copy'], ['selMask', 'Mask layer with selection', '', 'mask', ''], ['fillFg', 'Fill with main colour', 'Alt Delete', 'bucket', 'fill'], ['delPix', 'Delete selected pixels', 'Delete', 'trash', 'clear'],
  ['transform', 'Transform', 'Ctrl T', 'transform', 'free transform scale rotate'], ['imgSize', 'Image size', 'Ctrl Alt I', 'image', 'resize'], ['canvSize', 'Canvas size', 'Ctrl Alt C', 'crop', ''], ['crop', 'Crop', 'C', 'crop', ''], ['flipH', 'Flip layer sideways', '', 'split', 'mirror horizontal'], ['flipV', 'Flip layer upside down', '', 'split', 'mirror vertical'], ['rot90', 'Rotate image 90°', '', 'redo', 'rotate'],
  ['blur', 'Blur', '', 'drop', 'gaussian blur filter'], ['sharpen', 'Sharpen', '', 'spark', 'unsharp mask filter'], ['noise', 'Add grain', '', 'dots', 'noise filter'], ['invert', 'Invert colours', 'Ctrl I', 'adjust', 'negative'], ['bw', 'Black and white', '', 'adjust', 'desaturate grayscale greyscale'], ['pixelate', 'Pixelate', '', 'grad', 'mosaic'],
  ['fit', 'Fit on screen', 'Ctrl 0', 'search', 'zoom'], ['z100', 'Actual size', 'Ctrl 1', 'search', 'zoom 100'], ['zin', 'Zoom in', 'Ctrl +', 'zoom', ''], ['zout', 'Zoom out', 'Ctrl -', 'zoom', ''], ['orig', 'Show before / after', '\\', 'split', 'compare original'], ['stackView', 'Spread layers apart', 'Tab', 'stack', '3d'],
  ['settings', 'Settings and updates', '', 'gear', 'preferences update about shortcuts'],
];
export async function cmd(a) {
  const d = S.doc;
  const needDoc = !['new', 'open', 'settings', 'home'].includes(a); if (needDoc && !d) return;
  switch (a) {
    case 'new': D.newDialog(); break; case 'open': openDialog(); break; case 'place': placeDialog(); break; case 'save': save(); break; case 'saveAs': save(true); break; case 'export': D.exportDialog(); break; case 'home': goHome(); break;
    case 'undo': if (S.xf) { commitTransform(false); return; } d.hist.undo(); afterHist(); break; case 'redo': d.hist.redo(); afterHist(); break; case 'versions': D.versions(); break;
    case 'newLayer': layerAct('new'); break; case 'dup': if (d.sel) { const c = copySel(false); if (c) pasteClip(c.c, c.x, c.y, 'Copied'); deselect(d); } else layerAct('dup'); break; case 'delLayer': layerAct('del'); break; case 'merge': layerAct('merge'); break; case 'flatten': layerAct('flatten'); break; case 'mask': layerAct('mask'); break; case 'raster': layerAct('raster'); break;
    case 'adjust': layerAct('adjust'); break; case 'auto': H.autoFix(); break;
    case 'selAll': selectAll(d); break; case 'deselect': deselect(d); break; case 'invertSel': invertSel(d); break; case 'subject': H.selectSubject(); break; case 'removeBg': removeBg(); break;
    case 'feather': { const v = await D.prompt('Feather selection', 'Soften the edge by this many pixels', '8'); if (v) featherSel(d, +v); break; } case 'grow': growSel(d, 4); break; case 'shrink': growSel(d, -4); break;
    case 'removeSel': removeSel(); break; case 'retry': retryRemove().then(ctxBar); break;
    case 'selCopy': { const c = copySel(false); if (c) pasteClip(c.c, c.x, c.y, 'Selection'); deselect(d); break; }
    case 'selMask': layerAct('mask'); break; case 'fillFg': fillSel(S.fg); break; case 'delPix': deleteSel(); break;
    case 'transform': startTransform(); break; case 'xfOk': commitTransform(true); break; case 'xfCancel': commitTransform(false); break;
    case 'imgSize': D.sizeDialog('image'); break; case 'canvSize': D.sizeDialog('canvas'); break; case 'crop': setTool('crop'); break; case 'cropOk': applyCrop(); break; case 'cropCancel': S.crop = null; T.crop.init(); render(); break;
    case 'flipH': case 'flipV': { const L = d.active; if (!L || L.type !== 'pixel') { H.toast('Pick a photo or paint layer.'); return; } const s = d.px[L.id], c = mk(s.width, s.height), g = cx(c); if (a === 'flipH') { g.translate(c.width, 0); g.scale(-1, 1); } else { g.translate(0, c.height); g.scale(1, -1); } g.drawImage(s, 0, 0); replaceCanvases(d, a === 'flipH' ? 'Flip sideways' : 'Flip upside down', 'layer', [[L.id, c]]); render(); H.layers(); break; }
    case 'rot90': { const ch = d.layers.filter((L) => L.type === 'pixel').map((L) => { const s = d.px[L.id], c = mk(s.height, s.width), g = cx(c); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(s, 0, 0); return [L.id, c]; }); const mch = d.layers.filter((L) => L.mask && d.mk[L.id]).map((L) => { const s = d.mk[L.id], c = mk(s.height, s.width), g = cx(c); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(s, 0, 0); return [L.id, c]; });
      const mb = d.meta(); const pp = [...ch.map(([id, c]) => { const p = { id, mask: false, before: { canvas: d.px[id] }, after: { canvas: c } }; d.px[id] = c; return p; }), ...mch.map(([id, c]) => { const p = { id, mask: true, before: { canvas: d.mk[id] }, after: { canvas: c } }; d.mk[id] = c; return p; })];
      const H0 = d.h; for (const L of d.layers) { const b = L.type === 'pixel' ? { w: d.px[L.id].height, h: d.px[L.id].width } : { w: 0, h: 0 }; const nx = H0 - L.y - (L.type === 'pixel' ? d.px[L.id].width : 0), ny = L.x; L.x = nx; L.y = ny; if (L.mask) { const mw = d.mk[L.id].width; const mx = H0 - L.my - mw; L.my = L.mx; L.mx = mx; } } [d.w, d.h] = [d.h, d.w]; d.hist.push('Rotate 90°', 'file', pp, mb, d.meta()); d.sel = null; fit(); H.layers(); break; }
    case 'blur': { const v = await D.prompt('Blur', 'Blur radius in pixels', '6'); if (v) filterLayer('Blur', F.blur(+v)); break; }
    case 'sharpen': filterLayer('Sharpen', F.sharpen(0.8, 1.6)); break; case 'noise': filterLayer('Grain', F.noise(10)); break; case 'invert': filterLayer('Invert', F.invert()); break; case 'bw': filterLayer('Black and white', F.bw()); break;
    case 'pixelate': { const v = await D.prompt('Pixelate', 'Block size in pixels', '16'); if (v) filterLayer('Pixelate', F.pixelate(+v)); break; }
    case 'fit': fit(); break; case 'z100': { const r = stage.getBoundingClientRect(); zoomAt(1, r.width / 2, r.height / 2); break; } case 'zin': case 'zout': { const r = stage.getBoundingClientRect(); zoomAt(S.view.z * (a === 'zin' ? 1.25 : 0.8), r.width / 2, r.height / 2); break; }
    case 'orig': showOrig = !showOrig; render(); ctxBar(); break; case 'stackView': setWs(S.ws === 'stack' ? 'edit' : 'stack'); break;
    case 'settings': D.settings(); break; case 'newText': { const doc = S.doc; const t = Object.assign(defaultText(), { color: S.fg, size: Math.max(16, Math.round(Math.min(doc.w, doc.h) / 10)) }); S.textMb = doc.meta(); const L = doc.addText(t, Math.round(doc.w * 0.08), Math.round(doc.h * 0.1)); H.layers(); H.editText(L, true); break; }
  }
  ui();
}
H.cmd = cmd;

// ---------- text editing ----------
let ted = null;
H.editText = (L, fresh) => {
  endText(); const d = S.doc; const ta = document.createElement('textarea'); ta.className = 'textedit'; ta.value = L.text.str; ta.spellcheck = false;
  const mbEdit = fresh ? S.textMb : d.meta(); const before = L.text.str;
  const place = () => { const z = S.view.z, s = d.source(L); ta.style.left = S.view.ox + L.x * z + 'px'; ta.style.top = S.view.oy + L.y * z + 'px'; ta.style.font = fontStr(L.text, z); ta.style.lineHeight = L.text.size * L.text.lh * z + 'px'; ta.style.width = Math.max(60, s.c.width * z - L.text.size * 0.7 * z + 30) + 'px'; ta.style.height = Math.max(L.text.size * z * 1.3, (s.c.height - L.text.size * 0.7) * z) + 'px'; ta.style.letterSpacing = L.text.ls * z + 'px'; ta.style.textAlign = L.text.align; };
  ta.oninput = () => { L.text.str = ta.value; L.name = (ta.value.split('\n')[0] || 'Text').slice(0, 28); d.touch(); place(); render(); };
  ta.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); endText(); } };
  stage.appendChild(ta); place(); const foc = () => { ta.focus(); ta.select(); }; foc(); setTimeout(foc, 0); setTimeout(foc, 120);
  ta.onblur = () => setTimeout(() => { if (ted && ted.ta === ta && document.activeElement !== ta && !ta._keep) endText(); }, 200);
  ted = { ta, L, done: () => { ta.remove(); if (!L.text.str.trim()) { d.setMeta(mbEdit); render(); H.layers(); return; } if (fresh || L.text.str !== before) d.hist.push(fresh ? 'Text' : 'Edit text', 'type', [], mbEdit, d.meta()); H.layers(); }, place };
};
function endText() { if (ted) { const t = ted; ted = null; t.done(); } }
H.endText = endText;
H.placeText = () => ted?.place();

// ---------- keyboard ----------
const keyTool = Object.fromEntries(TOOLS.filter((t) => t[2]).map((t) => [t[2].toLowerCase(), t[0]]));
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input,textarea,select,dialog[open]') && !(e.target.type === 'range')) { if (e.key === 'Escape' && $('#dlg').open) $('#dlg').close(); return; }
  const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
  if (k === 'k' && c) { e.preventDefault(); D.palette(); return; }
  if (c && k === 'n') { e.preventDefault(); return cmd(e.shiftKey ? 'newLayer' : 'new'); }
  if (c && k === 'o') { e.preventDefault(); return cmd('open'); }
  if (!S.doc) return;
  if (c) {
    const m = { z: e.shiftKey ? 'redo' : e.altKey ? 'undo' : 'undo', y: 'redo', s: e.shiftKey ? 'saveAs' : 'save', j: 'dup', e: e.shiftKey ? 'export' : 'merge', t: 'transform', d: 'deselect', a: 'selAll', i: e.shiftKey ? 'invertSel' : e.altKey ? 'imgSize' : 'invert', 0: 'fit', 1: 'z100', '=': 'zin', '+': 'zin', '-': 'zout', l: e.shiftKey ? 'auto' : null, m: 'curves', c: e.altKey ? 'canvSize' : 'copy', x: 'cut', v: 'paste' }[k];
    if (!m) return; e.preventDefault();
    if (m === 'copy') { copySel(false); H.toast('Copied'); return; } if (m === 'cut') { copySel(true); render(); return; } if (m === 'paste') { if (clip) pasteClip(clip.c, clip.x, clip.y); else pasteFromSystem(); return; }
    if (m === 'curves') { setWs('colour'); return; }
    return cmd(m);
  }
  if (e.key === 'Enter') { if (S.xf) commitTransform(true); else if (S.tool === 'crop') applyCrop(); return; }
  if (e.key === 'Escape') { if (S.xf) commitTransform(false); else if (S.tool === 'crop') { S.crop = null; render(); } else if (S.doc.sel) deselect(S.doc); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return cmd(e.shiftKey ? 'removeSel' : e.altKey ? 'fillFg' : S.doc.sel ? 'delPix' : 'delLayer'); }
  if (e.key === 'Tab') { e.preventDefault(); return cmd('stackView'); }
  if (e.key === '\\') return cmd('orig');
  if (e.key === ' ') { spaceDown = true; over.style.cursor = 'grab'; e.preventDefault(); return; }
  if (k === '[' || k === ']') { const B = S.brush; if (S.tool === 'remove') S.opt.removeSize = clamp(Math.round(S.opt.removeSize * (k === ']' ? 1.15 : 0.87)), 4, 600); else if (S.tool === 'heal') S.opt.healSize = clamp(Math.round(S.opt.healSize * (k === ']' ? 1.15 : 0.87)), 4, 300); else B.size = clamp(Math.round(B.size * (k === ']' ? 1.15 : 0.87)) + (k === ']' ? 1 : 0), 1, 800); ctxBar(); render(); return; }
  if (k === 'x') { [S.fg, S.bg] = [S.bg, S.fg]; ui(); return; } if (k === 'd' && !e.shiftKey) { S.fg = '#000000'; S.bg = '#ffffff'; ui(); return; }
  if (S.tool === 'move' && e.key.startsWith('Arrow')) { const L = S.doc.active; if (!L) return; e.preventDefault(); const n = e.shiftKey ? 10 : 1, dx = e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0, dy = e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0; S.doc.hist.meta('Nudge', 'layer', () => { L.x += dx; L.y += dy; L.mx += dx; L.my += dy; }); render(); return; }
  if (/^[0-9]$/.test(k) && S.doc.active) { const L = S.doc.active; S.doc.hist.meta('Opacity', 'layer', () => { L.op = k === '0' ? 1 : +k / 10; }); render(); H.layers(); return; }
  if (keyTool[k]) setTool(keyTool[k]); else if (k === 'z') setTool('hand'); else if (k === 'i') setTool('pick');
});
addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; ui(); } });
async function pasteFromSystem() { try { const items = await navigator.clipboard.read(); for (const it of items) { const t = it.types.find((x) => x.startsWith('image/')); if (t) { const b = await it.getType(t); const c = await IO.decodeImage(await b.arrayBuffer(), 'paste.png'); pasteClip(c); return; } } H.toast('Nothing to paste.'); } catch { H.toast('Copy a picture first, then paste.'); } }
addEventListener('paste', async (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (!f) return; e.preventDefault(); const c = await IO.decodeImage(await f.arrayBuffer(), f.name); if (S.doc) pasteClip(c, undefined, undefined, 'Pasted'); else { const d = new Doc(c.width, c.height, 'Pasted picture'); d.addPixel('Pasted', c); setDoc(d); } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); const fs = [...(e.dataTransfer?.files || [])]; if (!fs.length) return; if (S.doc) fs.forEach((f) => (f.asLayer = !/\.(pigment|psd)$/i.test(f.name))); openFiles(fs); });
addEventListener('beforeunload', (e) => { if (S.doc && !S.doc.saved && !IO.NATIVE) { e.preventDefault(); e.returnValue = ''; } });

// ---------- top bar ----------
$('#homeBtn').innerHTML = logo(34);
$('#homeBtn').onclick = goHome;
$('#ws').onclick = (e) => { const b = e.target.closest('button'); if (b) setWs(b.dataset.ws); };
$('#findBtn').querySelector('.ico').innerHTML = ic('search', 15); $('#findBtn').onclick = () => D.palette();
$('#exportBtn').onclick = () => cmd('export');
$('#tUndo').innerHTML = ic('undo', 18); $('#tRedo').innerHTML = ic('redo', 18); $('#tUndo').onclick = () => cmd('undo'); $('#tRedo').onclick = () => cmd('redo');
$('#verBtn').onclick = () => D.versions();
$('#sheetBtns').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; setWs({ layers: 'edit', colour: 'colour', draw: 'draw' }[b.dataset.sheet]); app.classList.add('sheet'); };
stage.addEventListener('pointerdown', () => { if (innerWidth <= 820) app.classList.remove('sheet'); }, true);

// ---------- native hooks ----------
if (IO.NATIVE) {
  IO.NATIVE.onOpenFile?.((f) => openFiles([f]));
  IO.NATIVE.onUpdate?.((u) => { S.update = u; if (u.state === 'ready') H.toast(`Pigment ${u.version} is ready. Restart from Settings to update.`); });
  IO.NATIVE.onClose?.(async () => { if (S.doc && !S.doc.saved) { const r = await D.choice('Save changes to ' + S.doc.name + '?', 'Your edits since the last save will be lost if you don\u2019t save.', [['save', 'Save'], ['discard', 'Don\u2019t save'], ['cancel', 'Cancel']]); if (r === 'cancel') return false; if (r === 'save') await save(); } return true; });
}
if (S.platform === 'android') IO.CAP.Plugins.App?.addListener('backButton', () => { if ($('#dlg').open) $('#dlg').close(); else if (app.classList.contains('sheet')) app.classList.remove('sheet'); else if (S.doc) goHome(); else IO.CAP.Plugins.App.minimizeApp(); });

buildRail(); D.home(); ui();
if (IO.NATIVE?.pendingFile) IO.NATIVE.pendingFile().then((f) => f && openFiles([f]));
window.__pigment = { S, cmd, setDoc, newDoc, openFiles, layerAct };
