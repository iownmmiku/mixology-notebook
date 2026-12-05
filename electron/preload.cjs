// The only thing the page gets from the desktop shell: HTTP requests made by
// the main process (see http:request in main.cjs). Checked there, not here.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  request: (options) => ipcRenderer.invoke('http:request', options),
});
