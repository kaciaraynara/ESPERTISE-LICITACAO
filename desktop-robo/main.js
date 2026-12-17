const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

let mainWindow = null;
let disputaAutorizada = false;

function validarTravaPiso(valorLance, pisoMinimo) {
  const valor = Number(valorLance || 0);
  const piso = Number(pisoMinimo || 0);
  if (piso > 0 && valor < piso) {
    return {
      permitido: false,
      motivo: `Trava Anti-Prejuízo ativada: lance R$ ${valor.toFixed(2)} abaixo do Piso Mínimo (R$ ${piso.toFixed(2)}).`,
    };
  }
  return { permitido: true, motivo: '' };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1520,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: 'Expertise Licitatória — Sala de Disputa Desktop',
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

ipcMain.handle('testar-seguranca-robo', () => {
  const testeAbaixo = validarTravaPiso(95.0, 100.0);
  const testeAcima = validarTravaPiso(100.0, 100.0);
  return {
    ok: !testeAbaixo.permitido && testeAcima.permitido,
    travaBloqueouAbaixo: !testeAbaixo.permitido,
    travaPermitiuNoPiso: testeAcima.permitido,
    detalheBloqueio: testeAbaixo.motivo,
    sessaoIsolada: true,
    credenciaisSalvasNaExpertise: false,
    autorizacaoAtiva: disputaAutorizada,
    timestamp: new Date().toISOString(),
  };
});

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
        message: 'Ação bloqueada: clique em "Ativar Acompanhamento" na barra superior após abrir a disputa.',
      });
    }
    return;
  }

  const check = validarTravaPiso(cmd?.valorLance, cmd?.pisoMinimo);
  if (!check.permitido) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('relay-to-expertise', {
        type: 'PORTAL_BID_EVENT',
        eventType: 'BLOCKED_FLOOR',
        message: check.motivo,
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