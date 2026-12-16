// Yeni sürümü derleyip GitHub Releases'a yükler.
// Kullanım: npm run release   (önce package.json'daki version'ı artırın, değişiklikleri gönderin)
// Gerekli: `gh` kurulu ve GitHub'a giriş yapılmış olmalı.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const { version } = require('../package.json');
const tag = 'v' + version;
const exe = `Kolay-Studyo-Kurulum-${version}.exe`;
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', ...opts });
const out = (cmd, args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8' }).trim();
const fail = (msg) => { console.error('\n✗ ' + msg + '\n'); process.exit(1); };

// 1) Ön kontroller: kaydedilmemiş değişiklik yok, kod GitHub'da, bu sürüm daha önce yayınlanmamış.
if (out('git', ['status', '--porcelain'])) fail('Kaydedilmemiş değişiklik var. Önce kaydedip gönderin (git commit, git push).');
run('git', ['fetch', '-q', 'origin']);
if (out('git', ['rev-parse', 'HEAD']) !== out('git', ['rev-parse', '@{u}'])) fail('Son kayıt GitHub\'a gönderilmemiş. Önce: git push');
let exists = true;
try { out('gh', ['release', 'view', tag]); } catch { exists = false; }
if (exists) fail(`${tag} zaten yayınlanmış. package.json'daki version'ı artırın.`);

// 2) Temiz derleme (eski dosyalar karışmasın).
fs.rmSync(dist, { recursive: true, force: true });
run('npm', ['run', 'dist:win']);

// 3) latest.yml'in gerçekten bu kurulum dosyasını gösterdiğini doğrula.
const files = [exe, exe + '.blockmap', 'latest.yml'].map((f) => path.join(dist, f));
for (const f of files) if (!fs.existsSync(f)) fail('Beklenen dosya yok: ' + path.basename(f));
const sha = crypto.createHash('sha512').update(fs.readFileSync(files[0])).digest('base64');
const yml = fs.readFileSync(files[2], 'utf8');
if (!yml.includes(`version: ${version}`) || !yml.includes(sha)) fail('latest.yml kurulum dosyasıyla uyuşmuyor.');

// 4) Tek seferde yayınla.
run('gh', ['release', 'create', tag, ...files, '--title', `Kolay Stüdyo ${version}`,
  '--notes', `Kolay Stüdyo ${version}. Kurulu uygulamalar bu sürümü kendiliğinden alır; ilk kurulum için ${exe} dosyasını indirin.`]);
console.log(`\n✓ ${tag} yayınlandı. Kurulu uygulamalar birkaç saat içinde güncellenecek.\n`);
