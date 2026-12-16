const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  clipboardYoutube: call('clipboard-youtube'),
  isYoutube: call('is-youtube'),
  ytInfo: call('yt-info'),
  ytDownload: call('yt-download'),
  pickFiles: call('pick-files'),
  pickFolder: call('pick-folder'),
  appVersion: call('app-version'),
  updatePending: call('update-pending'),
  installUpdate: call('update-install'),
  onUpdateReady: (fn) => ipcRenderer.on('update-ready', (_e, info) => fn(info)),
  extractMp3: call('extract-mp3'),
  replaceMusic: call('replace-music'),
  mediaDuration: call('media-duration'),
  expandImages: call('expand-images'),
  readImage: call('read-image'),
  slideTarget: call('slide-target'),
  slideBegin: call('slide-begin'),
  slideFrame: call('slide-frame'),
  slideRender: call('slide-render'),
  cancel: call('cancel'),
  openFolder: call('open-folder'),
  showFile: call('show-file'),
  openFile: call('open-file'),
  pathForFile: (f) => webUtils.getPathForFile(f),
  onProgress: (fn) => ipcRenderer.on('progress', (_e, v) => fn(v)),
  onFocus: (fn) => ipcRenderer.on('window-focus', () => fn()),
});
