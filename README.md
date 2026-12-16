# Kolay Stüdyo

YouTube'dan video/MP3 indirme, videodan MP3 çıkarma, video müziği değiştirme ve fotoğraflardan slayt videosu yapma. Windows 11 için.

## Kurulum (Windows)
1. Son kurulum dosyasını ([Releases](https://github.com/gmgurgen/kolay-studyo/releases/latest) sayfasındaki `Kolay-Studyo-Kurulum-x.y.z.exe`) bilgisayara indirin ya da götürün. Bu yalnızca **ilk kurulumda** gerekir.
2. Çift tıklayın. Windows "Bilinmeyen yayıncı / Windows bilgisayarınızı korudu" derse: **Ek bilgi → Yine de çalıştır**.
3. Masaüstüne "Kolay Stüdyo" simgesi gelir, uygulama kendiliğinden açılır.
4. İlk açılışta internet gerekir: YouTube indirme aracı (yt-dlp) arka planda iner ve sonra her gün kendini günceller.

Tüm dosyalar: **Belgeler › Kolay Stüdyo** (Videolar, Müzikler, Slaytlar).

## Otomatik güncelleme
1.3.0'dan itibaren uygulama, açıldıktan 15 saniye sonra ve açık kaldıkça 4 saatte bir bu deponun GitHub Releases sayfasına bakar. Yeni sürüm varsa arka planda indirir (yalnızca değişen kısımlar iner), sonra "Yeni sürüm hazır" diye sorar:
- **Şimdi güncelle:** uygulama birkaç saniyeliğine kapanıp yeni sürümle açılır.
- **Sonra:** uygulama kapatılınca sessizce kurulur.

Bir iş (indirme, slayt) sürerken sormaz. İnternet yoksa sessizce geçer. Ana ekranın sağ altında kurulu sürüm yazar.

## Geliştirme (Mac)
```bash
npm install
npm start            # Mac'te dene
npm run dist:win     # Windows kurulum dosyası üret -> dist/ (yayınlamaz)
```

## Yeni sürüm yayınlama
1. `package.json` içindeki `version`'ı artırın (ör. 1.3.0 → 1.3.1). Aynı numara tekrar yayınlanamaz.
2. Değişiklikleri kaydedip GitHub'a gönderin.
3. Yayınlayın (GitHub girişi `gh` ile yapılmış olmalı):
```bash
npm run release
```
Bu komut önce her şeyin kaydedilip gönderildiğini kontrol eder, temiz bir kurulum dosyası üretir, güncelleme bilgisinin (latest.yml) dosyayla uyuştuğunu doğrular ve GitHub'da yeni bir sürüm (release) olarak yükler. Kurulu uygulamalar birkaç saat içinde kendiliğinden günceller.

## Notlar
- Slayt videosu: 1080p H.264, ekran kartı hızlandırması varsa onu kullanır (NVIDIA/Intel/AMD), yoksa işlemciyle hızlı ayar.
- "Müziği değiştir" görüntüyü yeniden kodlamaz, dosya büyümez.
- Aynı isimde dosya varsa "eskisinin yerine kaydet" önerilir, kopya birikmez.
- iPhone'un HEIC fotoğrafları desteklenmez; JPG/PNG gerekir.
