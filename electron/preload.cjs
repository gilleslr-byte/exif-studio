const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  saveJpeg: (name, data) => ipcRenderer.invoke('save-jpeg', { name, data }),
});
