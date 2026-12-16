// Windows kurulumu için ffmpeg.exe'yi indirir (bir kez). Kaynak: github.com/eugeneware/ffmpeg-static
const https = require('https'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const URL0 = 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-win32-x64.gz';
const out = path.join(__dirname, '..', 'vendor', 'win', 'ffmpeg.exe');
if (fs.existsSync(out)) { console.log('ffmpeg.exe zaten var'); process.exit(0); }
fs.mkdirSync(path.dirname(out), { recursive: true });
function get(u, n = 0) {
  https.get(u, { headers: { 'User-Agent': 'node' } }, (r) => {
    if (r.statusCode >= 300 && r.statusCode < 400) { r.resume(); return get(new URL(r.headers.location, u).toString(), n + 1); }
    if (r.statusCode !== 200) throw new Error('HTTP ' + r.statusCode);
    r.pipe(zlib.createGunzip()).pipe(fs.createWriteStream(out + '.part')).on('finish', () => {
      fs.renameSync(out + '.part', out);
      console.log('ffmpeg.exe hazır', fs.statSync(out).size);
    });
  });
}
get(URL0);
