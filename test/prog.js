const { app } = require('electron');
const path = require('path'), fs = require('fs');
const base = process.env.TEST_DIR;
app.setPath('documents', path.join(base, 'docs'));
app.setPath('userData', path.join(base, 'userdata'));
const M = require('../src/media');
app.whenReady().then(async () => {
  try {
    const url = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
    for (const mode of ['video', 'audio']) {
      const seen = [];
      const v = await M.youtubeDownload(url, mode, M.ytTargetFor(mode, 'Deneme Hayvanat'), p => seen.push(Math.round(p*100)));
      console.log('[TEST]', mode, path.basename(v), fs.statSync(v).size, 'samples', seen.length, 'max', Math.max(...seen));
    }
  } catch (e) { console.log('[TEST] FAIL', e.message, (e.stderr||'').slice(-800)); }
  app.quit();
});
