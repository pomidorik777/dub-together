const { app, BrowserWindow, dialog, Menu, session } = require('electron');
const { startHostServer } = require('./host-server.cjs');

let mainWindow = null;
let localServer = null;
let localUrl = '';
let quitting = false;

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 780,
    minHeight: 620,
    title: 'DUB Together — Хост игры',
    backgroundColor: '#0c0d13',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  mainWindow.loadURL(url);
  mainWindow.on('closed', () => { mainWindow = null; });
}

function showError(error) {
  if (quitting) return;
  dialog.showErrorBox('Ошибка запуска DUB Together', String(error?.message || error));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
      callback(permission === 'media' || permission === 'clipboard-read' || permission === 'clipboard-sanitized-write');
    });
    try {
      localServer = await startHostServer(0, '127.0.0.1');
      const port = localServer.address().port;
      localUrl = `http://127.0.0.1:${port}/?dubhost=1`;
      createWindow(localUrl);
    } catch (error) {
      showError(error);
    }
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0 && localUrl) createWindow(localUrl); });
  });
}

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => {
  quitting = true;
  try { localServer?.close(); } catch {}
});
