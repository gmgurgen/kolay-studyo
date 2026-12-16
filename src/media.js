// Asıl işler: YouTube indirme, MP3 çıkarma, müzik değiştirme, slayt videosu.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const T = require('./tools');

const FPS = 25;
const FADE = 0.7;

function rootDir() {
  return path.join(app.getPath('documents'), 'Kolay Stüdyo');
}
function outDir(kind) {
  const names = { video: 'Videolar', music: 'Müzikler', slide: 'Slaytlar' };
  const d = path.join(rootDir(), names[kind]);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function safeName(s) {
  const clean = String(s || 'dosya')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 120);
  return clean || 'dosya';
}

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'kolay-' + prefix + '-'));
}
function rmrf(d) {
  try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {}
}
// Uygulama zorla kapatılırsa geride kalan geçici klasörleri açılışta temizler.
function cleanupTemp() {
  try {
    for (const n of fs.readdirSync(os.tmpdir())) {
      if (n.startsWith('kolay-')) rmrf(path.join(os.tmpdir(), n));
    }
  } catch {}
}

const YT_RE = /^https?:\/\/(www\.|m\.|music\.)?(youtube\.com\/(watch\?|shorts\/|live\/|embed\/)|youtu\.be\/)/i;
function isYoutube(text) {
  return YT_RE.test(String(text || '').trim());
}

// ---- YouTube ----

async function youtubeInfo(url) {
  const bin = await T.ensureYtdlp();
  let out = '';
  await T.run(bin, [...T.ytdlpBaseArgs(), '--skip-download', '--print', '%(title)s\t%(duration_string)s\t%(thumbnail)s', url], {
    env: T.ytdlpEnv(),
    onStdout: (d) => (out += d),
  });
  const [title, duration, thumbnail] = out.trim().split('\n').pop().split('\t');
  return { title, duration, thumbnail };
}

function ytTargetFor(mode, title) {
  return path.join(outDir(mode === 'audio' ? 'music' : 'video'), safeName(title) + (mode === 'audio' ? '.mp3' : '.mp4'));
}

async function youtubeDownload(url, mode, dest, onProgress) {
  const bin = await T.ensureYtdlp();
  const work = tmpDir('yt');
  try {
    const formats = mode === 'audio'
      ? ['-f', 'ba[ext=m4a]/ba/b']
      : ['-f', 'bv*[vcodec^=avc1][height<=1080]+ba[ext=m4a]/b[ext=mp4][height<=1080]/bv*[height<=1080]+ba/b', '--merge-output-format', 'mp4'];
    let finalPath = '';
    let phase = 0;
    let lastPct = 0;
    const phases = mode === 'audio' ? 1 : 2;
    await T.run(bin, [
      ...T.ytdlpBaseArgs(), ...formats,
      '-o', path.join(work, 'indirilen.%(ext)s'),
      '--progress', '-N', '4', '--newline', '--progress-template', 'download:PRG %(progress._percent_str)s',
      '--print', 'after_move:filepath', url,
    ], {
      env: T.ytdlpEnv(),
      onStderr: (d) => parseLines(d),
      onStdout: (d) => parseLines(d),
    });
    function parseLines(d) {
        for (const line of d.split('\n')) {
          const m = line.match(/PRG\s*([\d.]+)%/);
          if (m) {
            const pct = Number(m[1]);
            if (pct < lastPct - 50) phase = Math.min(phases - 1, phase + 1);
            lastPct = pct;
            onProgress && onProgress(((phase + pct / 100) / phases) * (mode === 'audio' ? 0.8 : 0.97));
          } else if (line.trim() && fs.existsSync(line.trim())) {
            finalPath = line.trim();
          }
        }
    }
    if (!finalPath) {
      const f = fs.readdirSync(work).find((n) => n.startsWith('indirilen.') && !n.endsWith('.part'));
      if (!f) throw new Error('İndirilen dosya bulunamadı');
      finalPath = path.join(work, f);
    }
    if (mode === 'audio') {
      const dur = await T.mediaDuration(finalPath);
      const tmp = path.join(work, 'ses.mp3');
      await T.runFfmpeg(['-i', finalPath, '-vn', '-c:a', 'libmp3lame', '-q:a', '2', tmp], dur, (p) => onProgress && onProgress(0.8 + p * 0.2));
      fs.copyFileSync(tmp, dest);
      return dest;
    }
    fs.copyFileSync(finalPath, dest);
    return dest;
  } finally {
    rmrf(work);
  }
}

// ---- Videodan MP3 ----

function musicTargetFor(videoPath) {
  return path.join(outDir('music'), safeName(path.basename(videoPath, path.extname(videoPath))) + '.mp3');
}

