const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const IMG_EXT = /\.(jpe?g|png|webp|bmp|gif)$/i;
const VIDEO_EXT = /\.(mp4|mov|mkv|avi|wmv|m4v|webm|mpe?g|3gp)$/i;
const AUDIO_EXT = /\.(mp3|m4a|wav|aac|wma|ogg|flac)$/i;

function baseName(p) { return String(p).split(/[\\/]/).pop(); }
function cleanErr(e) {
  const m = String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  return m;
}

// ---------- Ekranlar ----------
function go(id) {
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  if (id === 'slide') updateSummary();
}
document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]');
  if (g) go(g.dataset.go);
  if (e.target.closest('[data-act="folder"]')) api.openFolder();
});
// Dosya bırakınca pencere o dosyayı açmaya çalışmasın.
['dragover', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault()));

// ---------- İlerleme / Bitti / Hata ----------
let working = false;
let cancelLocal = false;
function showProgress(title, color = 'var(--teal)') {
  working = true;
  cancelLocal = false;
  $('#progTitle').textContent = title;
  $('#progBar').style.background = color;
  setProgress(0);
  // İlk ilerleme gelene kadar "kayan çubuk" göster: donmuş gibi görünmesin.
  $('.bar').classList.add('busy');
  $('#progPct').textContent = 'Lütfen bekleyin…';
  const b = $('#progCancel'); b.disabled = false; b.textContent = 'Vazgeç';
  $('#progModal').classList.remove('hidden');
}
function setProgress(v) {
  const p = Math.max(0, Math.min(100, v));
  if (p > 0) $('.bar').classList.remove('busy');
  else if ($('.bar').classList.contains('busy')) return;
  $('#progBar').style.width = p + '%';
  $('#progPct').textContent = Math.round(p) + '%';
}
function hideProgress() { working = false; $('#progModal').classList.add('hidden'); }
api.onProgress((v) => setProgress(v));
$('#progCancel').onclick = () => {
  cancelLocal = true;
  const b = $('#progCancel'); b.disabled = true; b.textContent = 'Durduruluyor…';
  api.cancel();
  setTimeout(() => { if (cancelLocal && working) hideProgress(); }, 6000); // ne olursa olsun pencere kapansın
};

let lastDone = null;
function showDone(file) {
  lastDone = file;
  $('#doneName').textContent = baseName(file);
  $('#doneModal').classList.remove('hidden');
}
$('#doneOpen').onclick = () => { api.openFile(lastDone); $('#doneModal').classList.add('hidden'); };
$('#doneShow').onclick = () => { api.showFile(lastDone); $('#doneModal').classList.add('hidden'); };
$('#doneClose').onclick = () => $('#doneModal').classList.add('hidden');

function showError(e) {
  const msg = cleanErr(e);
  if (msg === 'IPTAL') return;
  $('#errText').textContent = msg;
  $('#errModal').classList.remove('hidden');
}
$('#errClose').onclick = () => $('#errModal').classList.add('hidden');

async function runJob(title, color, fn) {
  showProgress(title, color);
  try {
    const out = await fn();
    hideProgress();
    if (out) showDone(out);
    return out;
  } catch (e) {
    hideProgress();
    if (!cancelLocal) showError(e);
  }
}

// ---------- YouTube ----------
const infoCache = new Map();
function getInfo(url) {
  if (!infoCache.has(url)) {
    const p = api.ytInfo(url);
    p.catch(() => infoCache.delete(url));
    infoCache.set(url, p);
  }
  return infoCache.get(url);
}

async function downloadYt(url, mode) {
  let info;
  showProgress('Video bilgileri alınıyor…', 'var(--red)');
  try { info = await getInfo(url); } catch (e) { hideProgress(); return showError(e); }
  hideProgress();
  localStorage.setItem('lastClip', url);
  await runJob(mode === 'audio' ? 'Şarkı indiriliyor…' : 'Video indiriliyor…',
    mode === 'audio' ? 'var(--purple)' : 'var(--red)',
    () => api.ytDownload(url, mode, info.title));
}

