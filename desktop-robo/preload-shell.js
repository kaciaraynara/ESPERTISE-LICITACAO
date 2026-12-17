const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('expertiseDesktop', {
  setAutorizacao: (ok) => ipcRenderer.invoke('set-autorizacao-disputa', ok),
  getAutorizacao: () => ipcRenderer.invoke('get-autorizacao-disputa'),
  testarSeguranca: () => ipcRenderer.invoke('testar-seguranca-robo'),
  onRelayToExpertise: (cb) => ipcRenderer.on('relay-to-expertise', (_e, data) => cb(data)),
  onRelayToPortal: (cb) => ipcRenderer.on('relay-to-portal', (_e, cmd) => cb(cmd)),
  enviarParaPortal: (cmd) => ipcRenderer.send('expertise-bid-command', cmd),
  sincronizarDoPortal: (data) => ipcRenderer.send('portal-sync-update', data),
});