// Code.gs'i taklit Apps Script ortamında çalıştırıp temel iş kurallarını doğrular: node scripts/test-backend.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createGasRuntime } from "../lib/gasMock.mjs";
import { seedDemo } from "../lib/demoSeed.mjs";

const src = readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8");
const rt = createGasRuntime(src, { load: () => null, save: () => {} });
const pad = (n) => String(n).padStart(2, "0");
const d = new Date();
const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const call = (req) => rt.call({ today, now: "06:00", ...req });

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
assert.equal(r.data.meals.length, 4); // 2 öğün + 2 su satırı
const sd = r.data;
assert.ok(sd.thisWeekCheckin === null || sd.thisWeekCheckin.Tarih >= today.slice(0, 8));

// Su: +250 / -250
assert.equal(stu("KAYA42", "student.water", { Tarih: today, ml: 250 }).data, 1);
assert.equal(stu("KAYA42", "student.water", { Tarih: today, ml: -250 }).data, 0.75);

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

// Kullanıcı adı / şifre değiştirme
const other = call({ action: "login", data: { role: "coach", username: "admin", password: "admin123" } }).data.token;
assert.equal(call({ action: "coach.changeCredentials", token, data: { currentPassword: "yanlis", newUsername: "omer", newPassword: "guclu-sifre" } }).ok, false);
assert.equal(call({ action: "coach.changeCredentials", token, data: { currentPassword: "admin123", newUsername: "omer", newPassword: "123" } }).ok, false);
assert.ok(coach("coach.changeCredentials", { currentPassword: "admin123", newUsername: "Ömer", newPassword: "guclu-sifre" }));
assert.equal(coach("coach.dashboard", {}).credsDefault, false);
assert.equal(call({ action: "coach.dashboard", token: other }).ok, false, "diğer oturumlar kapanmalı");
assert.equal(call({ action: "login", data: { role: "coach", username: "admin", password: "admin123" } }).ok, false);
assert.equal(call({ action: "login", data: { role: "coach", pin: "admin123" } }).ok, false);
const nl = call({ action: "login", data: { role: "coach", username: "ömer", password: "guclu-sifre" } });
assert.ok(nl.ok, nl.error);
assert.equal(nl.data.mustChange, false);
// Kaba kuvvet kilidi
for (let i = 0; i < 5; i++) call({ action: "login", data: { role: "coach", username: "ömer", password: "x" } });
assert.match(call({ action: "login", data: { role: "coach", username: "ömer", password: "guclu-sifre" } }).error, /Çok fazla/);
assert.ok(!Object.values(rt.state.props).includes("guclu-sifre"), "şifre düz metin saklanmamalı");

// 1000 satır sınırı: çok sayıda kayıt eklenebilmeli
const nl2 = call({ action: "login", data: { role: "coach", username: "ömer", password: "guclu-sifre" } });
assert.ok(!nl2.ok); // hâlâ kilitli; kilidi kaldırıp devam et
rt.state.props.LOGIN_LOCK_UNTIL = "0";
for (let i = 0; i < 1100; i++) {
  const x = stu("KAYA42", "student.water", { Tarih: today, ml: 250 });
  if (!x.ok) throw new Error("su kaydı " + i + ": " + x.error);
}
assert.ok(rt.state.max.OgunKayitlari > 1000);
assert.equal(stu("KAYA42", "student.dashboard", {}).data.meals.filter((m) => m.OgunTipi === "Su").length, 1102);

// Öğün fotoğrafı (Drive olmayan ortamda küçük resim doğrudan saklanır), fotoğraflı/açıklamasız öğün
const img = "data:image/jpeg;base64," + "A".repeat(400);
let pm = stu("AYDN18", "student.addMeal", { Tarih: today, OgunTipi: "Akşam", Aciklama: "", Kalori: 450, Protein: 30, Foto: img });
assert.ok(pm.ok, pm.error);
assert.equal(pm.data.Foto, img);
assert.equal(pm.data.Aciklama, "Fotoğraflı öğün");
assert.equal(stu("AYDN18", "student.addMeal", { Tarih: today, OgunTipi: "Akşam", Foto: "javascript:alert(1)" }).ok, false);
assert.equal(stu("AYDN18", "student.addMeal", { Tarih: today, OgunTipi: "Akşam", Aciklama: "" }).ok, false);
const sd2 = stu("AYDN18", "student.dashboard", {}).data;
assert.ok(sd2.meals.some((m) => m.Foto === img));
assert.ok(sd2.recent[today] && sd2.recent[today].kcal >= 450, "son günler özeti");
assert.equal(Object.keys(sd2.recent).length, 14);
assert.ok(stu("AYDN18", "student.deleteMeal", { id: pm.data.KayitID }).ok);

// Sekmeler
assert.deepEqual(Object.keys(rt.state.sheets).sort(), ["AntrenmanKayitlari", "AntrenmanProgramlari", "GelisimLog", "Musaitlik", "Ogrenciler", "OgunKayitlari", "Randevular"]);
console.log("Tüm backend testleri geçti ✔");
