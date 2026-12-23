// Shared app state and hooks filled in by app.js
export const S = {
  doc: null, tool: 'brush', fg: '#f08a4b', bg: '#2b3a67', ws: 'edit',
  view: { z: 1, ox: 0, oy: 0 }, dpr: 1, live: null, hide: null, xf: null, crop: null,
  brush: { preset: 'soft', size: 40, hard: 0.6, op: 1, flow: 1, spacing: 0.12, pSize: true, pOp: false, smooth: 0.35, tilt: true, feel: 0.5 },
  opt: { selMode: 'new', feather: 0, shape: 'rect', wandTol: 32, contig: true, sampleAll: true, gradMode: 'linear', gradTo: 'bg', fillTol: 32,
    shapeKind: 'rect', shapeFill: true, shapeRadius: 0, shapeStroke: 6, liqMode: 'push', liqStr: 0.5, dodgeMode: 'dodge', dodgeExp: 0.2,
    cropRatio: 'free', cloneAll: false, autoSel: false, text: null, maskEdit: false, removeSize: 70, healSize: 24 },
  cloneSrc: null, platform: 'web', settings: { model: 'best', finger: 'auto' }, penSeen: false,
};
export const H = { render() {}, ui() {}, layers() {}, toast() {}, busy() {}, setTool() {}, panel() {} };
export const isCoarse = () => matchMedia('(pointer:coarse)').matches;
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
