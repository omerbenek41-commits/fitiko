# Fitiko — Sıfır Maliyetli Antrenör & Öğrenci Yönetim Sistemi

Bireysel bir fitness antrenörünün öğrencilerini yönettiği; öğrencilerin de öğün, su, antrenman, randevu ve haftalık check-in girdiği **mobil öncelikli, PWA destekli** web uygulaması.

- **Veritabanı:** Google Sheets · **Backend:** Google Apps Script Web App (`apps-script/Code.gs`) · **Ön yüz:** Next.js statik çıktı (SPA) + Tailwind, karanlık tema
- Ücretli servis, sunucu veya ortam değişkeni gerekmez. Ön yüz herhangi bir ücretsiz statik barındırmada (GitHub Pages, Netlify, Vercel, Cloudflare Pages) çalışır.
- **Demo modu:** Sunucu kurmadan denemek için giriş ekranında “Demo modunda dene”. Demo, `Code.gs` dosyasının kendisini tarayıcıda taklit bir Apps Script ortamında çalıştırır (antrenör `admin` / `admin123`, öğrenci kodları `KAYA42`, `AYDN18`, `DEMR35`). Canlı sitede sunum yapmak için adresin sonuna `?demo` ekle (ör. `https://…vercel.app/?demo`): gerçek veriye dokunmadan örnek verili demo açılır; giriş ekranındaki “Demodan çık” ile normale dönülür.

## Giriş sistemi
| Rol | Giriş | Notlar |
|---|---|---|
| Yönetici | Kullanıcı adı + şifre: `Code.gs` içindeki `YONETICI_KULLANICI` / `YONETICI_SIFRE` satırlarına kendin yazarsın | Hoca ekler/düzenler/pasifleştirir/siler, tüm hocaları ve öğrencilerini görür, öğrenciyi hocalar arasında taşır; kendi öğrencileri de olabilir. Şifre uygulamada hiçbir yerde gösterilmez. |
| Hoca | Yöneticinin verdiği kullanıcı adı + şifre | Yalnızca kendi öğrencilerini, randevularını ve müsaitliğini görür. Şifresini Ayarlar'dan değiştirebilir. Şifre SHA-256 + tuz ile saklanır. |
| Öğrenci | Antrenörün verdiği 6 haneli erişim kodu (ör. `KAYA42`) | Şifre yok. Kod boş bırakılırsa soyadından otomatik üretilir. |

Oturum bilgisi tarayıcının `localStorage` alanında saklanır.

## Özellikler
**Antrenör paneli**
- Öğrenci ekleme/düzenleme/silme (Ad Soyad, yaş, boy, başlangıç kilosu, hedef, ders paketi, otomatik veya elle 6 haneli kod; kodu kopyala/paylaş)
- Öğrenci listesinde **bugünkü durum**: öğün girildi mi (kcal), antrenman ilerlemesi (ör. 2/3), su, son aktivite, kalan ders
- **Haftalık program oluşturucu** (Pzt–Paz): hareket, set, tekrar, dinlenme, antrenör notu; sıralama, başka güne kopyalama; öğrencinin girdiği ağırlık kayıtları
- **Beslenme**: kalori/protein/karbonhidrat/yağ hedefleri, örnek öğün planı, son 7 günün kalori grafiği ve öğün dökümü, **öğrencinin gönderdiği öğün fotoğrafları**
- **Randevu takvimi** (iPhone Takvim tarzı ay görünümü): günlere göre talep/onaylı/tamamlanan noktaları, gün ajandası; takvimden öğrenci seçip **00 / 15 / 30 / 45** dakikalık saat tekerleğiyle randevu ekleme
- **Randevu yönetimi**: haftalık müsaitlik aralıkları, talepleri onaylama/reddetme, tek tıkla “Tamamlandı” (paketten 1 ders otomatik düşer, geri alınırsa iade edilir), öğrenci adına randevu ekleme
- **Gelişim**: kilo ve bel/göğüs/kol/kalça ölçü grafikleri, check-in geçmişi (uyku/enerji yıldızları, notlar)

