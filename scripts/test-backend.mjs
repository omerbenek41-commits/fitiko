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
let r = call({ action: "login", data: { role: "coach", pin: "0000" } });
assert.equal(r.ok, false);
r = call({ action: "login", data: { role: "coach", pin: "1234" } });
assert.ok(r.ok);
const token = r.data.token;
const coach = (action, data) => { const x = call({ action, token, data }); if (!x.ok) throw new Error(action + ": " + x.error); return x.data; };
const stu = (code, action, data) => call({ action, code, data });

const dash = coach("coach.dashboard", {});
assert.equal(dash.students.length, 2);
const ayse = dash.students.find((s) => s.ErisimKodu === "KAYA42");
assert.equal(ayse.KalanDers, 11, "tamamlanan ders paketten düşmeli");
assert.equal(ayse.GuncelKilo, 69.6);
assert.equal(ayse.durum.mealCount, 2);
assert.equal(ayse.durum.water, 0.75);
assert.ok(ayse.durum.planCount >= 3 && ayse.durum.doneCount === 1);
assert.ok(dash.appointments.some((a) => a.Durum === "Bekliyor"));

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
assert.equal(stu("AYDN18", "student.requestAppointment", { Tarih: day, Saat: t }).ok, false, "çakışma");
assert.ok(!(stu("AYDN18", "student.dashboard", {}).data.freeSlots[day] || []).includes(t));
coach("coach.setAppointment", { id: a.data.RandevuID, status: "Tamamlandi" });
let k = coach("coach.studentDetail", { id: ayse.ID }).student.KalanDers;
assert.equal(k, 10);
coach("coach.setAppointment", { id: a.data.RandevuID, status: "Tamamlandi" });
assert.equal(coach("coach.studentDetail", { id: ayse.ID }).student.KalanDers, 10, "iki kez düşmemeli");
coach("coach.setAppointment", { id: a.data.RandevuID, status: "Iptal" });
assert.equal(coach("coach.studentDetail", { id: ayse.ID }).student.KalanDers, 11, "iptalde iade");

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
coach("coach.deleteStudent", { id: n.ID });
assert.equal(coach("coach.dashboard", {}).students.length, 2);

// PIN değiştirme
assert.ok(coach("coach.changePin", { oldPin: "1234", newPin: "9876" }));
assert.equal(call({ action: "login", data: { role: "coach", pin: "1234" } }).ok, false);
assert.ok(call({ action: "login", data: { role: "coach", pin: "9876" } }).ok);

// Sekmeler
assert.deepEqual(Object.keys(rt.state.sheets).sort(), ["AntrenmanKayitlari", "AntrenmanProgramlari", "GelisimLog", "Musaitlik", "Ogrenciler", "OgunKayitlari", "Randevular"]);
console.log("Tüm backend testleri geçti ✔");
