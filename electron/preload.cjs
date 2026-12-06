// What the page gets from the desktop shell: HTTP requests made by the main
// process (http:request, http:stream) and the encrypted API key store
// (secret:*). Checked in main.cjs, not here.
const { contextBridge, ipcRenderer } = require('electron');

let streamCount = 0;
contextBridge.exposeInMainWorld('desktop', {
  request: (options) => ipcRenderer.invoke('http:request', options),
  stream: (options, onChunk) => {
    const id = `${Date.now().toString(36)}-${(streamCount += 1)}`;
    let ended;
    const end = new Promise((resolve) => { ended = resolve; });
    const listener = (_event, chunkId, text) => {
      if (chunkId !== id) return;
      if (text === null) ended();
      else onChunk(text);
    };
    ipcRenderer.on('http:chunk', listener);
    const done = ipcRenderer
      .invoke('http:stream', id, options)
      // Resolve only after the last piece has been handed over.
      .then(async (result) => {
        if (result.ok && !('body' in result)) await end;
        return result;
      })
      .finally(() => ipcRenderer.removeListener('http:chunk', listener));
    return { done, cancel: () => ipcRenderer.send('http:cancel', id) };
  },
  secret: {
    get: () => ipcRenderer.invoke('secret:get'),
    set: (key) => ipcRenderer.invoke('secret:set', key),
    remove: () => ipcRenderer.invoke('secret:remove'),
  },
});
