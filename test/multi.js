const { app } = require('electron');
const path = require('path'), fs = require('fs');
const base = process.env.TEST_DIR;
app.setPath('documents', path.join(base, 'docs'));
app.setPath('userData', path.join(base, 'userdata'));
const M = require('../src/media'), T = require('../src/tools');
const { execFileSync } = require('child_process');
const probe = (f) => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'csv=p=0', f]).toString().trim().replace(/\n/g, ' | ');
async function go(name, opts) {
  const frames = fs.readdirSync(path.join(base, 'frames')).sort();
  M.slideBegin();
  frames.forEach((f, i) => M.slideFrame(i, fs.readFileSync(path.join(base, 'frames', f))));
  const t = Date.now();
  const s = await M.slideRender({ count: frames.length, dest: M.slideTargetFor(name), ...opts }, () => {});
  console.log('[TEST]', name, Math.round(fs.statSync(s).size / 1024) + 'KB', (Date.now() - t) + 'ms', probe(s));
}
app.whenReady().then(async () => {
  try {
    const a = path.join(base, 's1.mp3'), b = path.join(base, 's2.m4a');
    // 2 şarkı (10+14-3=21 sn), 5 kare x 3 sn = 15 sn -> müzik kısılır
    await go('iki-sarki', { seconds: 3, musicPaths: [a, b] });
    // fotoğraflar tekrar: 5 kare, 8 sırada x 3 sn = 24 sn > 21 -> müzik de baştan
    await go('tekrar', { seconds: 3, musicPaths: [a, b], order: [0, 1, 2, 3, 4, 0, 1, 2] });
    // müzik yok
    await go('sessiz', { seconds: 3, musicPaths: [] });
  } catch (e) { console.log('[TEST] FAIL', e.message, (e.stderr || '').slice(-1500)); }
  app.quit();
});
