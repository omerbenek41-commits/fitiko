// Code.gs'i taklit Apps Script ortamında çalıştırıp temel iş kurallarını doğrular: node scripts/test-backend.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createGasRuntime } from "../lib/gasMock.mjs";
import { seedDemo } from "../lib/demoSeed.mjs";

// Yönetici şifresini kullanıcı Code.gs'ye kendisi yazar; testte örnek bir şifre verilir
const src = readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8") + "\n;CONFIG.YONETICI_SIFRE = 'admin123';";
// SHEETS_API=1: "Google Sheets API" gelişmiş hizmeti açıkken (toplu okuma) aynı testler
const rt = createGasRuntime(src, { load: () => null, save: () => {} }, { sheetsApi: !!process.env.SHEETS_API });
const pad = (n) => String(n).padStart(2, "0");
const d = new Date();
const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const call = (req) => rt.call({ today, now: "06:00", ...req });
const addDaysT = (s, n) => { const x = new Date(s + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

console.log(rt.setup());
const seeded = seedDemo(call);
let r = call({ action: "login", data: { role: "coach", username: "admin", password: "0000" } });
assert.equal(r.ok, false);
assert.equal(call({ action: "login", data: { role: "coach", username: "baska", password: "admin123" } }).ok, false);
r = call({ action: "login", data: { role: "coach", username: " Admin ", password: "admin123" } });
assert.ok(r.ok, r.error);
assert.equal(r.data.mustChange, false, "admin / admin123 ile zorunlu şifre değişikliği yok");
assert.ok(r.data.dashboard && r.data.dashboard.students.length === 3, "girişte panel verisi de döner");
assert.ok(call({ action: "login", data: { role: "coach", pin: "admin123" } }).ok, "eski sürüm (pin) uyumluluğu");
const token = r.data.token;
const coach = (action, data) => { const x = call({ action, token, data }); if (!x.ok) throw new Error(action + ": " + x.error); return x.data; };
const stu = (code, action, data) => call({ action, code, data });

const dash = coach("coach.dashboard", {});
assert.equal(dash.students.length, 3);
const ayse = dash.students.find((s) => s.ErisimKodu === "KAYA42");
assert.equal(ayse.KalanDers, 11, "tamamlanan ders paketten düşmeli");
assert.equal(ayse.GuncelKilo, 69.6);
assert.equal(ayse.durum.mealCount, 2);
assert.equal(ayse.durum.water, 0.75);
assert.ok(ayse.durum.planCount >= 3 && ayse.durum.doneCount === 1);
assert.ok(dash.appointments.some((a) => a.Durum === "Bekliyor"));

// Hız: toplu detay, 7 günlük uyum özeti, öğrenci girişinde panel verisi
{
  const ids = dash.students.map((x) => x.ID);
  const all = coach("coach.details", { ids });
  assert.deepEqual(Object.keys(all).sort(), [...ids].sort());
  assert.deepEqual(all[ayse.ID], coach("coach.studentDetail", { id: ayse.ID }), "toplu detay tekil detayla aynı olmalı");
  const d0 = coach("coach.dashboard", {}).students.find((x) => x.ID === ayse.ID).durum;
  assert.ok(d0.plan7 > 0 && d0.done7 >= 1 && d0.done7 <= d0.plan7, "7 günlük antrenman uyumu");
  assert.ok(d0.mealDays7 >= 1 && typeof d0.checkinThisWeek === "boolean");
  const sl = call({ action: "login", data: { role: "student", code: "kaya42" } });
  assert.ok(sl.ok && sl.data.dashboard && sl.data.dashboard.student.ErisimKodu === "KAYA42", "öğrenci girişinde panel verisi");
}

// Yetkisiz erişim
assert.equal(call({ action: "coach.dashboard", token: "x" }).ok, false);
assert.equal(stu("YANLIS", "student.dashboard", {}).ok, false);

// Öğrenci akışı
r = stu("kaya42", "student.dashboard", {});
assert.ok(r.ok, r.error);
assert.equal(r.data.meals.length, 3); // 2 öğün + günün tek su satırı (su günde tek satırda toplanır)
const sd = r.data;
assert.ok(sd.thisWeekCheckin === null || sd.thisWeekCheckin.Tarih >= today.slice(0, 8));

// Su: +250 / -250
assert.equal(stu("KAYA42", "student.water", { Tarih: today, ml: 250 }).data, 1);
assert.equal(stu("KAYA42", "student.water", { Tarih: today, ml: -250 }).data, 0.75);
{
  // Su günde tek satır: bardak eklemek yeni satır açmaz; geri almak yalnızca miktarı düşürür, sıfırlanınca satır silinir
  const suRows = () => rt.state.sheets.OgunKayitlari.filter((x) => x[1] === sd.student.ID && x[0] === today && x[2] === "Su").length;
  assert.equal(suRows(), 1);
  assert.equal(stu("KAYA42", "student.water", { Tarih: today, ml: 500 }).data, 1.25);
  assert.equal(suRows(), 1);
  assert.equal(stu("KAYA42", "student.water", { Tarih: today, ml: -2000 }).data, 0);
  assert.equal(suRows(), 0);
  assert.equal(stu("KAYA42", "student.water", { Tarih: today, ml: -250 }).data, 0, "su yokken geri almak hata vermez");
  assert.equal(stu("KAYA42", "student.water", { Tarih: today, ml: 750 }).data, 0.75);
  // Eski sürümden kalan çoklu su satırları toplamda sayılır; geri alma en son satırdan düşer
  const y = addDaysT(today, -1);
  const before = stu("KAYA42", "student.dashboard", { date: y }).data.meals.filter((x) => x.OgunTipi === "Su").reduce((a, x) => a + x.SuLitre, 0);
  rt.state.sheets.OgunKayitlari.push([y, sd.student.ID, "Su", "250 ml su", 0, 0, 0.25, "wold1", y + "T08:00:00Z", ""], [y, sd.student.ID, "Su", "250 ml su", 0, 0, 0.25, "wold2", y + "T09:00:00Z", ""]);
  rt.state.props.DATA_VER = "t" + Math.random();
  assert.ok(stu("KAYA42", "student.water", { Tarih: y, ml: 250 }).ok);
  const dayWater = () => Math.round(stu("KAYA42", "student.dashboard", { date: y }).data.meals.filter((x) => x.OgunTipi === "Su").reduce((a, x) => a + x.SuLitre, 0) * 1000) / 1000;
  assert.equal(dayWater(), Math.round((before + 0.75) * 1000) / 1000, "eski satırlar toplamda sayılır");
  // Geri alma: önce bu sürümün satırından düşer; o satır bitince eski satırlardan
  const rowsOfDay = () => rt.state.sheets.OgunKayitlari.filter((r) => r[0] === y && r[1] === sd.student.ID && r[2] === "Su").length;
  for (let i = 0; i < 40 && dayWater() > 0; i++) stu("KAYA42", "student.water", { Tarih: y, ml: -250 });
  assert.equal(dayWater(), 0, "tüm su geri alınabilmeli (eski satırlar dahil)");
  assert.equal(rowsOfDay(), 0);
}

// Su ve antrenman kaydı sekmeyi baştan okumadan, türetilmiş kimlikle tek satırda tutulur
{
  const before = rt.state.sheets.OgunKayitlari.length;
  stu("KAYA42", "student.water", { Tarih: today, ml: 250 });
  stu("KAYA42", "student.water", { Tarih: today, ml: 250 });
  const wrows = rt.state.sheets.OgunKayitlari.filter((r) => r[0] === today && r[1] === sd.student.ID && r[2] === "Su");
  assert.equal(wrows.length, 1, "günde tek su satırı");
  assert.ok(rt.state.sheets.OgunKayitlari.length <= before + 1);
}

// Son 14 günün kayıtları dashboard'da: ön yüz gün değiştirirken sunucuyu beklemez
{
  const h = stu("KAYA42", "student.dashboard", {}).data.history;
  assert.ok(h && h.from === addDaysT(today, -13), "history.from");
  assert.ok(h.meals.length > 0 && h.meals.every((x) => x.Tarih >= h.from && x.Tarih <= today && x.OgrenciID === sd.student.ID));
  assert.ok(h.workoutLogs.every((x) => x.Tarih >= h.from && x.Tarih <= today));
  const y = addDaysT(today, -2);
  const real = stu("KAYA42", "student.dashboard", { date: y }).data;
  assert.deepEqual(h.meals.filter((x) => x.Tarih === y).map((x) => x.KayitID).sort(), real.meals.map((x) => x.KayitID).sort(), "history ile o günün gerçek kayıtları aynı");
  assert.deepEqual(h.workoutLogs.filter((x) => x.Tarih === y).map((x) => x.HareketID).sort(), real.workoutLogs.map((x) => x.HareketID).sort());
}

// Öğün ekle / sil
const m = stu("KAYA42", "student.addMeal", { Tarih: today, OgunTipi: "Akşam", Aciklama: "Köfte", Kalori: 450, Protein: 30 }).data;
assert.equal(stu("AYDN18", "student.deleteMeal", { id: m.KayitID }).ok, false, "başkasının kaydı silinemez");
assert.ok(stu("KAYA42", "student.deleteMeal", { id: m.KayitID }).ok);

// Antrenman kaydı upsert
const item = sd.program.find((p) => !sd.workoutLogs.some((l) => l.HareketID === p.ID));
stu("KAYA42", "student.logExercise", { Tarih: today, HareketID: item.ID, Tamamlandi: true, Agirlik: "60kg x 10" });
stu("KAYA42", "student.logExercise", { Tarih: today, HareketID: item.ID, Tamamlandi: false, Agirlik: "55kg x 10" });
r = stu("KAYA42", "student.dashboard", {});
assert.equal(r.data.workoutLogs.filter((l) => l.HareketID === item.ID).length, 1);

// Randevu: dolu slot tekrar alınamaz, onay/tamamla/iptal paket sayacı
const slots = r.data.freeSlots;
const day = Object.keys(slots).sort().pop();
const t = slots[day][0];
const a = stu("KAYA42", "student.requestAppointment", { Tarih: day, Saat: t });
assert.ok(a.ok, a.error);
// Yanıt güncel durumu taşır: ikinci bir istek atmadan ekran güncellenebilir
assert.ok(a.data.appointments.some((x) => x.RandevuID === a.data.appointment.RandevuID));
assert.ok(!(a.data.freeSlots[day] || []).includes(t), "alınan saat boş listeden düşmeli");
a.data = a.data.appointment;
assert.equal(stu("AYDN18", "student.requestAppointment", { Tarih: day, Saat: t }).ok, false, "çakışma");
assert.ok(!(stu("AYDN18", "student.dashboard", {}).data.freeSlots[day] || []).includes(t));
coach("coach.setAppointment", { id: a.data.RandevuID, status: "Tamamlandi" });
let k = coach("coach.studentDetail", { id: ayse.ID }).student.KalanDers;
assert.equal(k, 10);
coach("coach.setAppointment", { id: a.data.RandevuID, status: "Tamamlandi" });
assert.equal(coach("coach.studentDetail", { id: ayse.ID }).student.KalanDers, 10, "iki kez düşmemeli");
coach("coach.setAppointment", { id: a.data.RandevuID, status: "Iptal" });
assert.equal(coach("coach.studentDetail", { id: ayse.ID }).student.KalanDers, 11, "iptalde iade");

// Geçmişte kalmış (onay bekleyen / işaretlenmemiş) randevular yeni randevuyu engellemez
{
  const yesterday = new Date(Date.now() - 864e5);
  const y = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
  const det0 = coach("coach.studentDetail", { id: ayse.ID });
  const kalan = det0.student.KalanDers;
  coach("coach.saveStudent", { student: { ...det0.student, KalanDers: 1, ToplamDers: det0.student.ToplamDers } });
  // Öğrencinin aktif randevularını temizle, sonra dün için onaylı bir ders ekle
  det0.appointments.filter((x) => x.Durum === "Bekliyor" || x.Durum === "Onayli").forEach((x) => coach("coach.setAppointment", { id: x.RandevuID, status: "Iptal" }));
  coach("coach.createAppointment", { studentId: ayse.ID, Tarih: y, Saat: "10:00" });
  const fs = stu("KAYA42", "student.dashboard", {}).data.freeSlots;
  const d2 = Object.keys(fs).sort()[0];
  const b = stu("KAYA42", "student.requestAppointment", { Tarih: d2, Saat: fs[d2][0] });
  assert.ok(b.ok, "geçmiş randevu engellememeli: " + b.error);
  assert.equal(stu("KAYA42", "student.requestAppointment", { Tarih: d2, Saat: fs[d2][1] || fs[d2][0] }).ok, false, "paket sınırı yine geçerli");
  const c = stu("KAYA42", "student.cancelAppointment", { id: b.data.appointment.RandevuID });
  assert.ok(c.ok, c.error);
  assert.ok(c.data.freeSlots[d2].includes(fs[d2][0]), "iptal edilen saat yeniden boşalmalı");
  coach("coach.saveStudent", { student: { ...det0.student, KalanDers: kalan } });
}

// Çakışma: antrenörün 30 dk kaydırılmış eklediği ders, kesişen slotları kapatır
{
  const fs = stu("AYDN18", "student.dashboard", {}).data.freeSlots;
  const d3 = Object.keys(fs).sort().pop();
  const first = fs[d3][0];
  const [h, mi] = first.split(":").map(Number);
  const shifted = `${pad(h + Math.floor((mi + 30) / 60))}:${pad((mi + 30) % 60)}`;
  const aydin = dash.students.find((x) => x.ErisimKodu === "AYDN18");
  coach("coach.createAppointment", { studentId: aydin.ID, Tarih: d3, Saat: shifted });
  const after = stu("KAYA42", "student.dashboard", {}).data.freeSlots[d3] || [];
  assert.ok(!after.includes(first), "kesişen slot dolu görünmeli");
  assert.equal(stu("KAYA42", "student.requestAppointment", { Tarih: d3, Saat: first }).ok, false);
}

// Check-in aynı hafta güncellenir
const before = coach("coach.studentDetail", { id: ayse.ID }).progress.length;
stu("KAYA42", "student.checkin", { Kilo: 69.2, UykuPuani: 5, EnerjiPuani: 4 });
stu("KAYA42", "student.checkin", { Kilo: 69.0, UykuPuani: 5, EnerjiPuani: 4 });
const det = coach("coach.studentDetail", { id: ayse.ID });
assert.equal(det.progress.length, before + 1);
assert.equal(det.student.GuncelKilo, 69);

// Program kaydı ID'leri korur
const prog = det.program;
const saved = coach("coach.saveProgram", { studentId: ayse.ID, items: prog });
assert.deepEqual(saved.map((x) => x.ID), prog.map((x) => x.ID));

// Otomatik kod üretimi ve benzersizlik
const n = coach("coach.saveStudent", { student: { AdSoyad: "Çağrı Şahin", Hedef: "Kondisyon", BaslangicKilo: 80, KalanDers: 10 } });
assert.match(n.ErisimKodu, /^SAHI\d{2}$/);
assert.equal(call({ action: "coach.saveStudent", token, data: { student: { AdSoyad: "X", Hedef: "Kondisyon", ErisimKodu: "KAYA42" } } }).ok, false);
// Silinen öğrencinin aktif randevusu o saati herkese kapatmamalı
{
  const fs = stu("KAYA42", "student.dashboard", {}).data.freeSlots;
  const d4 = Object.keys(fs).sort()[0];
  const slot = fs[d4][0];
  coach("coach.createAppointment", { studentId: n.ID, Tarih: d4, Saat: slot });
  assert.ok(!(stu("KAYA42", "student.dashboard", {}).data.freeSlots[d4] || []).includes(slot));
  coach("coach.deleteStudent", { id: n.ID });
  assert.ok(stu("KAYA42", "student.dashboard", {}).data.freeSlots[d4].includes(slot), "silinen öğrencinin saati boşalmalı");
}
assert.equal(coach("coach.dashboard", {}).students.length, 3);

// Çok satırlı silme (program kaydı) diğer öğrencilerin satırlarını bozmamalı
{
  const aydin = dash.students.find((x) => x.ErisimKodu === "AYDN18");
  const before = coach("coach.studentDetail", { id: aydin.ID }).program;
  const mine = coach("coach.studentDetail", { id: ayse.ID }).program;
  coach("coach.saveProgram", { studentId: ayse.ID, items: mine.slice(0, 1) });
  assert.equal(coach("coach.studentDetail", { id: ayse.ID }).program.length, 1);
  assert.deepEqual(coach("coach.studentDetail", { id: aydin.ID }).program, before);
}

// Yönetici şifresi yalnızca Code.gs'den değişir
assert.equal(call({ action: "coach.changeCredentials", token, data: { currentPassword: "admin123", newPassword: "guclu-sifre" } }).ok, false);
assert.equal(coach("coach.dashboard", {}).isAdmin, true);

// ---- Yönetici paneli: hoca ekle / listele / pasifleştir / sil ----
const DAYN = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const tmr = new Date(d.getTime() + 86400000);
const tomorrow = `${tmr.getFullYear()}-${pad(tmr.getMonth() + 1)}-${pad(tmr.getDate())}`;
{
  assert.equal(call({ action: "admin.saveCoach", token, data: { coach: { AdSoyad: "Ali Hoca", KullaniciAdi: "ali", Sifre: "123" } } }).ok, false, "kısa şifre");
  assert.equal(call({ action: "admin.saveCoach", token, data: { coach: { AdSoyad: "X", KullaniciAdi: "admin", Sifre: "123456" } } }).ok, false, "yönetici adı alınamaz");
  const ali = coach("admin.saveCoach", { coach: { AdSoyad: "Ali Hoca", KullaniciAdi: "Ali", Sifre: "ali-sifre", Telefon: "555" } });
  assert.equal(ali.KullaniciAdi, "ali");
  assert.equal(call({ action: "admin.saveCoach", token, data: { coach: { AdSoyad: "Başka", KullaniciAdi: "ali", Sifre: "123456" } } }).ok, false, "aynı kullanıcı adı");
  assert.ok(!JSON.stringify(rt.state.sheets.Hocalar).includes("ali-sifre"), "hoca şifresi düz metin saklanmamalı");
  assert.equal(call({ action: "login", data: { role: "coach", username: "ali", password: "yanlis" } }).ok, false);
  const al = call({ action: "login", data: { role: "coach", username: "ali", password: "ali-sifre" } });
  assert.ok(al.ok && al.data.admin === false, al.error);
  const at = al.data.token;
  const asAli = (action, data = {}) => {
    const x = call({ action, token: at, data });
    if (!x.ok) throw new Error(action + ": " + x.error);
    return x.data;
  };
  // Hoca yalnızca kendi öğrencilerini görür, yönetici işlemlerine erişemez
  const ad = asAli("coach.dashboard");
  assert.equal(ad.students.length, 0);
  assert.equal(ad.isAdmin, false);
  assert.equal(ad.username, "Ali Hoca");
  assert.equal(call({ action: "coach.studentDetail", token: at, data: { id: ayse.ID } }).ok, false);
  assert.equal(call({ action: "coach.saveProgram", token: at, data: { studentId: ayse.ID, items: [] } }).ok, false);
  assert.equal(call({ action: "admin.overview", token: at }).ok, false);
  assert.equal(call({ action: "admin.saveCoach", token: at, data: { coach: { AdSoyad: "Y", KullaniciAdi: "yy", Sifre: "123456" } } }).ok, false);
  const zs = asAli("coach.saveStudent", { student: { AdSoyad: "Zeki Su", Hedef: "Kondisyon", KalanDers: 5 } });
  assert.equal(asAli("coach.dashboard").students.length, 1);
  assert.ok(!coach("coach.dashboard").students.some((x) => x.ID === zs.ID), "yönetici panelinde başka hocanın öğrencisi yok");
  const ov = coach("admin.overview");
  assert.deepEqual(ov.coaches.find((c) => c.ID === ali.ID).students.map((x) => x.ID), [zs.ID]);
  assert.ok(ov.admin.students.some((x) => x.ID === ayse.ID));
  // Müsaitlik ve boş saatler hocaya göre
  const adminAvail = coach("coach.dashboard").availability.length;
  asAli("coach.saveAvailability", { slots: [{ Gun: DAYN[tmr.getDay()], Baslangic: "07:00", Bitis: "09:00", SlotDakika: 60 }] });
  assert.equal(coach("coach.dashboard").availability.length, adminAvail, "yöneticinin saatleri değişmez");
  assert.deepEqual(stu(zs.ErisimKodu, "student.dashboard", {}).data.freeSlots[tomorrow], ["07:00", "08:00"]);
  assert.ok(stu(zs.ErisimKodu, "student.requestAppointment", { Tarih: tomorrow, Saat: "07:00" }).ok);
  assert.ok(!coach("coach.dashboard").appointments.some((a) => a.OgrenciID === zs.ID), "başka hocanın randevusu görünmez");
  assert.ok(asAli("coach.dashboard").appointments.some((a) => a.OgrenciID === zs.ID));
  // Pasif hoca giremez, açık oturumu kapanır
  coach("admin.saveCoach", { coach: { ID: ali.ID, AdSoyad: "Ali Hoca", KullaniciAdi: "ali", Aktif: false } });
  assert.equal(call({ action: "coach.dashboard", token: at }).ok, false);
  assert.match(call({ action: "login", data: { role: "coach", username: "ali", password: "ali-sifre" } }).error, /pasif/);
  // Yeniden aktif + şifre sıfırlama; hoca kendi şifresini değiştirir
  coach("admin.saveCoach", { coach: { ID: ali.ID, AdSoyad: "Ali Hoca", KullaniciAdi: "ali", Aktif: true, Sifre: "yeni-sifre" } });
  const al2 = call({ action: "login", data: { role: "coach", username: "ali", password: "yeni-sifre" } });
  assert.ok(al2.ok, al2.error);
  assert.ok(call({ action: "coach.changeCredentials", token: al2.data.token, data: { currentPassword: "yeni-sifre", newPassword: "kendi-sifrem" } }).ok);
  assert.ok(call({ action: "login", data: { role: "coach", username: "ali", password: "kendi-sifrem" } }).ok);
  // Öğrenci taşıma ve hoca silme: öğrenciler yöneticiye geçer
  const b = coach("admin.saveCoach", { coach: { AdSoyad: "Burcu Hoca", KullaniciAdi: "burcu", Sifre: "burcu-sifre" } });
  coach("admin.moveStudent", { studentId: zs.ID, coachId: b.ID });
  assert.deepEqual(coach("admin.overview").coaches.find((c) => c.ID === b.ID).students.map((x) => x.ID), [zs.ID]);
  assert.equal(coach("admin.deleteCoach", { id: b.ID }).moved, 1);
  assert.ok(coach("coach.dashboard").students.some((x) => x.ID === zs.ID));
  coach("coach.deleteStudent", { id: zs.ID });
  coach("admin.deleteCoach", { id: ali.ID });
}

// Yazma + aynı yanıtta güncel ekran (ikinci istek gerekmez); başka rolün ekranı istenemez
{
  const w = call({ action: "student.water", code: "KAYA42", data: { Tarih: today, ml: 250 }, refresh: { action: "student.dashboard", data: {} } });
  assert.ok(w.ok && w.fresh && w.fresh.action === "student.dashboard" && w.fresh.data.student.ErisimKodu === "KAYA42");
  const w2 = call({ action: "student.water", code: "KAYA42", data: { Tarih: today, ml: -250 }, refresh: { action: "coach.dashboard", data: {} } });
  assert.ok(w2.ok && !w2.fresh);
}

// Kaba kuvvet kilidi (kullanıcı adına göre) ve kilidi açma
for (let i = 0; i < 5; i++) call({ action: "login", data: { role: "coach", username: "admin", password: "x" } });
assert.match(call({ action: "login", data: { role: "coach", username: "admin", password: "admin123" } }).error, /Çok fazla/);
assert.ok(!Object.values(rt.state.props).includes("admin123"), "şifre özelliklerde saklanmamalı");
rt.run("resetAdminLogin");
assert.ok(call({ action: "login", data: { role: "coach", username: "admin", password: "admin123" } }).ok);

// 1000 satır sınırı: çok sayıda kayıt eklenebilmeli
const mealsBefore = stu("KAYA42", "student.dashboard", {}).data.meals.length;
for (let i = 0; i < 1100; i++) {
  const x = stu("KAYA42", "student.addMeal", { Tarih: today, OgunTipi: "Ara Öğün", Aciklama: "Elma " + i, Kalori: 50, Protein: 0 });
  if (!x.ok) throw new Error("öğün kaydı " + i + ": " + x.error);
}
assert.ok(rt.state.max.OgunKayitlari > 1000);
assert.equal(stu("KAYA42", "student.dashboard", {}).data.meals.length, mealsBefore + 1100);

// Öğün fotoğrafı (Drive olmayan ortamda küçük resim doğrudan saklanır), fotoğraflı/açıklamasız öğün
const img = "data:image/jpeg;base64," + "A".repeat(400);
let pm = stu("AYDN18", "student.addMeal", { Tarih: today, OgunTipi: "Akşam", Aciklama: "", Kalori: 450, Protein: 30, Foto: img });
assert.ok(pm.ok, pm.error);
assert.equal(pm.data.Foto, img);
assert.equal(pm.data.Aciklama, "Fotoğraflı öğün");
assert.equal(stu("AYDN18", "student.addMeal", { Tarih: today, OgunTipi: "Akşam", Foto: "javascript:alert(1)" }).ok, false);
assert.equal(stu("AYDN18", "student.addMeal", { Tarih: today, OgunTipi: "Akşam", Aciklama: "" }).ok, false);
assert.match(stu("AYDN18", "student.addMeal", { Tarih: today, OgunTipi: "Gece", Foto: img }).error, /Öğün tipi/, "geçersiz öğün fotoğraf yüklenmeden reddedilir");
const sd2 = stu("AYDN18", "student.dashboard", {}).data;
assert.ok(sd2.meals.some((m) => m.Foto === img));
assert.ok(sd2.recent[today] && sd2.recent[today].kcal >= 450, "son günler özeti");
assert.equal(Object.keys(sd2.recent).length, 14);
assert.ok(stu("AYDN18", "student.deleteMeal", { id: pm.data.KayitID }).ok);

// Sekmeler
assert.deepEqual(Object.keys(rt.state.sheets).sort(), ["AntrenmanKayitlari", "AntrenmanProgramlari", "GelisimLog", "Hocalar", "Musaitlik", "Ogrenciler", "OgunKayitlari", "Randevular"]);

// Toplu silme (düzenleyiciden): tüm öğrenciler, hocalar ve kayıtları gider; yönetici girişi ve saatleri kalır
{
  coach("admin.saveCoach", { coach: { AdSoyad: "Silinecek Hoca", KullaniciAdi: "silinecek", Sifre: "123456" } });
  const availBefore = coach("coach.dashboard").availability.length;
  const msg = rt.run("tumOgrencileriVeHocalariSil");
  assert.match(msg, /öğrenci/);
  for (const t of ["Ogrenciler", "Hocalar", "AntrenmanProgramlari", "OgunKayitlari", "Randevular", "GelisimLog", "AntrenmanKayitlari"]) {
    assert.equal(rt.state.sheets[t].slice(1).filter((row) => row && row.some((v) => v !== "" && v != null)).length, 0, t + " boşalmalı");
  }
  const lg = call({ action: "login", data: { role: "coach", username: "admin", password: "admin123" } });
  assert.ok(lg.ok);
  const dd = call({ action: "coach.dashboard", token: lg.data.token }).data;
  assert.equal(dd.students.length, 0);
  assert.equal(dd.availability.length, availBefore);
  assert.equal(call({ action: "login", data: { role: "student", code: "KAYA42" } }).ok, false);
}
console.log("Tüm backend testleri geçti ✔");

// Code.gs'nin yeni sürümü yapıştırılıp YONETICI_SIFRE satırı boş kalsa da yönetici girişi çalışmaya devam eder
{
  const src2 = readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8");
  const state = JSON.parse(JSON.stringify(rt.state));
  const rt2 = createGasRuntime(src2, { load: () => state, save: () => {} });
  const r1 = rt2.call({ today, now: "06:00", action: "login", data: { role: "coach", username: "admin", password: "admin123" } });
  assert.ok(r1.ok, "boş YONETICI_SIFRE ile son şifre geçerli kalmalı: " + r1.error);
  assert.equal(rt2.call({ today, now: "06:00", action: "login", data: { role: "coach", username: "admin", password: "yanlis" } }).ok, false);
  console.log("Yönetici şifresi yeni sürümde korunuyor ✔");
}
