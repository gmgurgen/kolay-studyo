const { app } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const { execSync } = require('child_process');
const base = process.env.TEST_DIR;
app.setPath('documents', path.join(base, 'docs'));
app.setPath('userData', path.join(base, 'userdata'));
const M = require('../src/media');
const T = require('../src/tools');
app.whenReady().then(async () => {
  const url = process.env.URL;
  let maxP = 0, t0;
  const p = M.youtubeDownload(url, 'video', M.ytTargetFor('video', 'Iptal Deneme'), (v) => { maxP = Math.max(maxP, v); });
  setTimeout(() => { t0 = Date.now(); console.log('[TEST] iptal ediliyor, ilerleme', Math.round(maxP * 100) + '%'); T.cancelAll(); }, Number(process.env.WAIT || 25000));
  try { await p; console.log('[TEST] FAIL: bitti, iptal olmadı'); }
  catch (e) { console.log('[TEST] reddedildi:', e.cancelled ? 'cancelled' : e.message, 'sure ms', Date.now() - t0); }
  await new Promise((r) => setTimeout(r, 1500));
  let left = '';
  try { left = execSync("pgrep -fl 'yt-dlp|ffmpeg' || true").toString().trim(); } catch {}
  console.log('[TEST] kalan surec:', left || 'yok');
  console.log('[TEST] kalan gecici:', fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('kolay-')).join(',') || 'yok');
  app.quit();
});
