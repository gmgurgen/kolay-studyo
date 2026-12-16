const { app, BrowserWindow, ipcMain, dialog, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const T = require('./tools');
const M = require('./media');

let win;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 900,
    minHeight: 640,
    title: 'Kolay Stüdyo',
    backgroundColor: '#F6F4EF',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.setMenuBarVisibility(false);
  win.maximize();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('focus', () => win.webContents.send('window-focus'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

app.whenReady().then(() => {
  fs.mkdirSync(M.rootDir(), { recursive: true });
  createWindow();
  M.cleanupTemp();
  T.ensureYtdlp().catch(() => {}); // ilk açılışta arka planda hazırla
  setupAutoUpdate();
});

// ---- Otomatik güncelleme ----
// Yeni sürüm GitHub'da yayınlanınca arka planda sessizce indirilir.
// İndirme bitince kullanıcıya sorulur; "Sonra" derse uygulama kapanırken kurulur.
let pendingUpdate = null;
let updater = null;
ipcMain.handle('update-install', () => {
  if (!updater || !pendingUpdate || busy) return false; // iş sürerken kapatma
  T.cancelAll();
  setImmediate(() => updater.quitAndInstall(true, true)); // sessiz kur, sonra yeniden aç
  return true;
});
function setupAutoUpdate() {
  if (!app.isPackaged) return; // geliştirirken çalışmaz
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); } catch { return; }
  updater = autoUpdater;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;
  autoUpdater.on('error', () => {}); // internet yoksa vb. sessizce geç, kullanıcıyı korkutma
  autoUpdater.on('update-downloaded', (info) => {
    pendingUpdate = { version: info.version };
    if (win) win.webContents.send('update-ready', pendingUpdate);
  });
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 15 * 1000);            // açılıştan biraz sonra
  setInterval(check, 4 * 60 * 60 * 1000);  // açık kalırsa 4 saatte bir
}
ipcMain.handle('update-pending', () => pendingUpdate);
ipcMain.handle('app-version', () => app.getVersion());
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => T.cancelAll()); // pencere kapanınca arkada iş kalmasın

// ---- Yardımcılar ----

let busy = false;
async function job(fn) {
  if (busy) throw new Error('Başka bir iş devam ediyor');
  busy = true;
  try {
    return await fn((p) => win && win.webContents.send('progress', Math.round(p * 1000) / 10));
  } catch (e) {
    throw new Error(friendlyError(e));
  } finally {
    busy = false;
  }
}

function friendlyError(e) {
  if (e.cancelled) return 'IPTAL';
  const s = String((e.stderr || '') + ' ' + (e.message || ''));
  if (/ENOTFOUND|getaddrinfo|network|timed out|Unable to download webpage|HTTP Error 5/i.test(s)) return 'İnternet bağlantısı yok gibi görünüyor. Bağlantıyı kontrol edip tekrar deneyin.';
  if (/Private video|Video unavailable|This video is not available|removed/i.test(s)) return 'Bu video açılamıyor. Silinmiş ya da gizli olabilir.';
  if (/Sign in to confirm your age|age-restricted/i.test(s)) return 'Bu video yaş sınırlı, indirilemiyor.';
  if (/Sign in to confirm you.re not a bot/i.test(s)) return 'YouTube şu an indirmeye izin vermiyor. Biraz sonra tekrar deneyin.';
  if (/No space left|ENOSPC/i.test(s)) return 'Diskte yer kalmamış. Biraz yer açıp tekrar deneyin.';
  if (/Invalid data found|could not find codec|Error opening input|moov atom/i.test(s)) return 'Bu dosya açılamadı. Bozuk ya da desteklenmeyen bir dosya olabilir.';
  console.error(s);
  return 'Bir sorun çıktı. Lütfen tekrar deneyin.';
}

