const { app } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const base = process.env.TEST_DIR;
app.setPath('documents', path.join(base, 'docs'));
app.setPath('userData', path.join(base, 'userdata'));
const M = require('../src/media'), T = require('../src/tools');
const log = (...a) => console.log('[TEST]', ...a);
app.whenReady().then(async () => {
  try {
    const url = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
    let t = Date.now();
    const info = await M.youtubeInfo(url); log('info', JSON.stringify(info), (Date.now()-t)+'ms');
    let last = 0;
    const v = await M.youtubeDownload(url, 'video', info.title, p => last = p); log('video', v, fs.statSync(v).size, 'last progress', last.toFixed(2));
    const a = await M.youtubeDownload(url, 'audio', info.title, p => last = p); log('audio', a, fs.statSync(a).size, 'last', last.toFixed(2));
    const mp3 = await M.extractMp3(v, M.musicTargetFor(v) , p => last = p); log('mp3 from video', mp3, fs.statSync(mp3).size);
    const sw = await M.replaceMusic(v, a, M.musicSwapTargetFor(v), p => last = p); log('swap', sw, fs.statSync(sw).size, 'orig', fs.statSync(v).size);
    log('encoder', (await T.pickEncoder()).name);
    M.slideBegin();
    const frames = fs.readdirSync(path.join(base,'frames')).sort();
    frames.forEach((f,i) => M.slideFrame(i, fs.readFileSync(path.join(base,'frames',f))));
    t = Date.now();
    const s = await M.slideRender({ count: frames.length, seconds: 4, musicPath: a, dest: M.slideTargetFor('Deneme Bayram') }, p => last = p);
    log('slide', s, fs.statSync(s).size, 'dur', await T.mediaDuration(s), (Date.now()-t)+'ms');
  } catch (e) { log('FAIL', e.message, (e.stderr||'').slice(-1500)); }
  app.quit();
});