async function loadYtCard(url) {
  $('#ytErr').textContent = '';
  $('#ytCard').classList.add('hidden');
  if (!(await api.isYoutube(url))) {
    if (url) $('#ytErr').textContent = 'Bu bir YouTube linki değil gibi görünüyor.';
    return;
  }
  $('#ytTitle').textContent = 'Bilgiler alınıyor…';
  $('#ytDur').textContent = '';
  $('#ytThumb').removeAttribute('src');
  $('#ytCard').classList.remove('hidden');
  try {
    const info = await getInfo(url);
    $('#ytTitle').textContent = info.title;
    $('#ytDur').textContent = info.duration ? 'Süre: ' + info.duration : '';
    if (info.thumbnail) $('#ytThumb').src = info.thumbnail;
  } catch (e) {
    $('#ytCard').classList.add('hidden');
    $('#ytErr').textContent = cleanErr(e);
  }
}

$('#ytPaste').onclick = async () => {
  const url = await api.clipboardYoutube();
  if (!url) {
    $('#ytErr').textContent = 'Kopyaladığınız şey bir YouTube linki değil. Önce YouTube\'da linki kopyalayın.';
    return;
  }
  $('#ytUrl').value = url;
  loadYtCard(url);
};
$('#ytUrl').addEventListener('input', () => {
  const v = $('#ytUrl').value.trim();
  if (v.length > 15) loadYtCard(v);
});
$$('[data-yt]').forEach((b) => (b.onclick = () => downloadYt($('#ytUrl').value.trim(), b.dataset.yt)));

// Uygulamaya geçildiğinde panoda yeni bir YouTube linki varsa sor.
let clipUrl = null;
async function checkClipboard() {
  if (working || !$('#clipModal').classList.contains('hidden')) return;
  const url = await api.clipboardYoutube();
  if (!url || url === localStorage.getItem('lastClip')) return;
  clipUrl = url;
  localStorage.setItem('lastClip', url);
  $('#clipTitle').textContent = 'Bilgiler alınıyor…';
  $('#clipThumb').removeAttribute('src');
  $('#clipModal').classList.remove('hidden');
  try {
    const info = await getInfo(url);
    if (clipUrl !== url) return;
    $('#clipTitle').textContent = info.title + (info.duration ? ' (' + info.duration + ')' : '');
    if (info.thumbnail) $('#clipThumb').src = info.thumbnail;
  } catch (e) {
    $('#clipModal').classList.add('hidden');
    showError(e);
  }
}
$$('[data-clip]').forEach((b) => (b.onclick = () => {
  $('#clipModal').classList.add('hidden');
  downloadYt(clipUrl, b.dataset.clip);
}));
$('#clipNo').onclick = () => $('#clipModal').classList.add('hidden');
api.onFocus(checkClipboard);
window.addEventListener('load', () => setTimeout(checkClipboard, 400));

// ---------- Videodan MP3 ----------
async function doMp3(videoPath) {
  if (!VIDEO_EXT.test(videoPath)) return showError(new Error('Lütfen bir video dosyası seçin.'));
  await runJob('Müzik çıkarılıyor…', 'var(--purple)', () => api.extractMp3(videoPath));
}
$('#mp3Pick').onclick = async () => { const [f] = await api.pickFiles('video', false); if (f) doMp3(f); };
dropZone($('#mp3Drop'), (paths) => paths[0] && doMp3(paths[0]));

let swVideo = null, swMusic = null;
$('#swVideo').onclick = async () => {
  const [f] = await api.pickFiles('video', false);
  if (!f) return;
  swVideo = f;
  $('#swVideo em').textContent = baseName(f);
  $('#swVideo').classList.add('done');
  $('#swErr').textContent = '';
};
$('#swMusic').onclick = async () => {
  const [f] = await api.pickFiles('audio', false);
  if (!f) return;
  swMusic = f;
  $('#swMusic em').textContent = baseName(f);
  $('#swMusic').classList.add('done');
  $('#swErr').textContent = '';
};
$('#swGo').onclick = async () => {
  if (!swVideo) return ($('#swErr').textContent = 'Önce videoyu seçin (1).');
  if (!swMusic) return ($('#swErr').textContent = 'Önce yeni müziği seçin (2).');
  await runJob('Müzik değiştiriliyor…', 'var(--purple)', () => api.replaceMusic(swVideo, swMusic));
};