// Hedef dosya zaten varsa sorar. Varsayılan: eskisinin yerine koy (diskte kopya birikmesin).
async function confirmTarget(dest) {
  if (!fs.existsSync(dest)) return dest;
  const r = await dialog.showMessageBox(win, {
    type: 'question',
    title: 'Bu dosya zaten var',
    message: `"${path.basename(dest)}" adında bir dosya zaten var.`,
    detail: 'Eskisinin yerine kaydedersem diskiniz dolmaz. Eskisi silinir.',
    buttons: ['Eskisinin yerine kaydet', 'Yeni bir kopya olarak kaydet', 'Vazgeç'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  if (r.response === 2) return null;
  if (r.response === 0) return dest;
  const ext = path.extname(dest);
  const base = dest.slice(0, -ext.length);
  for (let i = 2; ; i++) {
    const c = `${base} (${i})${ext}`;
    if (!fs.existsSync(c)) return c;
  }
}

// ---- IPC ----

ipcMain.handle('clipboard-youtube', async () => {
  const t = String((await clipboard.readText()) || '').trim();
  return M.isYoutube(t) ? t : null;
});
ipcMain.handle('is-youtube', (_e, t) => M.isYoutube(t));

ipcMain.handle('yt-info', (_e, url) => job(() => M.youtubeInfo(url)));
ipcMain.handle('yt-download', async (_e, url, mode, title) => {
  const dest = await confirmTarget(M.ytTargetFor(mode, title));
  if (!dest) return null;
  return job((p) => M.youtubeDownload(url, mode, dest, p));
});

ipcMain.handle('pick-files', async (_e, kind, multi) => {
  const filters = {
    video: [{ name: 'Videolar', extensions: ['mp4', 'mov', 'mkv', 'avi', 'wmv', 'm4v', 'webm', 'mpg', 'mpeg', '3gp'] }],
    audio: [{ name: 'Müzikler', extensions: ['mp3', 'm4a', 'wav', 'aac', 'wma', 'ogg', 'flac'] }],
    image: [{ name: 'Fotoğraflar', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'] }],
  }[kind];
  const r = await dialog.showOpenDialog(win, {
    title: kind === 'image' ? 'Fotoğrafları seçin' : kind === 'audio' ? 'Bir müzik seçin' : 'Bir video seçin',
    properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
    filters,
  });
  return r.canceled ? [] : r.filePaths;
});

ipcMain.handle('extract-mp3', async (_e, videoPath) => {
  const dest = await confirmTarget(M.musicTargetFor(videoPath));
  if (!dest) return null;
  return job((p) => M.extractMp3(videoPath, dest, p));
});

ipcMain.handle('replace-music', async (_e, videoPath, musicPath) => {
  const dest = await confirmTarget(M.musicSwapTargetFor(videoPath));
  if (!dest) return null;
  return job((p) => M.replaceMusic(videoPath, musicPath, dest, p));
});

const IMG_RE = /\.(jpe?g|png|webp|bmp|gif)$/i;
// Sürüklenen klasörlerin içindeki fotoğrafları da bulur.
ipcMain.handle('pick-folder', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Fotoğrafların olduğu klasörü seçin',
    buttonLabel: 'Bu klasörü ekle',
    properties: ['openDirectory', 'multiSelections'],
  });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('expand-images', (_e, paths) => {
  const out = [];
  const walk = (p, depth) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) {
      if (depth > 3) return;
      for (const n of fs.readdirSync(p)) if (!n.startsWith('.')) walk(path.join(p, n), depth + 1);
    } else if (IMG_RE.test(p)) out.push(p);
  };
  for (const p of paths || []) walk(p, 0);
  return out;
});
ipcMain.handle('read-image', (_e, p) => {
  if (!IMG_RE.test(p)) throw new Error('Fotoğraf değil');
  return fs.readFileSync(p);
});

ipcMain.handle('media-duration', (_e, file) => T.mediaDuration(file));

ipcMain.handle('slide-target', async (_e, title) => confirmTarget(M.slideTargetFor(title)));
ipcMain.handle('slide-begin', () => M.slideBegin());
ipcMain.handle('slide-frame', (_e, i, data) => M.slideFrame(i, data));
ipcMain.handle('slide-render', (_e, opts) => job((p) => M.slideRender(opts, p)));

ipcMain.handle('cancel', () => { T.cancelAll(); return true; });
ipcMain.handle('open-folder', () => shell.openPath(M.rootDir()));
ipcMain.handle('show-file', (_e, f) => shell.showItemInFolder(f));
ipcMain.handle('open-file', (_e, f) => shell.openPath(f));

// Sadece geliştirme: KS_SHOT=klasör verilirse ekranları sırayla gezip görüntü alır.
if (process.env.KS_SHOT && !app.isPackaged) {
  app.setPath('documents', path.join(process.env.KS_SHOT, 'docs'));
  app.whenReady().then(() => setTimeout(async () => {
    const dir = process.env.KS_SHOT;
    win.webContents.on('console-message', (e) => console.log('CONSOLE', e.level, e.message, e.lineNumber));
    win.webContents.reload();
    await new Promise((r) => setTimeout(r, 1500));
    const steps = JSON.parse(fs.readFileSync(path.join(dir, 'steps.json'), 'utf8'));
    for (const s of steps) {
      if (s.size) { win.unmaximize(); win.setMinimumSize(400, 400); win.setContentSize(s.size[0], s.size[1]); }
      try { if (s.js) { const r = await win.webContents.executeJavaScript(s.js); if (typeof r === "string") console.log("RESULT", r); } } catch (e) { console.log('STEP ERR', e.message); }
      await new Promise((r) => setTimeout(r, s.wait || 800));
      if (s.shot) { win.show(); win.focus(); fs.writeFileSync(path.join(dir, s.shot), (await win.webContents.capturePage()).toPNG()); console.log('SHOT', s.shot); }
    }
    app.quit();
  }, 1500));
}
