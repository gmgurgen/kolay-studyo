// Harici araçlar: ffmpeg (uygulamayla gelir) ve yt-dlp (ilk açılışta indirilir, kendini günceller).
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const { spawn, execFileSync } = require('child_process');

const isWin = process.platform === 'win32';

function binDir() {
  const d = path.join(app.getPath('userData'), 'bin');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function ffmpegPath() {
  if (app.isPackaged) {
    const p = path.join(process.resourcesPath, 'bin', isWin ? 'ffmpeg.exe' : 'ffmpeg');
    if (fs.existsSync(p)) return p;
  }
  for (const p of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']) if (fs.existsSync(p)) return p;
  return isWin ? 'ffmpeg.exe' : 'ffmpeg';
}

function ytdlpPath() {
  return path.join(binDir(), isWin ? 'yt-dlp.exe' : 'yt-dlp');
}

function ytdlpUrl() {
  const base = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';
  if (isWin) return base + 'yt-dlp.exe';
  if (process.platform === 'darwin') return base + 'yt-dlp_macos';
  return base + 'yt-dlp';
}

function download(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) return reject(new Error('Çok fazla yönlendirme'));
    https.get(url, { headers: { 'User-Agent': 'KolayStudyo' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
        res.resume();
        return resolve(download(new URL(res.headers.location, url).toString(), dest, redirects + 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const tmp = dest + '.part';
      const out = fs.createWriteStream(tmp);
      res.pipe(out);
      out.on('finish', () => out.close(() => { fs.renameSync(tmp, dest); resolve(dest); }));
      out.on('error', reject);
    }).on('error', reject);
  });
}

let ytdlpReady = null;
// yt-dlp yoksa indirir; varsa günde en fazla bir kez sessizce günceller.
function ensureYtdlp() {
  if (ytdlpReady) return ytdlpReady;
  ytdlpReady = (async () => {
    const p = ytdlpPath();
    if (!fs.existsSync(p)) {
      await download(ytdlpUrl(), p);
      if (!isWin) fs.chmodSync(p, 0o755);
      writeStamp();
      return p;
    }
    const stamp = path.join(binDir(), 'last-update.txt');
    let last = 0;
    try { last = Number(fs.readFileSync(stamp, 'utf8')) || 0; } catch {}
    if (Date.now() - last > 24 * 3600 * 1000) {
      // Arka planda güncelle, kullanıcıyı bekletme.
      const child = spawn(p, ['-U'], { windowsHide: true });
      child.on('close', () => writeStamp());
      child.on('error', () => {});
    }
    return p;
  })();
  ytdlpReady.catch(() => { ytdlpReady = null; });
  return ytdlpReady;
}

function writeStamp() {
  try { fs.writeFileSync(path.join(binDir(), 'last-update.txt'), String(Date.now())); } catch {}
}

// YouTube artık bir JavaScript çalıştırıcısı istiyor; Electron'un içindeki Node'u kullanıyoruz.
function ytdlpEnv() {
  return { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
}
function ytdlpBaseArgs() {
  return ['--no-js-runtimes', '--js-runtimes', 'node:' + process.execPath, '--no-playlist', '--ffmpeg-location', ffmpegPath()];
}

// Çalışan işleri tutar ki "Vazgeç" denince durdurabilelim.
const running = new Set();
function run(cmd, args, { onStdout, onStderr, env } = {}) {
  return new Promise((resolve, reject) => {
    // Mac/Linux'ta kendi süreç grubunda başlat ki iptalde alt süreçleriyle birlikte durdurabilelim.
    const child = spawn(cmd, args, { windowsHide: true, env: env || process.env, detached: process.platform !== 'win32' });
    running.add(child);
    let settled = false;
    let err = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => onStdout && onStdout(d));
    child.stderr.on('data', (d) => { err += d; if (err.length > 20000) err = err.slice(-20000); onStderr && onStderr(d); });
    const cancelled = () => Object.assign(new Error('İptal edildi'), { cancelled: true });
    child.on('error', (e) => { running.delete(child); if (!settled) { settled = true; reject(e); } });
    // İptalde 'close'u beklemeyiz: arkada kalan bir alt süreç çıktıyı açık tutarsa hiç gelmeyebilir.
    child.on('exit', () => { if (child.cancelled && !settled) { settled = true; running.delete(child); reject(cancelled()); } });
    child.on('close', (code, signal) => {
      running.delete(child);
      if (settled) return;
      settled = true;
      if (child.cancelled) return reject(cancelled());
      if (code === 0) resolve();
      else reject(Object.assign(new Error('Komut başarısız (' + code + ')'), { stderr: err }));
    });
  });
}
// Bir süreci, açtığı bütün alt süreçlerle birlikte durdurur.
// (Windows'ta yt-dlp.exe asıl işi yapan ikinci bir süreç açar; sadece öndekini kapatmak yetmez.)
function killTree(child) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true })
        .on('error', () => { try { child.kill(); } catch {} });
    } catch { try { child.kill(); } catch {} }
  } else {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch {} }
  }
}
function cancelAll() {
  for (const c of running) { c.cancelled = true; killTree(c); }
}