**Öğrenci paneli**
- **Bugün**: haftalık ilerleme şeridi ve seri sayacı, kalori/protein/su halkaları, günün antrenmanı, yaklaşan randevu, check-in hatırlatması
- **Beslenme**: son 14 günün gün şeridi, kalan kalori göstergesi, 4 öğün için **fotoğraf (kamera/galeri)** + açıklama + tahmini kalori/protein (yerleşik yiyecek listesi, son yenenler), dokunmatik su bardakları, antrenörün öğün planı
- **Antrenman**: haftalık program, **set bazlı kayıt** (kg × tekrar, set başına ✓, “geçen sefer” değerleri), otomatik dinlenme sayacı (±15 sn)
- **Randevu**: iPhone Takvim tarzı ay görünümünde boş günler, Sabah/Öğleden sonra/Akşam gruplu saatler, talep gönderme/iptal, kalan ders paketi
- **Check-in**: haftada bir kilo (±0,1 kg adımlayıcı, öncekine göre fark), uyku ve enerji (emoji ölçeği 1–5), isteğe bağlı ölçüler ve not

## Google Sheets şeması
Sekmeler ilk istekte (veya düzenleyicide `setup` çalıştırıldığında) otomatik oluşturulur. İstenen temel sütunlar korunmuş, işlevler için gereken ek sütunlar sağa eklenmiştir. Var olan bir sekmede eksik sütunlar sağa eklenir, mevcut veri silinmez.

| Sekme | Sütunlar |
|---|---|
| `Ogrenciler` | ID, AdSoyad, ErisimKodu, Hedef, BaslangicKilo, GuncelKilo, KalanDers, HedefKalori, HedefProtein, *HedefKarbonhidrat, HedefYag, Yas, Boy, ToplamDers, OgunPlani, KayitTarihi* |
| `AntrenmanProgramlari` | OgrenciID, Gun, HareketAdi, SetTekrar, Not, *ID, Sira, Set, Tekrar, Dinlenme* |
| `OgunKayitlari` | Tarih, OgrenciID, OgunTipi, Aciklama, Kalori, Protein, SuLitre, *KayitID, Zaman, Foto* (su girişleri `OgunTipi = Su` satırlarıdır; Foto = Drive küçük resim adresi) |
| `Randevular` | RandevuID, OgrenciID, Tarih, Saat, Durum (Bekliyor/Onayli/Tamamlandi/Iptal), *Not, DersDusuldu, OlusturmaZamani* |
| `GelisimLog` | Tarih, OgrenciID, Kilo, BelOlcusu, EnerjiPuani, Not, *ID, UykuPuani, GogusOlcusu, KolOlcusu, KalcaOlcusu* |
| `AntrenmanKayitlari` *(ek)* | Tarih, OgrenciID, HareketID, HareketAdi, Tamamlandi, Agirlik, Zaman |
| `Musaitlik` *(ek)* | Gun, Baslangic, Bitis, SlotDakika |

Tarih/saat/kod sütunları düz metin biçimindedir; Sheets bunları otomatik tarihe çevirmez.

