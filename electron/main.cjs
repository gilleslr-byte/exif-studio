const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'EXIF Studio',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (process.env.ELECTRON_START_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_START_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  ipcMain.handle('save-jpeg', async (_event, { name, data }) => {
    if (!mainWindow || !(data instanceof Uint8Array)) {
      throw new Error('Données JPEG invalides.');
    }
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Enregistrer le JPEG avec EXIF modifiés',
      defaultPath: path.basename(String(name || 'photo-exif.jpg')),
      filters: [{ name: 'Photo JPEG', extensions: ['jpg', 'jpeg'] }],
    });
    if (result.canceled || !result.filePath) {
      return { saved: false, canceled: true };
    }
    await fs.writeFile(result.filePath, Buffer.from(data));
    return { saved: true, canceled: false, filePath: result.filePath };
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
