// 调酒手册 desktop app: one window around the same web build (dist/).
// Network requests from the page go through the main process, so AI
// providers without CORS headers still work and Chromium's network stack keeps
// the system proxy; web links open in the default browser.
const { app, BrowserWindow, ipcMain, Menu, net, safeStorage, screen, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const PAPER = '#efe5cf';
const MAX_REQUEST_CHARS = 2 * 1024 * 1024;
const MAX_RESPONSE_CHARS = 10 * 1024 * 1024;
// Page zoom steps for Ctrl + / Ctrl - (and Ctrl + wheel); Ctrl 0 resets.
const ZOOM_STEPS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
let win = null;

// The window's size, place, maximised state and zoom, kept between runs.
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
function readWindowState() {
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    const number = (value) => (Number.isFinite(value) ? Math.round(value) : undefined);
    const state = {
      width: number(saved.width),
      height: number(saved.height),
      x: number(saved.x),
      y: number(saved.y),
      maximized: saved.maximized === true,
      zoom: ZOOM_STEPS.includes(saved.zoom) ? saved.zoom : 1,
    };
    // Forget the place if it is no longer on a screen (a monitor was unplugged).
    const onScreen = [state.x, state.y, state.width, state.height].every((v) => v !== undefined)
      && screen.getAllDisplays().some(({ workArea: area }) =>
        state.x < area.x + area.width - 100 && state.x + state.width > area.x + 100
        && state.y >= area.y - 20 && state.y < area.y + area.height - 100);
    if (!onScreen) {
      state.x = undefined;
      state.y = undefined;
    }
    return state;
  } catch {
    return { maximized: false, zoom: 1 };
  }
}
function saveWindowState(state) {
  try {
    fs.writeFileSync(stateFile(), JSON.stringify(state));
  } catch {
    /* Opens at the default size next time. */
  }
}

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

// Streamed requests (the bartender's replies): body pieces go to the page as
// http:chunk messages, then a null marks the end. http:cancel stops one.
const streams = new Map();
ipcMain.handle('http:stream', async (event, id, options) => {
  if (!win || event.sender !== win.webContents) return { ok: false, error: 'invalid' };
  const request = validRequest(options);
  if (!request || typeof id !== 'string' || id.length > 64 || streams.has(id)) return { ok: false, error: 'invalid' };
  const controller = new AbortController();
  streams.set(id, controller);
  let timedOut = false;
  let timer;
  // Counts from the last piece received, so a long answer may finish.
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { timedOut = true; controller.abort(); }, request.timeoutMs);
  };
  const send = (text) => { if (!event.sender.isDestroyed()) event.sender.send('http:chunk', id, text); };
  arm();
  try {
    const response = await net.fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      redirect: request.redirect,
      signal: controller.signal,
    });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !response.body || !/text\/event-stream/i.test(contentType)) {
      const text = await response.text();
      if (text.length > MAX_RESPONSE_CHARS) return { ok: false, error: 'network' };
      return { ok: true, status: response.status, body: text, contentType };
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      arm();
      size += value.byteLength;
      if (size > MAX_RESPONSE_CHARS) {
        controller.abort();
        return { ok: false, error: 'network' };
      }
      const text = decoder.decode(value, { stream: true });
      if (text) send(text);
    }
    const rest = decoder.decode();
    if (rest) send(rest);
    send(null);
    return { ok: true, status: response.status };
  } catch {
    return { ok: false, error: timedOut ? 'timeout' : controller.signal.aborted ? 'aborted' : 'network' };
  } finally {
    clearTimeout(timer);
    streams.delete(id);
  }
});
ipcMain.on('http:cancel', (event, id) => {
  if (win && event.sender === win.webContents) streams.get(id)?.abort();
});

// The bartender's API key, encrypted by Windows for this user (DPAPI through
// safeStorage) in the app's data folder instead of the page's localStorage.
const secretFile = () => path.join(app.getPath('userData'), 'api-key.bin');
const fromWindow = (event) => !!win && event.sender === win.webContents;
ipcMain.handle('secret:get', (event) => {
  if (!fromWindow(event) || !safeStorage.isEncryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(fs.readFileSync(secretFile()));
  } catch {
    return null;
  }
});
ipcMain.handle('secret:set', (event, value) => {
  if (!fromWindow(event) || typeof value !== 'string' || !value || value.length > 10000) return false;
  if (!safeStorage.isEncryptionAvailable()) return false;
  try {
    fs.writeFileSync(secretFile(), safeStorage.encryptString(value));
    return true;
  } catch {
    return false;
  }
});
ipcMain.handle('secret:remove', (event) => {
  if (fromWindow(event)) fs.rmSync(secretFile(), { force: true });
});

function createWindow() {
  const state = readWindowState();
  let zoom = state.zoom;
  const width = Math.max(380, state.width ?? 1280);
  const height = Math.max(560, state.height ?? 860);
  win = new BrowserWindow({
    width,
    height,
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
  // Set the saved size again: under Windows display scaling the constructor
  // rounds it up a few pixels, which would grow the window on every launch.
  if (state.x !== undefined && state.y !== undefined) win.setBounds({ x: state.x, y: state.y, width, height });
  else {
    win.setSize(width, height);
    win.center();
  }
  if (state.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', () => {
    // Off by a pixel or two means the size was only rounded, not changed by hand.
    const requested = { x: state.x, y: state.y, width, height };
    const bounds = win.getNormalBounds();
    for (const key of Object.keys(bounds)) {
      if (requested[key] !== undefined && Math.abs(bounds[key] - requested[key]) <= 2) bounds[key] = requested[key];
    }
    saveWindowState({ ...bounds, maximized: win.isMaximized(), zoom });
  });
  win.on('closed', () => { win = null; });

  // There is no menu bar, so the zoom shortcuts are handled here.
  const setZoom = (factor) => {
    zoom = factor;
    win.webContents.setZoomFactor(zoom);
  };
  const stepZoom = (direction) => {
    const at = ZOOM_STEPS.indexOf(zoom);
    const next = Math.min(ZOOM_STEPS.length - 1, Math.max(0, (at < 0 ? ZOOM_STEPS.indexOf(1) : at) + direction));
    setZoom(ZOOM_STEPS[next]);
  };
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return;
    if (input.key === '=' || input.key === '+' || input.code === 'NumpadAdd') stepZoom(1);
    else if (input.key === '-' || input.code === 'NumpadSubtract') stepZoom(-1);
    else if (input.key === '0' || input.code === 'Numpad0') setZoom(1);
    else return;
    event.preventDefault();
  });
  win.webContents.on('zoom-changed', (_event, direction) => stepZoom(direction === 'in' ? 1 : -1));
  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(zoom));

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
