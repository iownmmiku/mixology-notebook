// 调酒手册 desktop app: one window around the same web build (dist/).
// Network requests from the page go through the main process, so AI
// providers without CORS headers still work and Chromium's network stack keeps
// the system proxy; web links open in the default browser.
const { app, BrowserWindow, ipcMain, Menu, net, session, shell } = require('electron');
const path = require('node:path');

const PAPER = '#efe5cf';
const MAX_REQUEST_CHARS = 2 * 1024 * 1024;
const MAX_RESPONSE_CHARS = 10 * 1024 * 1024;
let win = null;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

function webUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

/** Same rule as the bartender settings: HTTPS, or plain HTTP to this machine only. */
function allowedRequestUrl(value) {
  const url = typeof value === 'string' ? webUrl(value) : null;
  if (!url || url.username || url.password) return null;
  if (url.protocol === 'https:') return url;
  return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ? url : null;
}

function validRequest(options) {
  if (!options || typeof options !== 'object') return null;
  const { url, method, headers, body, timeoutMs, redirect } = options;
  const target = allowedRequestUrl(url);
  if (!target || !['GET', 'POST'].includes(method) || !['follow', 'error'].includes(redirect)) return null;
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) return null;
  const entries = Object.entries(headers);
  if (entries.length > 20 || !entries.every(([key, value]) => typeof value === 'string' && !/[\r\n]/.test(key + value))) return null;
  if (body !== undefined && (typeof body !== 'string' || body.length > MAX_REQUEST_CHARS)) return null;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000) return null;
  return { url: target.href, method, headers: Object.fromEntries(entries), body, timeoutMs, redirect };
}

ipcMain.handle('http:request', async (event, options) => {
  if (!win || event.sender !== win.webContents) return { ok: false, error: 'invalid' };
  const request = validRequest(options);
  if (!request) return { ok: false, error: 'invalid' };
  const signal = AbortSignal.timeout(request.timeoutMs);
  try {
    const response = await net.fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      redirect: request.redirect,
      signal,
    });
    const text = await response.text();
    if (text.length > MAX_RESPONSE_CHARS) return { ok: false, error: 'network' };
    return { ok: true, status: response.status, body: text };
  } catch {
    return { ok: false, error: signal.aborted ? 'timeout' : 'network' };
  }
});

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    minHeight: 560,
    show: false,
    backgroundColor: PAPER,
    title: '调酒手册',
    // The installed app takes its icon from the .exe.
    icon: app.isPackaged ? undefined : path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });

  // Recipe sources, release notes and installers open in the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (webUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
    if (webUrl(url)) void shell.openExternal(url);
  });

  void win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // The page needs no camera, notifications or other browser permissions.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  createWindow();
});

app.on('window-all-closed', () => app.quit());