// ---------- Sürükle bırak ----------
function dropZone(el, onPaths) {
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', async (e) => {
    e.preventDefault();
    el.classList.remove('over');
    const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
    onPaths(paths);
  });
}

// ---------- Slayt ----------
const photos = []; // { path, thumb, caption }
const musics = []; // [{ path, duration }] sırayla çalar
let repeatPhotos = false;
let durChoice = '5';

async function loadImage(p) {
  const bytes = await api.readImage(p);
  const url = URL.createObjectURL(new Blob([bytes]));
  try {
    return await new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('Fotoğraf açılamadı: ' + baseName(p)));
      img.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function makeThumb(img) {
  const c = document.createElement('canvas');
  c.width = 384; c.height = 216;
  const ctx = c.getContext('2d');
  drawCover(ctx, img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}

let addingPhotos = false;
async function addPhotos(paths) {
  if (!paths || !paths.length || addingPhotos) return;
  addingPhotos = true;
  try {
    const list = await api.expandImages(paths);
    const fresh = list.filter((p) => IMG_EXT.test(p) && !photos.some((x) => x.path === p));
    if (!fresh.length) {
      if (!list.length) showError(new Error('Seçtiğiniz yerde fotoğraf bulunamadı. (JPG, PNG gibi fotoğraflar olmalı.)'));
      return;
    }
    // Önce klasöre, sonra dosya adına göre sırala (IMG_2 < IMG_10).
    const dir = (p) => p.slice(0, Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')));
    const cmp = (a, b) => a.localeCompare(b, 'tr', { numeric: true });
    fresh.sort((a, b) => cmp(dir(a), dir(b)) || cmp(baseName(a), baseName(b)));
    let done = 0;
    for (const p of fresh) {
      $('#photoCount').textContent = `(yükleniyor: ${++done} / ${fresh.length})`;
      try {
        const img = await loadImage(p);
        photos.push({ path: p, thumb: makeThumb(img), caption: '' });
      } catch (e) { console.warn(e); }
      if (done % 8 === 0 || done === fresh.length) renderThumbs();
    }
  } finally {
    addingPhotos = false;
    renderThumbs();
  }
}

function renderThumbs() {
  const box = $('#photoList');
  box.textContent = '';
  photos.forEach((ph, i) => {
    const d = document.createElement('div');
    d.className = 'thumb';
    const img = document.createElement('img');
    img.src = ph.thumb;
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = i + 1;
    const tools = document.createElement('div');
    tools.className = 'tools';
    const mk = (txt, title, fn, cls) => {
      const b = document.createElement('button');
      b.textContent = txt; b.title = title; if (cls) b.className = cls;
      b.onclick = fn; tools.appendChild(b);
    };
    if (i > 0) mk('◀', 'Öne al', () => { [photos[i - 1], photos[i]] = [photos[i], photos[i - 1]]; renderThumbs(); });
    if (i < photos.length - 1) mk('▶', 'Arkaya al', () => { [photos[i + 1], photos[i]] = [photos[i], photos[i + 1]]; renderThumbs(); });
    mk('✕', 'Kaldır', () => { photos.splice(i, 1); renderThumbs(); }, 'x');
    const cap = document.createElement('input');
    cap.type = 'text';
    cap.placeholder = 'Yazı ekle (isteğe bağlı)';
    cap.value = ph.caption;
    cap.oninput = () => (ph.caption = cap.value);
    d.append(img, n, tools, cap);
    box.appendChild(d);
  });
  $('#photoEmpty').classList.toggle('hidden', photos.length > 0);
  $('#photoCount').textContent = photos.length ? `(${photos.length} fotoğraf)` : '';
  updateSummary();
}

$('#photoAdd').onclick = async () => addPhotos(await api.pickFiles('image', true));
$('#photoFolder').onclick = async () => addPhotos(await api.pickFolder());
$('#photoClear').onclick = () => {
  if (photos.length && confirm('Tüm fotoğrafları listeden kaldırayım mı? (Fotoğraflarınız silinmez.)')) { photos.length = 0; renderThumbs(); }
};
dropZone($('#photoDrop'), addPhotos);

$('#sMusicAdd').onclick = async () => {
  const files = await api.pickFiles('audio', true);
  if (!files.length) return;
  const had = musics.length;
  for (const f of files) {
    const duration = await api.mediaDuration(f).catch(() => 0);
    if (duration > 1) musics.push({ path: f, duration });
  }
  if (!had && musics.length) setDur('fit'); // ilk müzik eklenince süreyi müziğe göre ayarla
  renderMusic();
};
function renderMusic() {
  const box = $('#sMusicList');
  box.innerHTML = '';
  musics.forEach((m, i) => {
    const row = document.createElement('div');
    row.className = 'mrow';
    row.innerHTML = '<b></b><small></small><button title="Listeden çıkar">✕</button>';
    row.querySelector('b').textContent = (musics.length > 1 ? i + 1 + '. ' : '♪ ') + baseName(m.path).replace(/\.[^.]+$/, '');
    row.querySelector('small').textContent = fmtTime(m.duration);
    row.querySelector('button').onclick = () => { musics.splice(i, 1); renderMusic(); };
    box.appendChild(row);
  });
  $('#sMusicAdd em').textContent = musics.length ? 'Bir şarkı daha ekle' : 'Müzik ekle';
  if (!musics.length && durChoice === 'fit') setDur('5');
  updateSummary();
}
function setDur(v) {
  durChoice = v;
  $$('#sDur button').forEach((b) => b.classList.toggle('on', b.dataset.s === v));
  updateSummary();
}
$$('#sDur button').forEach((b) => (b.onclick = () => {
  if (b.dataset.s === 'fit' && !musics.length) return showError(new Error('"Müziğe göre" için önce bir müzik seçin.'));
  setDur(b.dataset.s);
}));
['#sTitle', '#sSub'].forEach((s) => $(s).addEventListener('input', updateSummary));

function slideCount() { return photos.length + ($('#sTitle').value.trim() ? 1 : 0); }
const MIN_SEC = 3, MAX_SEC = 12, XFADE = 3;
function musicTotal() {
  if (!musics.length) return 0;
  return musics.reduce((a, m) => a + m.duration, 0) - XFADE * (musics.length - 1);
}
// Fotoğraf sayısı ve müzik süresine göre: her fotoğraf kaç saniye, toplam kaç kare gösterilecek.
function slidePlan() {
  const n = slideCount();
  const mt = musicTotal();
  let sec, slots = n, state = 'ok';
  if (durChoice === 'fit' && mt > 0 && n) {
    const s = mt / n;
    if (s > MAX_SEC) {
      if (repeatPhotos) { sec = 8; slots = Math.max(n, Math.round(mt / sec)); state = 'repeat'; }
      else { sec = MAX_SEC; state = 'few'; }
    } else if (s < MIN_SEC) { sec = MIN_SEC; state = 'many'; }
    else sec = Math.round(s * 10) / 10;
  } else sec = Number(durChoice === 'fit' ? 5 : durChoice);
  const total = slots * sec;
  const loopMusic = mt > 0 && total > mt + 1;
  const cutMusic = mt > 0 && total < mt - 1;
  return { n, sec, slots, total, mt, state, loopMusic, cutMusic };
}
function fmtTime(s) {
  s = Math.round(s);
  const m = Math.floor(s / 60), r = s % 60;
  return m ? `${m} dk ${r} sn` : `${r} sn`;
}
function updateSummary() {
  $('#sFit').disabled = !musics.length;
  const warn = (text, btn, fn) => {
    $('#sWarn').classList.toggle('hidden', !text);
    if (!text) return;
    $('#sWarnText').textContent = text;
    $('#sWarnBtn').textContent = btn;
    $('#sWarnBtn').onclick = fn;
    requestAnimationFrame(() => { $('.side').scrollTop = $('.side').scrollHeight; }); // uyarı gözden kaçmasın
  };
  if (!photos.length) { $('#sSummary').textContent = 'Önce fotoğrafları ekleyin.'; warn(); return; }
  const p = slidePlan();
  const mb = Math.max(1, Math.round(p.total * 0.6));
  const left = `${photos.length} fotoğraf` + (musics.length ? ` · ${musics.length} şarkı (${fmtTime(p.mt)})` : '');
  $('#sSummary').innerHTML = '';
  $('#sSummary').append(left + ' → her fotoğraf ',
    Object.assign(document.createElement('b'), { textContent: String(p.sec).replace('.', ',') + ' sn' }),
    ', video ', Object.assign(document.createElement('b'), { textContent: fmtTime(p.total) }),
    `, dosya yaklaşık ${mb} MB.`);
  if (p.state === 'few') {
    warn(`Müzik fotoğraflardan uzun. Her fotoğraf ${MAX_SEC} sn gösterilecek, müzik ${fmtTime(p.total)} sonunda yavaşça kısılacak.`,
      'Fotoğraflar tekrar etsin', () => { repeatPhotos = true; updateSummary(); });
  } else if (p.state === 'repeat') {
    warn('Fotoğraflar, müzik bitene kadar baştan tekrar edecek.',
      'Tekrar etmesin', () => { repeatPhotos = false; updateSummary(); });
  } else if (p.loopMusic) {
    warn('Müzik yetmiyor, baştan tekrar edecek. İsterseniz bir şarkı daha ekleyin.',
      'Şarkı ekle', () => $('#sMusicAdd').click());
  } else if (p.cutMusic && durChoice !== 'fit') {
    warn(`Müzik videodan uzun, ${fmtTime(p.total)} sonunda yavaşça kısılacak.`,
      'Süreyi müziğe göre ayarla', () => setDur('fit'));
  } else warn();
}

// --- Slayt karelerini çizme (yazılar dahil) ---
const W = 2880, H = 1620; // 1920x1080'den büyük: yakınlaşma efekti net kalsın
const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

function drawCover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}
function drawContain(ctx, img, x, y, w, h) {
  const s = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}
function blurredBackground(ctx, img, darkness) {
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.filter = `blur(70px) brightness(${darkness})`;
  drawCover(ctx, img, -200, -200, W + 400, H + 400);
  ctx.restore();
}
function wrapLines(ctx, text, maxW) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawPhotoSlide(ctx, img, caption) {
  blurredBackground(ctx, img, 0.55);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.45)';
  ctx.shadowBlur = 60;
  drawContain(ctx, img, W * 0.04, H * 0.04, W * 0.92, H * 0.92);
  ctx.restore();
  if (caption) {
    ctx.font = `600 96px ${FONT}`;
    const lines = wrapLines(ctx, caption, W * 0.78);
    const lh = 120;
    const boxW = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 140;
    const boxH = lines.length * lh + 70;
    const bx = (W - boxW) / 2, by = H - 190 - boxH;
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    roundRect(ctx, bx, by, boxW, boxH, 36);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, W / 2, by + 35 + lh / 2 + i * lh));
  }
}