// ffmpeg ile çalıştırıp ilerlemeyi (0..1) bildirir.
function runFfmpeg(args, totalSeconds, onProgress) {
  let buf = '';
  return run(ffmpegPath(), ['-hide_banner', '-y', '-nostats', '-progress', 'pipe:1', ...args], {
    onStdout: (d) => {
      buf += d;
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const l of lines) {
        const m = l.match(/^out_time_(?:us|ms)=(\d+)/);
        if (m && totalSeconds > 0 && onProgress) onProgress(Math.min(1, Number(m[1]) / 1e6 / totalSeconds));
      }
    },
  });
}

// Bir medya dosyasının süresini (saniye) ffmpeg çıktısından okur.
function mediaDuration(file) {
  return new Promise((resolve) => {
    const child = spawn(ffmpegPath(), ['-hide_banner', '-i', file], { windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    child.on('close', () => {
      const m = err.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      resolve(m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0);
    });
    child.on('error', () => resolve(0));
  });
}

// Bilgisayarda ekran kartı hızlandırması varsa onu kullan: hem hızlı hem fanlar sessiz.
let encoderCache = null;
async function pickEncoder() {
  if (encoderCache) return encoderCache;
  const candidates = isWin
    ? [
        { name: 'h264_nvenc', args: ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '24', '-b:v', '5M', '-maxrate', '8M', '-bufsize', '16M'] },
        { name: 'h264_qsv', args: ['-c:v', 'h264_qsv', '-global_quality', '24', '-maxrate', '8M', '-bufsize', '16M'] },
        { name: 'h264_amf', args: ['-c:v', 'h264_amf', '-rc', 'vbr_peak', '-b:v', '5M', '-maxrate', '8M'] },
      ]
    : process.platform === 'darwin'
      ? [{ name: 'h264_videotoolbox', args: ['-c:v', 'h264_videotoolbox', '-b:v', '5M', '-maxrate', '8M'] }]
      : [];
  for (const c of candidates) {
    try {
      await run(ffmpegPath(), ['-hide_banner', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=1920x1080:d=0.2:r=25', ...c.args, '-pix_fmt', 'yuv420p', '-f', 'null', '-']);
      encoderCache = c;
      return c;
    } catch {}
  }
  encoderCache = { name: 'libx264', args: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-maxrate', '8M', '-bufsize', '16M'] };
  return encoderCache;
}

module.exports = {
  ffmpegPath, ytdlpPath, ensureYtdlp, ytdlpEnv, ytdlpBaseArgs, run, runFfmpeg, cancelAll, mediaDuration, pickEncoder,
};
