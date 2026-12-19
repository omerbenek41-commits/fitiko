# PT-Flow Kurulum Rehberi (Google Sheets + Apps Script)

Bu adımları sırayla yap. Her adımda ne göreceğin de yazıyor.

---

## ADIM 1: Code.gs dosyasını aç
1. `apps-script/Code.gs` dosyasını indir.
   - GitHub'dan: https://github.com/omerbenek41-commits/fitiko/blob/main/apps-script/Code.gs → sağ üstteki **Raw** düğmesine bas.
2. Dosyaya sağ tıkla → **Birlikte aç → Not Defteri**. (Raw sayfasındaysan doğrudan o sayfada devam et.)
3. **Ctrl + A** (hepsini seç), sonra **Ctrl + C** (kopyala).
4. Bu pencereyi kapatma, açık kalsın.

---

## ADIM 2: Yeni Google E-Tablo aç
1. Tarayıcıda adres çubuğuna **sheets.new** yaz ve Enter'a bas.
2. Boş bir tablo açılır.
3. Sol üstte "Adsız e-tablo" yazan yere tıkla ve **PT-Flow** yaz.

---

## ADIM 3: Apps Script'i aç
1. Tablonun üst menüsünde **Uzantılar**'a tıkla.
2. Açılan listede **Apps Script**'e tıkla.
3. Yeni bir sekme açılır. Ortada şu yazıyı görürsün:
   ```
   function myFunction() {

   }
   ```

---

## ADIM 4: Kodu yapıştır
1. Bu yazının içine tıkla.
2. **Ctrl + A** ile hepsini seç ve **Delete** ile sil. Ekran boş kalmalı.
3. **Ctrl + V** ile kopyaladığın kodu yapıştır. Uzun bir kod gelir (yaklaşık 700 satır).
4. **Ctrl + S** ile kaydet. Üstteki 💾 simgesine de basabilirsin.

---

## ADIM 5: Kurulumu çalıştır
1. Üstte **▶ Çalıştır** düğmesinin sağında bir fonksiyon adı yazan bir kutu var.
2. O kutuya tıkla ve listeden **setup**'ı seç.
3. **▶ Çalıştır**'a bas.
4. "Yetkilendirme gerekli" penceresi çıkar → **İzinleri incele**.
5. Google hesabını seç.
6. "Google bu uygulamayı doğrulamadı" uyarısı çıkar. Bu normal, kodu sen eklediğin için çıkıyor:
   - Sol alttaki **Gelişmiş** yazısına tıkla.
   - En alttaki **... projesine git (güvenli değil)** yazısına tıkla. Kendi projen olduğu için güvenli.
   - **İzin ver**'e bas.
7. Altta "Yürütme tamamlandı" yazısını görmelisin.

✅ **Kontrol:** E-Tablo sekmesine geri dön. En altta yeni sekmeler görmelisin:
**Ogrenciler, AntrenmanProgramlari, OgunKayitlari, Randevular, GelisimLog, AntrenmanKayitlari, Musaitlik**

---

## ADIM 5b (önerilir): Hızlandırmayı aç — Google Sheets API
Ekranlar tüm sekmeleri tek istekte okur; panel açılışı yaklaşık 2 kat hızlanır. Açmazsan uygulama yine çalışır.
1. Apps Script'te sol menüde **Hizmetler**'in yanındaki **+**'ya bas.
2. Listeden **Google Sheets API**'yi seç → **Ekle**.
3. **setup**'ı bir kez daha çalıştır; izin isterse **İzin ver**.

---

## ADIM 6: İnternete yayınla
1. Apps Script sekmesine geri dön.
2. Sağ üstteki mavi **Dağıt** düğmesine tıkla → **Yeni dağıtım**.
3. "Tür seçin" yazısının yanındaki ⚙️ simgesine tıkla → **Web uygulaması**.
4. Ayarları şöyle yap:
   - **Açıklama:** PT-Flow
   - **Şu kullanıcı olarak çalıştır:** Ben
   - **Erişimi olanlar:** **Herkes** ← çok önemli
