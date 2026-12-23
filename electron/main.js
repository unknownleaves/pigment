// Pigment desktop shell: window, native file dialogs, recent files and updates.
const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, session, Menu } = require('electron');
const path = require('path'), fs = require('fs'), url = require('url');
let autoUpdater = null; try { autoUpdater = require('electron-updater').autoUpdater; } catch {}

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);
const SRC = path.join(__dirname, '..', 'src');
let win = null, pending = null, updateState = { state: 'idle' }, allowClose = false;
const OPEN_EXT = ['pigment', 'psd', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'tif', 'tiff', 'ico', 'svg'];
const fileArg = (argv) => argv.slice(1).find((a) => !a.startsWith('-') && OPEN_EXT.includes(path.extname(a).slice(1).toLowerCase()) && fs.existsSync(a));
const recentFile = () => path.join(app.getPath('userData'), 'recent.json');
const readRecent = () => { try { return JSON.parse(fs.readFileSync(recentFile(), 'utf8')); } catch { return []; } };
const asFile = (p) => { const b = fs.readFileSync(p); return { name: path.basename(p), path: p, data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (e, argv) => { const f = fileArg(argv); if (win) { if (win.isMinimized()) win.restore(); win.focus(); if (f) win.webContents.send('open-file', asFile(f)); } });
app.on('open-file', (e, p) => { e.preventDefault(); if (win) win.webContents.send('open-file', asFile(p)); else pending = p; });

function createWindow() {
  const mac = process.platform === 'darwin';
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 800, minHeight: 560, backgroundColor: '#0D0D0F', show: false, title: 'Pigment',
    icon: path.join(SRC, 'icon.png'),
    titleBarStyle: mac ? 'hiddenInset' : 'hidden', titleBarOverlay: mac ? false : { color: '#0D0D0F', symbolColor: '#F3F2F5', height: 52 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL('app://pigment/index.html');
  win.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https:\/\//.test(u)) shell.openExternal(u); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith('app://')) { e.preventDefault(); if (/^https:\/\//.test(u)) shell.openExternal(u); } });
  win.on('close', (e) => { if (allowClose) return; e.preventDefault(); win.webContents.send('close-request'); });
}
app.whenReady().then(() => {
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  // Serve the app from its folder, with headers that allow multi-threaded AI.
  protocol.handle('app', async (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname); const f = path.normalize(path.join(SRC, p));
    if (!f.startsWith(SRC)) return new Response('no', { status: 403 });
    const r = await net.fetch(url.pathToFileURL(f).toString());
    const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin');
    if (f.endsWith('.mjs') || f.endsWith('.js')) h.set('Content-Type', 'text/javascript'); if (f.endsWith('.wasm')) h.set('Content-Type', 'application/wasm');
    return new Response(r.body, { status: r.status, headers: h });
  });
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['clipboard-read', 'clipboard-sanitized-write', 'local-fonts'].includes(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => ['clipboard-read', 'clipboard-sanitized-write', 'local-fonts'].includes(perm));
  pending = pending || fileArg(process.argv);
  createWindow(); setupUpdates();
});
app.on('window-all-closed', () => app.quit());

ipcMain.handle('open-dialog', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Pictures and projects', extensions: OPEN_EXT }, { name: 'All files', extensions: ['*'] }] });
  return r.canceled ? [] : r.filePaths.map(asFile);
});
ipcMain.handle('save-dialog', async (e, name) => {
  const ext = path.extname(name).slice(1); const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('pictures'), name), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle('write-file', async (e, p, data) => { const tmp = p + '.saving'; fs.writeFileSync(tmp, Buffer.from(data)); fs.renameSync(tmp, p); return true; });
ipcMain.handle('read-file', async (e, p) => { const b = fs.readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
ipcMain.handle('recents', async () => readRecent().filter((r) => fs.existsSync(r.path)));
ipcMain.handle('add-recent', async (e, r) => { const list = readRecent().filter((x) => x.path !== r.path); list.unshift({ ...r, time: Date.now() }); fs.writeFileSync(recentFile(), JSON.stringify(list.slice(0, 24))); if (process.platform !== 'linux') app.addRecentDocument(r.path); return true; });
ipcMain.handle('pending-file', async () => { const p = pending; pending = null; return p && fs.existsSync(p) ? asFile(p) : null; });
ipcMain.handle('check-update', async () => { if (!autoUpdater || !app.isPackaged) { send({ state: 'none' }); return; } try { await autoUpdater.checkForUpdates(); } catch (e) { send({ state: 'error', msg: String(e.message || e).slice(0, 160) }); } });
ipcMain.handle('install-update', () => { allowClose = true; autoUpdater?.quitAndInstall(false, true); });
ipcMain.handle('update-state', () => updateState);
ipcMain.handle('version', () => app.getVersion());
// ---------- on-device AI (cut-outs) ----------
const MODEL_URL = { 'isnet-general-use': 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx', u2netp: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx' };
const modelPath = (n) => n === 'u2netp' ? path.join(SRC, 'models', 'u2netp.onnx') : path.join(app.getPath('userData'), 'models', n + '.onnx');
let worker = null, wid = 0; const waits = new Map();
function aiWorker() {
  if (worker && worker.connected) return worker;
  const { fork } = require('child_process');
  worker = fork(path.join(__dirname, 'ai-worker.js'), [], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, serialization: 'advanced', stdio: 'ignore' });
  worker.on('message', (m) => { if (!m.id) return; const w = waits.get(m.id); waits.delete(m.id); if (!w) return; m.err ? w.rej(new Error(m.err)) : w.res(m.out); });
  worker.on('exit', () => { for (const w of waits.values()) w.rej(new Error('The AI helper stopped. Please try again.')); waits.clear(); worker = null; });
  return worker;
}
let nativeOk = null;
function nativeAvailable() { if (nativeOk !== null) return nativeOk; try { const d = path.dirname(require.resolve('onnxruntime-node/package.json')).replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep); nativeOk = fs.readdirSync(path.join(d, 'bin')).some((v) => fs.existsSync(path.join(d, 'bin', v, process.platform, process.arch, 'onnxruntime_binding.node'))); } catch { nativeOk = false; } return nativeOk; }
ipcMain.handle('ai-native', () => nativeAvailable());
ipcMain.handle('ai-ready', (e, n) => fs.existsSync(modelPath(n)));
ipcMain.handle('ai-download', async (e, n) => {
  const dest = modelPath(n); fs.mkdirSync(path.dirname(dest), { recursive: true });
  const r = await net.fetch(MODEL_URL[n]); if (!r.ok) throw new Error('Download failed (' + r.status + ')');
  const total = +r.headers.get('content-length') || 0, reader = r.body.getReader(), tmp = dest + '.part', out = fs.createWriteStream(tmp); let got = 0, last = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; out.write(Buffer.from(value)); got += value.length; if (total && Date.now() - last > 200) { last = Date.now(); e.sender.send('download-progress', got / total); } }
  await new Promise((res) => out.end(res)); fs.renameSync(tmp, dest); return true;
});
ipcMain.handle('ai-run', (e, n, data, dims) => new Promise((res, rej) => {
  const id = ++wid; waits.set(id, { res: (o) => res(o.buffer.slice(o.byteOffset, o.byteOffset + o.byteLength)), rej });
  aiWorker().send({ id, model: modelPath(n), data: new Float32Array(data), dims });
}));
app.on('before-quit', () => { try { worker?.kill(); } catch {} });
ipcMain.on('close-answer', (e, ok) => { if (ok && win) { allowClose = true; win.close(); } });
// Model downloads go through the main process (GitHub downloads don't allow browser requests).
ipcMain.handle('download', async (e, u) => {
  const r = await net.fetch(u); if (!r.ok) throw new Error('Download failed (' + r.status + ')');
  const total = +r.headers.get('content-length') || 0, reader = r.body.getReader(), parts = []; let got = 0, last = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; if (total && Date.now() - last > 200) { last = Date.now(); e.sender.send('download-progress', got / total); } }
  const b = Buffer.concat(parts); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
});

function send(s) { updateState = { ...updateState, ...s }; win?.webContents.send('update', updateState); }
function setupUpdates() {
  if (!autoUpdater || !app.isPackaged) return;
  autoUpdater.autoDownload = process.platform !== 'darwin'; autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (i) => send({ state: process.platform === 'darwin' ? 'available' : 'downloading', version: i.version }));
  autoUpdater.on('update-not-available', () => send({ state: 'none' }));
  autoUpdater.on('download-progress', (p) => send({ state: 'downloading', pct: p.percent }));
  autoUpdater.on('update-downloaded', (i) => send({ state: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => send({ state: 'error', msg: String(e.message || e).slice(0, 160) }));
  setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 8000);
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 6 * 3600e3);
}