async function extractMp3(videoPath, dest, onProgress) {
  const dur = await T.mediaDuration(videoPath);
  const tmp = dest + '.yapiliyor.mp3';
  try {
    await T.runFfmpeg(['-i', videoPath, '-vn', '-c:a', 'libmp3lame', '-q:a', '2', tmp], dur, onProgress);
    fs.renameSync(tmp, dest);
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
  return dest;
}

// ---- Müzik değiştir: görüntüye dokunmadan sadece sesi değiştirir (dosya şişmez) ----

function musicSwapTargetFor(videoPath) {
  return path.join(path.dirname(videoPath), safeName(path.basename(videoPath, path.extname(videoPath))) + ' - yeni müzik.mp4');
}

async function replaceMusic(videoPath, musicPath, dest, onProgress) {
  const dur = await T.mediaDuration(videoPath);
  const tmp = dest + '.yapiliyor.mp4';
  try {
    await T.runFfmpeg([
      '-i', videoPath, '-stream_loop', '-1', '-i', musicPath,
      '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
      '-af', `afade=t=out:st=${Math.max(0, dur - 3).toFixed(2)}:d=3`,
      '-c:a', 'aac', '-b:a', '192k', '-t', dur.toFixed(2), '-movflags', '+faststart', tmp,
    ], dur, onProgress);
    fs.renameSync(tmp, dest);
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
  return dest;
}

// ---- Slayt ----
// Ekran tarafı her slaytı 1920x1080'den biraz büyük bir JPG olarak hazırlar (yazılar dahil).
// Burada her birini hafif yakınlaşan kısa bir klibe çevirip uç uca ekliyoruz.

let slideWork = null;
function slideBegin() {
  if (slideWork) rmrf(slideWork);
  slideWork = tmpDir('slayt');
  return true;
}
function slideFrame(index, data) {
  fs.writeFileSync(path.join(slideWork, `kare-${String(index).padStart(4, '0')}.jpg`), Buffer.from(data));
  return true;
}

function slideTargetFor(title) {
  return path.join(outDir('slide'), safeName(title || 'Slayt') + '.mp4');
}

const XFADE = 3; // şarkılar arası yumuşak geçiş (saniye)

// Şarkı listesini videonun süresine yetecek kadar sıraya dizer (gerekirse baştan tekrar eder)
// ve aralarına yumuşak geçiş koyan ffmpeg filtresini kurar.
async function musicPlan(musicPaths, total, firstInput) {
  const tracks = [];
  for (const p of musicPaths) {
    const d = await T.mediaDuration(p).catch(() => 0);
    if (d > 1) tracks.push({ p, d });
  }
  if (!tracks.length) return null;
  const xf = Math.min(XFADE, ...tracks.map((t) => t.d / 3));
  const seq = [];
  let len = 0;
  for (let i = 0; len < total && seq.length < 300; i++) {
    const t = tracks[i % tracks.length];
    len += seq.length ? t.d - xf : t.d;
    seq.push(t.p);
  }
  const inputs = seq.flatMap((p) => ['-i', p]);
  const norm = seq.map((_, i) => `[${firstInput + i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[m${i}]`);
  let last = 'm0';
  const chain = [];
  for (let i = 1; i < seq.length; i++) {
    chain.push(`[${last}][m${i}]acrossfade=d=${xf.toFixed(2)}:c1=tri:c2=tri[x${i}]`);
    last = `x${i}`;
  }
  const fadeOut = Math.min(3, total / 4);
  chain.push(`[${last}]afade=t=out:st=${Math.max(0, total - fadeOut).toFixed(2)}:d=${fadeOut.toFixed(2)}[aout]`);
  return { inputs, filter: [...norm, ...chain].join(';') };
}

// order: hangi karenin hangi sırayla gösterileceği (fotoğraflar tekrar edecekse aynı kare birden fazla geçer).
async function slideRender({ count, seconds, musicPaths, order, dest }, onProgress) {
  const work = slideWork;
  if (!work) throw new Error('Slayt hazırlanmadı');
  try {
    const enc = await T.pickEncoder();
    const frames = Math.round(seconds * FPS);
    const segs = [];
    for (let i = 0; i < count; i++) {
      const img = path.join(work, `kare-${String(i).padStart(4, '0')}.jpg`);
      const seg = path.join(work, `parca-${String(i).padStart(4, '0')}.mp4`);
      const zoom = i % 2 === 0 ? `1+0.06*on/${frames}` : `1.06-0.06*on/${frames}`;
      const vf = [
        `zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${FPS}`,
        `fade=t=in:st=0:d=${FADE}`,
        `fade=t=out:st=${(seconds - FADE).toFixed(2)}:d=${FADE}`,
        'format=yuv420p',
      ].join(',');
      await T.runFfmpeg(['-i', img, '-vf', vf, '-frames:v', String(frames), ...enc.args, '-r', String(FPS), '-an', seg],
        seconds, (p) => onProgress && onProgress(((i + p) / count) * 0.9));
      segs.push(seg);
    }
    // Tekrar eden fotoğraflar yeniden kodlanmaz; aynı parça listede tekrar yer alır (hızlı, disk dostu).
    const seq = (Array.isArray(order) && order.length ? order : segs.map((_, i) => i))
      .filter((i) => Number.isInteger(i) && i >= 0 && i < segs.length);
    const list = path.join(work, 'liste.txt');
    fs.writeFileSync(list, seq.map((i) => `file '${segs[i].replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    const total = seq.length * seconds;
    const tmp = dest + '.yapiliyor.mp4';
    const args = ['-f', 'concat', '-safe', '0', '-i', list];
    const mp = musicPaths && musicPaths.length ? await musicPlan(musicPaths, total, 1) : null;
    if (mp) {
      args.push(...mp.inputs, '-filter_complex', mp.filter, '-map', '0:v:0', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k');
    }
    args.push('-c:v', 'copy', '-t', total.toFixed(2), '-movflags', '+faststart', tmp);
    try {
      await T.runFfmpeg(args, total, (p) => onProgress && onProgress(0.9 + p * 0.1));
      fs.renameSync(tmp, dest);
    } finally {
      try { fs.unlinkSync(tmp); } catch {}
    }
    return dest;
  } finally {
    rmrf(work);
    if (slideWork === work) slideWork = null;
  }
}

module.exports = {
  cleanupTemp,
  rootDir, isYoutube, youtubeInfo, ytTargetFor, youtubeDownload,
  musicTargetFor, extractMp3, musicSwapTargetFor, replaceMusic,
  slideBegin, slideFrame, slideTargetFor, slideRender,
};