function drawTitleSlide(ctx, img, title, sub) {
  blurredBackground(ctx, img, 0.4);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = 40;
  ctx.font = `700 210px ${FONT}`;
  const tl = wrapLines(ctx, title, W * 0.85);
  const subLines = sub ? (ctx.font = `400 110px ${FONT}`, wrapLines(ctx, sub, W * 0.8)) : [];
  const total = tl.length * 240 + (subLines.length ? 60 + subLines.length * 140 : 0);
  let y = H / 2 - total / 2 + 120;
  ctx.font = `700 210px ${FONT}`;
  tl.forEach((l) => { ctx.fillText(l, W / 2, y); y += 240; });
  ctx.fillStyle = '#FAC775';
  ctx.font = `400 110px ${FONT}`;
  y += 20;
  subLines.forEach((l) => { ctx.fillText(l, W / 2, y); y += 140; });
  ctx.shadowBlur = 0;
}

function canvasToBuffer(c) {
  return new Promise((res) => c.toBlob((b) => b.arrayBuffer().then(res), 'image/jpeg', 0.9));
}

$('#sGo').onclick = async () => {
  if (!photos.length) return showError(new Error('Önce fotoğrafları ekleyin.'));
  const title = $('#sTitle').value.trim();
  const sub = $('#sSub').value.trim();
  const fileTitle = title || 'Slayt ' + new Date().toLocaleDateString('tr-TR');
  const dest = await api.slideTarget(fileTitle);
  if (!dest) return;
  const plan = slidePlan();
  const seconds = plan.sec;

  showProgress('Fotoğraflar hazırlanıyor…', 'var(--teal)');
  try {
    await api.slideBegin();
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    let idx = 0;
    const total = slideCount();
    if (title) {
      const first = await loadImage(photos[0].path);
      drawTitleSlide(ctx, first, title, sub);
      await api.slideFrame(idx++, await canvasToBuffer(c));
      setProgress((idx / total) * 100);
    }
    for (const ph of photos) {
      if (cancelLocal) throw new Error('IPTAL');
      let img;
      try { img = await loadImage(ph.path); } catch { continue; }
      ctx.save();
      drawPhotoSlide(ctx, img, ph.caption.trim());
      ctx.restore();
      await api.slideFrame(idx++, await canvasToBuffer(c));
      setProgress((idx / total) * 100);
    }
    if (cancelLocal) throw new Error('IPTAL');
    $('#progTitle').textContent = 'Video oluşturuluyor…';
    $('#progHint').textContent = 'Bu birkaç dakika sürebilir. Bilgisayarı kapatmayın.';
    setProgress(0);
    // Gösterim sırası: başlık bir kez, fotoğraflar gerekirse baştan tekrar eder.
    const order = [];
    const first = title ? 1 : 0;
    for (let i = 0; i < first; i++) order.push(i);
    const photoFrames = idx - first;
    const want = Math.max(idx, plan.slots);
    for (let k = 0; order.length < want && photoFrames > 0; k++) order.push(first + (k % photoFrames));
    const out = await api.slideRender({ count: idx, seconds, musicPaths: musics.map((m) => m.path), order, dest });
    hideProgress();
    showDone(out);
  } catch (e) {
    hideProgress();
    if (!cancelLocal) showError(e);
  } finally {
    $('#progHint').textContent = 'Bu sırada bilgisayarı kapatmayın.';
  }
};

