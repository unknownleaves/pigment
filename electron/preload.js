const { contextBridge, ipcRenderer } = require('electron');
let closeHandler = null;
contextBridge.exposeInMainWorld('pigmentNative', {
  platform: process.platform,
  openDialog: () => ipcRenderer.invoke('open-dialog'),
  saveDialog: (name) => ipcRenderer.invoke('save-dialog', name),
  writeFile: (p, data) => ipcRenderer.invoke('write-file', p, data),
  readFile: (p) => ipcRenderer.invoke('read-file', p),
  recents: () => ipcRenderer.invoke('recents'),
  addRecent: (r) => ipcRenderer.invoke('add-recent', r),
  pendingFile: () => ipcRenderer.invoke('pending-file'),
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  updateState: () => ipcRenderer.invoke('update-state'),
  version: () => ipcRenderer.invoke('version'),
  onOpenFile: (cb) => ipcRenderer.on('open-file', (e, f) => cb(f)),
  onUpdate: (cb) => ipcRenderer.on('update', (e, s) => cb(s)),
  onClose: (cb) => { closeHandler = cb; },
  ai: { native: () => ipcRenderer.invoke('ai-native'), ready: (n) => ipcRenderer.invoke('ai-ready', n), run: (n, data, dims) => ipcRenderer.invoke('ai-run', n, data, dims), download: (n, onProgress) => { const f = (e, p) => onProgress?.(p); ipcRenderer.on('download-progress', f); return ipcRenderer.invoke('ai-download', n).finally(() => ipcRenderer.removeListener('download-progress', f)); } },
  download: (u, onProgress) => { const f = (e, p) => onProgress?.(p); ipcRenderer.on('download-progress', f); return ipcRenderer.invoke('download', u).finally(() => ipcRenderer.removeListener('download-progress', f)); },
});
// The main process asks before closing so unsaved work can be saved.
ipcRenderer.on('close-request', async () => { let ok = true; try { if (closeHandler) ok = await closeHandler(); } catch {} ipcRenderer.send('close-answer', ok); });
