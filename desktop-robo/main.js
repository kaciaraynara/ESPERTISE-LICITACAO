const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

let mainWindow = null;
let disputaAutorizada = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1520,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: 'Expertise Licitatória — Robô de Lance (Tela Espelhada)',
    backgroundColor: '#081C3A',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload-shell.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.maximize();
}

ipcMain.handle('set-autorizacao-disputa', (_event, autorizado) => {
  disputaAutorizada = Boolean(autorizado);
  return { autorizado: disputaAutorizada };
});

ipcMain.handle('get-autorizacao-disputa', () => ({ autorizado: disputaAutorizada }));

ipcMain.on('portal-sync-update', (_event, payload) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('relay-to-expertise', {
      ...payload,
      autorizado: disputaAutorizada,
      timestamp: Date.now(),
    });
  }
});

ipcMain.on('expertise-bid-command', (_event, cmd) => {
  if (!disputaAutorizada) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('relay-to-expertise', {
        type: 'PORTAL_BID_EVENT',
        eventType: 'BLOCKED_NOT_AUTHORIZED',
        message: 'Disparo bloqueado: clique em "Autorizar Robô" na barra superior após fazer login no portal.',
      });
    }
    return;
  }

  const valor = Number(cmd?.valorLance || 0);
  const piso = Number(cmd?.pisoMinimo || 0);
  if (piso > 0 && valor < piso) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('relay-to-expertise', {
        type: 'PORTAL_BID_EVENT',
        eventType: 'BLOCKED_FLOOR',
        message: `Trava Anti-Prejuízo ativada: lance R$ ${valor.toFixed(2)} abaixo do Piso Mínimo (R$ ${piso.toFixed(2)}).`,
      });
    }
    return;
  }

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('relay-to-portal', cmd);
  }
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});