renderThumbs();

// ---------- Sürüm ve otomatik güncelleme ----------
api.appVersion().then((v) => { $('#appVersion').textContent = 'Sürüm ' + v; });
let updInfo = null, updAsked = false;
function maybeAskUpdate() {
  // Bir iş sürerken ya da başka bir pencere açıkken araya girme; iş bitince tekrar denenir.
  const otherOpen = $$('.modal').some((m) => m.id !== 'updModal' && !m.classList.contains('hidden'));
  if (!updInfo || updAsked || working || otherOpen) return;
  updAsked = true;
  $('#updText').textContent = `Sürüm ${updInfo.version} indirildi. Uygulama birkaç saniyeliğine kapanıp yeniden açılacak.`;
  $('#updModal').classList.remove('hidden');
}
api.onUpdateReady((info) => { updInfo = info; maybeAskUpdate(); });
api.updatePending().then((info) => { if (info) { updInfo = info; maybeAskUpdate(); } });
setInterval(maybeAskUpdate, 5000);
$('#updNow').onclick = async () => {
  const ok = await api.installUpdate();
  if (ok) { $('#updNow').disabled = true; $('#updNow').textContent = 'Güncelleniyor…'; }
  else { $('#updModal').classList.add('hidden'); updAsked = false; } // bir iş sürüyor: bitince tekrar sorulur
};
$('#updLater').onclick = () => $('#updModal').classList.add('hidden');