## Kurulum (Deploy) adımları
### 1) Google Sheets + Apps Script
1. [sheets.new](https://sheets.new) ile boş bir E-Tablo oluştur (ör. “PT-Flow Veritabanı”).
2. **Uzantılar → Apps Script**'i aç. `Code.gs` içeriğini tamamen sil, bu depodaki `apps-script/Code.gs` dosyasını yapıştır ve kaydet. (Dosyayı uygulamanın kurulum ekranındaki “Code.gs dosyasını indir” bağlantısından da alabilirsin.)
4. Üstteki fonksiyon listesinden `setup`'ı seç → **Çalıştır**. İzin ekranında hesabını seç → “Gelişmiş” → “(güvenli değil) sayfasına git” → **İzin ver**. Sekmeler oluşur.
5. **Dağıt → Yeni dağıtım** → tür: **Web uygulaması**.
   - Açıklama: `PT-Flow v1`
   - **Şu kullanıcı olarak çalıştır: Ben**
   - **Erişimi olanlar: Herkes** (öğrenciler Google hesabı olmadan bağlanabilsin diye; yetkilendirme antrenör şifresi ve erişim kodlarıyla yapılır)
6. **Dağıt**'a bas ve verilen **Web uygulaması URL'sini** (`https://script.google.com/macros/s/…/exec`) kopyala.
7. Kontrol: URL'yi tarayıcıda açınca `{"ok":true,"data":{"app":"PT-Flow","status":"çalışıyor",…}}` görmelisin.

> **Öğün fotoğrafları:** Fotoğraflar E-Tablonun sahibinin Google Drive'ında “Fitiko Öğün Fotoğrafları” klasörüne kaydedilir (bağlantıya sahip olan görüntüleyebilir). Bu sürüme güncellerken `Code.gs`'yi yapıştırdıktan sonra düzenleyicide **`setup`'ı bir kez çalıştırıp Drive iznini ver**, sonra yeni sürüm olarak dağıt. Fotoğraflar tarayıcıda ~1080 px JPEG'e küçültülerek gönderilir.

> `Code.gs`'yi sonradan değiştirirsen: **Dağıt → Dağıtımları yönet → ✏️ Düzenle → Sürüm: Yeni sürüm → Dağıt**. Böylece URL değişmez.
> Yönetici şifresi `Code.gs`'deki `YONETICI_SIFRE` satırıdır. Çok fazla hatalı deneme nedeniyle giriş kilitlenirse düzenleyicide `resetAdminLogin` fonksiyonunu çalıştır.
> Tüm öğrencileri, hocaları ve kayıtlarını silmek için (geri alınamaz) düzenleyicide `tumOgrencileriVeHocalariSil` fonksiyonunu çalıştır.

### 2) Ön yüz
```bash
npm install
npm run dev          # http://localhost:3000  (geliştirme)
npm test             # Code.gs iş kuralları testleri (taklit Apps Script ortamında)
npm run build        # statik çıktı: out/
```
- `out/` klasörünü herhangi bir statik barındırmaya yükle (Netlify Drop, Vercel, Cloudflare Pages, GitHub Pages).
- Uygulamayı ilk açışta Web App URL'sini yapıştır → **Bağlan**. URL her cihazda bir kez girilir.
- URL'yi derlemeye gömmek istersen (öğrenciler hiçbir ayar yapmadan girsin): `NEXT_PUBLIC_API_URL=https://script.google.com/macros/s/…/exec npm run build`
- GitHub Pages gibi alt klasörde yayınlıyorsan: `NEXT_PUBLIC_BASE_PATH=/depo-adi` ekle.
- Telefonda tarayıcı menüsünden **Ana ekrana ekle** ile uygulama gibi kullanılır (PWA).

### 3) İlk kullanım
1. `Code.gs`'de `YONETICI_SIFRE` satırına şifreni yaz, dağıt. **Antrenörüm** sekmesinden yönetici olarak gir → **Hocalar**'dan hoca ekle, **Ayarlar**'dan haftalık müsaitliğini kaydet.
2. **+ Öğrenci** ile öğrenci ekle, oluşan 6 haneli kodu öğrenciye gönder (📤 Paylaş).
3. Öğrencinin kartına dokun → **Program** ve **Beslenme** sekmelerinden planını yaz.
4. Öğrenci kodu ile girip öğün/su/antrenman/randevu/check-in girer; sen öğrenci listesinden günlük durumu izlersin.

## API
Tüm istekler `POST <WebAppURL>` (gövde JSON, `Content-Type: text/plain` — CORS ön kontrolünü önlemek için):
```json
{ "action": "student.addMeal", "code": "KAYA42", "today": "2026-12-06", "now": "14:30",
  "data": { "OgunTipi": "Öğle", "Aciklama": "Tavuk, pilav", "Kalori": 550, "Protein": 40 } }
```
Yanıt: `{ "ok": true, "data": … }` veya `{ "ok": false, "error": "…" }`.

| İşlem | Kimlik | Açıklama |
|---|---|---|
| `login` | — | `{role:"coach", username, password}` → token · `{role:"student", code}` |
| `coach.dashboard` | token | öğrenciler + bugünkü durum, randevular, müsaitlik |
| `coach.saveStudent` / `coach.deleteStudent` | token | öğrenci ekle/güncelle/sil |
| `coach.studentDetail` | token | program, gelişim, son 14 gün öğün ve antrenman kayıtları, randevular |
| `coach.details` | token | birden çok öğrencinin detayı tek istekte (panel açılınca arka planda ön yükleme) |
| `coach.saveProgram` / `coach.saveNutrition` | token | haftalık program / makro hedefleri ve öğün planı |
| `coach.saveAvailability` | token | haftalık müsait saat aralıkları |
| `coach.setAppointment` / `coach.createAppointment` | token | durum değiştir (paket sayacı otomatik) / randevu ekle |
| `coach.changeCredentials` | token | kullanıcı adı / şifre değiştir |
| `student.dashboard` | code | tüm öğrenci verisi + boş randevu slotları |
| `student.addMeal` / `student.deleteMeal` / `student.water` | code | öğün ve su |
| `student.logExercise` | code | hareket tamamlandı + ağırlık |
| `student.requestAppointment` / `student.cancelAppointment` | code | randevu talebi / iptal |
| `student.checkin` | code | haftalık check-in |

Yazma işlemleri `LockService` ile sıraya alınır; aynı slota iki talep gelemez.

## Kod yapısı
- `apps-script/Code.gs` – Google Apps Script backend (doGet/doPost, şema, iş kuralları)
- `lib/api.ts` – sunucu bağlantısı, oturum, demo modu
- `lib/gasMock.mjs`, `lib/demoSeed.mjs` – demo/test için taklit Apps Script ortamı ve örnek veri
- `components/Login.tsx` – kurulum + giriş
- `components/coach/` – antrenör paneli (öğrenciler, öğrenci detayı, program düzenleyici, randevular, ayarlar)
- `components/student/` – öğrenci paneli (bugün, beslenme, antrenman, randevu, check-in)
- `scripts/test-backend.mjs` – backend testleri

## iPhone / mobil notları
- Ana ekrana eklenen uygulamada içerik çentik ve durum çubuğunun altına girmez (güvenli alan boşlukları).
- iOS'ta yazı alanlarına dokununca sayfa yakınlaşmaz.
- Ana ekran simgesi için PNG simgeler (`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`) vardır.

## Hız
- Giriş yanıtı ilk ekranın verisini de içerir; panel ikinci bir istek beklemeden açılır.
- Giriş ekranı açılınca Apps Script arka planda uyandırılır (soğuk başlangıç beklemesi giriş isteğine yansımaz).
- Antrenör paneli açılınca tüm öğrenci detayları tek istekte önceden yüklenir; öğrenci kartı anında açılır.
- Ekranlar son bilinen veriyle anında açılır, arkada tazelenir; okuma sonuçları sunucuda 10 dk önbellekte tutulur.
- Sunucu, öğrenci kayıtlarını istek başına bir kez gruplar (öğrenci × satır taraması yok); boş randevu saatleri istek içinde bir kez hesaplanır.

## Sınırlamalar
- Apps Script her istekte ~1–2 sn yanıt süresine sahiptir; uygulama su ve antrenman işaretlerinde iyimser güncelleme kullanır.
- Ücretsiz Google hesabı kotaları (günde ~20.000 URL isteği) tek bir antrenör için fazlasıyla yeterlidir.
- Erişim kodu bilen herkes o öğrencinin paneline girebilir; kodu yalnızca öğrenciyle paylaş.
