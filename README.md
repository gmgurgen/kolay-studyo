# Kolay Stüdyo

YouTube'dan video/MP3 indirme, videodan MP3 çıkarma, video müziği değiştirme ve fotoğraflardan slayt videosu yapma. Windows 11 için.

## Kurulum (Windows)
1. `dist/Kolay Stüdyo Setup 1.0.0.exe` dosyasını bilgisayara götürün (USB, WeTransfer…).
2. Çift tıklayın. Windows "Bilinmeyen yayıncı / Windows bilgisayarınızı korudu" derse: **Ek bilgi → Yine de çalıştır**.
3. Masaüstüne "Kolay Stüdyo" simgesi gelir, uygulama kendiliğinden açılır.
4. İlk açılışta internet gerekir: YouTube indirme aracı (yt-dlp) arka planda iner ve sonra her gün kendini günceller.

Tüm dosyalar: **Belgeler › Kolay Stüdyo** (Videolar, Müzikler, Slaytlar).

## Geliştirme (Mac)
```bash
npm install
npm start            # Mac'te dene
npm run dist:win     # Windows kurulum dosyası üret -> dist/
```

## Notlar
- Slayt videosu: 1080p H.264, ekran kartı hızlandırması varsa onu kullanır (NVIDIA/Intel/AMD), yoksa işlemciyle hızlı ayar.
- "Müziği değiştir" görüntüyü yeniden kodlamaz, dosya büyümez.
- Aynı isimde dosya varsa "eskisinin yerine kaydet" önerilir, kopya birikmez.
- iPhone'un HEIC fotoğrafları desteklenmez; JPG/PNG gerekir.
