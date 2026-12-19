# Günlük test (ayrı test kopyası)

Canlı tabloya ve Apps Script dağıtımına dokunmaz: `apps-script/Code.gs` bellekte sahte bir E-Tabloyla çalışır. npm kurulumu gerekmez.

```
node gunluk-test/canli-test.mjs                                   # 5 antrenör + 10 öğrenci, ~0,1 sn
FITIKO_OGRENCI_BASINA=3 node gunluk-test/canli-test.mjs           # 5 antrenör + 15 öğrenci = 20 kişi
node gunluk-test/issue-ac.mjs --repo omerbenek41-commits/fitiko   # bulguları daily-test etiketiyle issue yapar
```

Rapor: `gunluk-test/sonuc/son.md` (git'e girmez). Süreler gerçek Apps Script için tahmindir (`olcum.mjs`).
Issue adımı aynı bulguyu tekrar açmaz, günceller; bugün görülmeyen bulgunun issue'sunu kapatır. Düzeltme yapmaz.

Gece işi: main'deki `.github/workflows/gece-testi.yml` her gece main'in koduyla bu klasörü 20 kişiyle çalıştırır, sonucu `gunluk-test-sonuc` dalına yazar (issue açmaz).