5. **Dağıt**'a bas. İzin isterse 5. adımdaki gibi yine izin ver.
6. Bir **Web uygulaması URL'si** çıkar. Yanındaki **Kopyala**'ya bas.
   Adres şöyle görünür: `https://script.google.com/macros/s/AKfy.../exec`
7. Bu adresi kaybetmemek için Not Defteri'ne yapıştırıp sakla.

---

## ADIM 7: Test et
1. Tarayıcıda **gizli pencere** aç (**Ctrl + Shift + N**).
2. Kopyaladığın adresi yapıştır ve Enter'a bas.
3. Şuna benzer bir yazı görmelisin:
   ```
   {"ok":true,"data":{"app":"PT-Flow","status":"çalışıyor",...}}
   ```
   Bunu görüyorsan **kurulum tamam** 🎉

---

## ADIM 8: Uygulamaya bağla
1. PT-Flow uygulamasını aç.
2. "Sunucu bağlantısı" kutusuna bu adresi yapıştır ve **Bağlan**'a bas.
3. Code.gs'nin en üstündeki **YONETICI_SIFRE** satırına kendi şifreni yaz (ör. `YONETICI_SIFRE: 'GizliSifrem'`), kaydet ve dağıt. Sonra **Antrenörüm** sekmesinde kullanıcı adı **admin** ve bu şifreyle gir. **Hocalar** sekmesinden hoca ekleyebilirsin.
4. Ayarlar'da müsait saatlerini kaydet, sonra **+ Öğrenci** ile öğrenci ekle ve çıkan 6 haneli kodu öğrenciye gönder.

---

## Sorun çıkarsa
| Sorun | Çözüm |
|---|---|
| Adres açılınca hata veya boş sayfa | Tarayıcıda birden fazla Google hesabı açık olabilir → **gizli pencerede** dene. |
| Uygulama "geçersiz yanıt" diyor | Dağıtımda **Erişimi olanlar: Herkes** seçili mi kontrol et. |
| Uygulama "sunucuya ulaşılamadı" diyor | Adres `/exec` ile bitmeli (`/dev` değil). İnternet bağlantını kontrol et. |
| Sekmeler oluşmadı | ADIM 5'i tekrar yap, izin ekranını sonuna kadar onayla. |
| `out/index.html`'e çift tıklayınca boş sayfa | Uygulama dosyadan açılmaz; `npm run dev` ile ya da Netlify/Vercel'e yükleyerek aç. |
| Yönetici şifresini unuttum | Code.gs'de **YONETICI_SIFRE** satırına bak / değiştir, kaydet, yeni sürüm olarak dağıt. |
| "Çok fazla hatalı deneme" | Apps Script'te fonksiyon listesinden **resetAdminLogin** seç → ▶ Çalıştır (kilitler açılır). |
| Her şeyi sıfırla | Fonksiyon listesinden **tumOgrencileriVeHocalariSil** → ▶ Çalıştır. Tüm öğrenciler, hocalar ve kayıtları silinir (geri alınamaz; gerekirse E-Tablo → Dosya → Sürüm geçmişi). |
| Code.gs'yi değiştirdim | **Dağıt → Dağıtımları yönet → ✏️ → Sürüm: Yeni sürüm → Dağıt** (adres değişmez). |

## Code.gs'yi güncelleme (yeni sürüm geldiğinde)
1. GitHub'dan yeni `apps-script/Code.gs`'yi kopyala (Raw → Ctrl+A → Ctrl+C).
2. Apps Script'te eski kodun hepsini seçip sil, yenisini yapıştır, **Ctrl+S** ile kaydet.
3. **Dağıt → Dağıtımları yönet** → dağıtımının yanındaki **✏️ (Düzenle)**.
4. **Sürüm** kutusunda **Yeni sürüm**'ü seç → **Dağıt**.
5. Adres (`/exec`) değişmez; uygulama hemen yeni kodu kullanır. Verilerin silinmez.

> ⚠️ "Yeni dağıtım" oluşturma; o zaman adres değişir ve uygulama bağlantısını kaybeder.

> Sütun başlıklarını ve sekme adlarını değiştirme; uygulama verileri bu adlarla bulur.
