// 10 eş zamanlı kullanıcı simülasyonu: node scripts/sim-10-users.mjs
// 1 yönetici + 2 hoca + 7 öğrenci, gerçek Code.gs'yi taklit Apps Script ortamında çalıştırır.
//  - İş kuralları ve veri ayrımı (her adımda tutarlılık kontrolleri)
//  - Her işlemin E-Tablo / özellik / önbellek çağrı sayısı ve kilit içindeki payı
//  - Gecikme modeli ile kullanıcıların gördüğü süre (kilit sırası dahil)
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createGasRuntime } from "../lib/gasMock.mjs";

const SRC = readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8") + "\n;CONFIG.YONETICI_SIFRE = 'yonetici-sifre';";
const QUIET = process.argv.includes("--quiet");

// Gecikme modeli (ms) — Apps Script'te tipik değerler
const SHEETS_API = process.argv.includes("--sheets-api");
const COST = { batch: 220, base: 450, read: 130, write: 160, rowOp: 160, meta: 70, find: 120, props: 35, propWrite: 60, cache: 18, lock: 25 };

// ---------- Ölçüm: taklit ortamı sayaçlarla sar ----------
let ops = null; // o anki isteğin sayaçları
let inLock = false;
function count(kind, cells = 0) {
  if (!ops) return;
  ops[kind] = (ops[kind] || 0) + 1;
  // Büyük aralıkların okunması/yazılması hücre sayısıyla uzar (~10 bin hücre ≈ +100 ms)
  const ms = (COST[kind] || 0) + cells * 0.01;
  if (inLock) ops.lockMs += ms;
  else ops.freeMs += ms;
}
// gasMock modülündeki sınıflara doğrudan erişim için: getDataRange().constructor
// (state üzerinden yeni bir Sheet nesnesi oluşturmak yerine Code.gs'nin kullandığı nesneler üzerinden)
let patched = false;
function patchFrom(range) {
  if (patched) return;
  patched = true;
  const RP = Object.getPrototypeOf(range);
  const gv = RP.getValues, sv = RP.setValues, cc = RP.clearContent;
  RP.getValues = function () { count("read", this.nr * this.nc); return gv.call(this); };
  RP.setValues = function (v) { count("write", this.nr * this.nc); return sv.call(this, v); };
  RP.clearContent = function () { count("write", this.nr * this.nc); return cc.call(this); };
  const SP = Object.getPrototypeOf(range.sheet);
  // Taklidin kendi iç çağrıları (getDataRange, getRange sınır kontrolü) sayılmaz; yalnızca Code.gs'nin çağrıları
  let inner = 0;
  for (const m of ["getLastRow", "getLastColumn", "getMaxRows"]) {
    const f = SP[m];
    SP[m] = function () { if (!inner) count("meta"); return f.call(this); };
  }
  for (const m of ["getDataRange", "getRange", "appendRow", "deleteRow", "insertRowsAfter"]) {
    const f = SP[m];
    SP[m] = function (...a) { inner++; try { return f.apply(this, a); } finally { inner--; } };
  }
  const tf = SP.createTextFinder;
  SP.createTextFinder = function (t) { count("find"); return tf.call(this, t); };
  const dr = SP.deleteRow, ir = SP.insertRowsAfter;
  SP.deleteRow = function (r) { count("rowOp"); return dr.call(this, r); };
  SP.insertRowsAfter = function (a, n) { count("rowOp"); return ir.call(this, a, n); };
}

// Özellikler, önbellek ve kilit: Code.gs bunları global adla çağırır; runtime'ın env nesnelerini dolaylı sar
// createGasRuntime içindeki env'i yakalamak için Function kurucusunu bir kez gözlemle
const origFunction = globalThis.Function;
let ENV = null;
globalThis.Function = function (...args) {
  const body = args[args.length - 1];
  const names = args.slice(0, -1);
  const f = origFunction(...args);
  if (String(body).includes("PT-Flow")) {
    return (...vals) => {
      ENV = Object.fromEntries(names.map((n, i) => [n, vals[i]]));
      wrapEnv(ENV);
      return f(...vals);
    };
  }
  return f;
};
function wrapEnv(env) {
  const PS = env.PropertiesService.getScriptProperties;
  env.PropertiesService.getScriptProperties = () => {
    const p = PS();
    return {
      getProperty: (k) => { count("props"); return p.getProperty(k); },
      getProperties: () => { count("props"); return p.getProperties(); },
      setProperty: (k, v) => { count("propWrite"); return p.setProperty(k, v); },
      setProperties: (o) => { count("propWrite"); return p.setProperties(o); },
      deleteProperty: (k) => { count("propWrite"); return p.deleteProperty(k); },
    };
  };
  const CS = env.CacheService.getScriptCache;
  env.CacheService.getScriptCache = () => {
    const c = CS();
    return {
      get: (k) => { count("cache"); const v = c.get(k); if (ops) ops.cacheHit = !!v; return v; },
      put: (k, v, s) => { count("cache"); return c.put(k, v, s); },
      getAll: c.getAll ? (ks) => { count("cache"); return c.getAll(ks); } : undefined,
      putAll: c.putAll ? (o, s) => { count("cache"); return c.putAll(o, s); } : undefined,
      remove: c.remove ? (k) => { count("cache"); return c.remove(k); } : undefined,
    };
  };
  env.LockService.getScriptLock = () => ({
    waitLock() { count("lock"); inLock = true; },
    tryLock() { count("lock"); inLock = true; return true; },
    releaseLock() { inLock = false; },
  });
  if (env.Sheets) {
    const bg = env.Sheets.Spreadsheets.Values.batchGet;
    env.Sheets.Spreadsheets.Values.batchGet = (id, o) => {
      const r = bg(id, o);
      count("batch", r.valueRanges.reduce((a, vr) => a + vr.values.reduce((b, l) => b + l.length, 0), 0));
      return r;
    };
  }
  const SA = env.SpreadsheetApp.getActiveSpreadsheet;
  env.SpreadsheetApp.getActiveSpreadsheet = () => {
    const ss = SA();
    return {
      ...ss,
      getSheetByName: (n) => {
        const sh = ss.getSheetByName(n);
        if (sh) patchFrom(sh.getRange(1, 1));
        return sh;
      },
      insertSheet: (n) => {
        const sh = ss.insertSheet(n);
        patchFrom(sh.getRange(1, 1));
        return sh;
      },
    };
  };
}

// Runtime'ı sarılmış ortamla yeniden oluştur
const runtime = createGasRuntime(SRC, { load: () => null, save: () => {} }, { sheetsApi: SHEETS_API });
globalThis.Function = origFunction;
runtime.setup();
if (!QUIET) console.log("ölçüm etkin:", patched, !!ENV);

// ---------- Zaman ve istek yardımcıları ----------
const pad = (n) => String(n).padStart(2, "0");
const D0 = new Date();
const TODAY = `${D0.getFullYear()}-${pad(D0.getMonth() + 1)}-${pad(D0.getDate())}`;
const addDays = (s, n) => { const x = new Date(s + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
let NOW = "08:00";

const log = []; // { user, action, ms, ok, ...ops }
const stats = {};
function call(user, req, { measure = true } = {}) {
  ops = { freeMs: COST.base, lockMs: 0 };
  const r = runtime.call({ today: TODAY, now: NOW, ...req });
  const o = ops;
  ops = null;
  if (measure) {
    log.push({ user, action: req.action, ok: r.ok, err: r.error, ...o });
    const s = (stats[req.action] = stats[req.action] || { n: 0, batch: 0, free: 0, lock: 0, read: 0, write: 0, rowOp: 0, meta: 0, find: 0, props: 0, propWrite: 0, cache: 0, hits: 0 });
    s.n++;
    s.free += o.freeMs;
    s.lock += o.lockMs;
    ["batch", "read", "write", "rowOp", "meta", "find", "props", "propWrite", "cache"].forEach((k) => (s[k] += o[k] || 0));
    if (o.cacheHit) s.hits++;
  }
  return r;
}
const ok = (user, req) => {
  const r = call(user, req);
  if (!r.ok) throw new Error(`${user} ${req.action}: ${r.error}`);
  return r.data;
};

// ---------- Kurulum: yönetici, 2 hoca, 7 öğrenci ----------
const bugs = [];
const bug = (msg) => { bugs.push(msg); if (!QUIET) console.log("  ✗ HATA:", msg); };
const check = (cond, msg) => { if (!cond) bug(msg); };

const admin = ok("yonetici", { action: "login", data: { role: "coach", username: "admin", password: "yonetici-sifre" } }).token;
const A = (action, data, tok = admin, user = "yonetici") => ok(user, { action, token: tok, data });

A("coach.saveAvailability", { slots: ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"].map((Gun) => ({ Gun, Baslangic: "09:00", Bitis: "13:00", SlotDakika: 60 })) });
const h1 = A("admin.saveCoach", { coach: { AdSoyad: "Ali Hoca", KullaniciAdi: "alihoca", Sifre: "ali12345" } });
const h2 = A("admin.saveCoach", { coach: { AdSoyad: "Elif Hoca", KullaniciAdi: "elifhoca", Sifre: "elif12345" } });
const t1 = ok("ali", { action: "login", data: { role: "coach", username: "alihoca", password: "ali12345" } }).token;
const t2 = ok("elif", { action: "login", data: { role: "coach", username: "elifhoca", password: "elif12345" } }).token;
const H1 = (action, data) => ok("ali", { action, token: t1, data });
const H2 = (action, data) => ok("elif", { action, token: t2, data });
H1("coach.saveAvailability", { slots: ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"].map((Gun) => ({ Gun, Baslangic: "17:00", Bitis: "21:00", SlotDakika: 60 })) });
H2("coach.saveAvailability", { slots: ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"].map((Gun) => ({ Gun, Baslangic: "10:00", Bitis: "12:00", SlotDakika: 30 })) });

const people = [
  ["yonetici", A, "Zehra Ak", "AKZE11"],
  ["yonetici", A, "Kaan Er", "ERKA22"],
  ["ali", H1, "Burak Tan", "TANB33"],
  ["ali", H1, "Ceren Su", "SUCE44"],
  ["ali", H1, "Deniz Ay", "AYDE55"],
  ["elif", H2, "Ece Nur", "NURE66"],
  ["elif", H2, "Fatih Gül", "GULF77"],
];
const students = people.map(([coach, fn, AdSoyad, ErisimKodu], i) => {
  const s = fn("coach.saveStudent", { student: { AdSoyad, ErisimKodu, Hedef: ["Kilo Verme", "Kas Kazanımı", "Kondisyon"][i % 3], BaslangicKilo: 70 + i, Yas: 25 + i, Boy: 170, KalanDers: 3, ToplamDers: 3 } });
  const days = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
  fn("coach.saveProgram", { studentId: s.ID, items: days.flatMap((Gun) => [{ Gun, HareketAdi: "Squat", Set: 3, Tekrar: "10", Dinlenme: 60 }, { Gun, HareketAdi: "Plank", Set: 3, Tekrar: "30sn", Dinlenme: 30 }]) });
  return { ...s, coach, fn, code: ErisimKodu };
});

// Geçmiş veri: her öğrenciye 30 gün öğün/su/antrenman (gerçek kullanımda büyüyen sekmeler)
for (const s of students) {
  const prog = s.fn("coach.studentDetail", { id: s.ID }).program;
  for (let d = 30; d >= 1; d--) {
    const day = addDays(TODAY, -d);
    ok(s.code, { action: "student.addMeal", code: s.code, data: { Tarih: day, OgunTipi: "Kahvaltı", Aciklama: "Yulaf", Kalori: 350, Protein: 15 } });
    ok(s.code, { action: "student.addMeal", code: s.code, data: { Tarih: day, OgunTipi: "Akşam", Aciklama: "Tavuk", Kalori: 600, Protein: 45 } });
    ok(s.code, { action: "student.water", code: s.code, data: { Tarih: day, ml: 1500 } });
    if (d % 2) ok(s.code, { action: "student.logExercise", code: s.code, data: { Tarih: day, HareketID: prog[0].ID, Tamamlandi: true, Agirlik: "50kg" } });
  }
}
log.length = 0;
Object.keys(stats).forEach((k) => delete stats[k]);

// ---------- Eş zamanlı gün: 10 kullanıcı ----------
// Her kullanıcının sırayla yaptığı işlemler (gerçek kullanım), aralarında 2-8 sn "düşünme" süresi.
const rnd = (() => { let x = 42; return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648); })();
const scripts = [];
const S = (user, steps) => scripts.push({ user, steps });

for (const s of students) {
  S(s.code, [
    () => ({ action: "login", data: { role: "student", code: s.code } }),
    () => ({ action: "student.dashboard", code: s.code, data: { date: TODAY } }),
    () => ({ action: "student.water", code: s.code, data: { Tarih: TODAY, ml: 250 } }),
    () => ({ action: "student.water", code: s.code, data: { Tarih: TODAY, ml: 250 } }),
    () => ({ action: "student.addMeal", code: s.code, data: { Tarih: TODAY, OgunTipi: "Kahvaltı", Aciklama: "Omlet", Kalori: 300, Protein: 20 }, refresh: { action: "student.dashboard", data: { date: TODAY } } }),
    () => ({ action: "student.dashboard", code: s.code, data: { date: addDays(TODAY, -1) } }),
    (st) => ({ action: "student.logExercise", code: s.code, data: { Tarih: TODAY, HareketID: st.prog[0].ID, Tamamlandi: true, Agirlik: "60kg" }, refresh: { action: "student.dashboard", data: { date: TODAY } } }),
    (st) => {
      // Herkes aynı hocanın ilk boş saatini kapmaya çalışır (çakışma testi)
      const fs = st.free;
      const day = Object.keys(fs).sort()[1];
      return { action: "student.requestAppointment", code: s.code, data: { Tarih: day, Saat: fs[day][0] } };
    },
    () => ({ action: "student.checkin", code: s.code, data: { Kilo: 69.5, UykuPuani: 4, EnerjiPuani: 4 } }),
    () => ({ action: "student.water", code: s.code, data: { Tarih: TODAY, ml: -250 } }),
    () => ({ action: "student.dashboard", code: s.code, data: { date: TODAY } }),
  ]);
}
S("yonetici", [
  () => ({ action: "coach.dashboard", token: admin, data: {} }),
  () => ({ action: "admin.overview", token: admin, data: {} }),
  () => ({ action: "coach.details", token: admin, data: { ids: students.filter((x) => x.coach === "yonetici").map((x) => x.ID) } }),
  () => ({ action: "coach.studentDetail", token: admin, data: { id: students[0].ID } }),
  () => ({ action: "coach.dashboard", token: admin, data: {} }),
  () => ({ action: "admin.overview", token: admin, data: {} }),
]);
for (const [user, tok, mine] of [["ali", t1, students.filter((x) => x.coach === "ali")], ["elif", t2, students.filter((x) => x.coach === "elif")]]) {
  S(user, [
    () => ({ action: "coach.dashboard", token: tok, data: {} }),
    () => ({ action: "coach.details", token: tok, data: { ids: mine.map((x) => x.ID) } }),
    () => ({ action: "coach.studentDetail", token: tok, data: { id: mine[0].ID } }),
    () => ({ action: "coach.saveNutrition", token: tok, data: { studentId: mine[0].ID, HedefKalori: 2100, HedefProtein: 140, HedefKarbonhidrat: 200, HedefYag: 70, OgunPlani: "Kahvaltı: yumurta" }, refresh: { action: "coach.studentDetail", data: { id: mine[0].ID } } }),
    () => ({ action: "coach.dashboard", token: tok, data: {} }),
    (st) => {
      const pend = st.dash.appointments.find((a) => a.Durum === "Bekliyor");
      return pend ? { action: "coach.setAppointment", token: tok, data: { id: pend.RandevuID, status: "Onayli" }, refresh: { action: "coach.dashboard", data: {} } } : { action: "coach.dashboard", token: tok, data: {} };
    },
    () => ({ action: "coach.dashboard", token: tok, data: {} }),
  ]);
}

// İstek zaman çizelgesi: kullanıcılar aynı anda başlar
const events = [];
for (const sc of scripts) {
  let t = rnd() * 3000;
  sc.steps.forEach((step, i) => {
    events.push({ t, user: sc.user, step, i, sc });
    t += 2000 + rnd() * 6000;
  });
}
events.sort((a, b) => a.t - b.t);

// İşlemleri başlangıç sırasıyla çalıştır; kilit kuyruğunu süre modeliyle hesapla
const state = {};
let lockFreeAt = 0;
const timeline = [];
for (const ev of events) {
  const st = (state[ev.user] = state[ev.user] || {});
  if (!st.prog && students.find((x) => x.code === ev.user)) {
    const s = students.find((x) => x.code === ev.user);
    st.prog = s.fn("coach.studentDetail", { id: s.ID }).program;
  }
  NOW = `${pad(8 + Math.floor(ev.t / 3600000))}:${pad(Math.floor(ev.t / 60000) % 60)}`;
  const req = ev.step(st);
  const r = call(ev.user, req);
  const m = log[log.length - 1];
  // Zaman: kilitsiz kısım + (gerekirse) kilit için bekleme + kilitli kısım
  const start = ev.t;
  const preEnd = start + m.freeMs;
  let end = preEnd;
  if (m.lockMs > 0) {
    const lockStart = Math.max(preEnd, lockFreeAt);
    m.waitMs = lockStart - preEnd;
    end = lockStart + m.lockMs;
    lockFreeAt = end;
  }
  m.totalMs = end - start;
  timeline.push(m);
  if (r.ok) {
    if (req.action === "student.dashboard") st.free = r.data.freeSlots;
    if (req.action === "login" && r.data.dashboard) st.free = r.data.dashboard.freeSlots;
    if (req.action === "coach.dashboard") st.dash = r.data;
  } else if (!/müsait değil|zaten var|kalan ders/.test(r.error)) {
    bug(`${ev.user} ${req.action} beklenmedik hata: ${r.error}`);
  }
}

// ---------- Tutarlılık kontrolleri ----------
// 1) Aynı hocada aynı tarih/saatte iki aktif randevu olmamalı
{
  const all = runtime.state.sheets.Randevular;
  const hdr = all[0];
  const rows = all.slice(1).filter((r) => r.some((v) => v !== "")).map((r) => Object.fromEntries(hdr.map((h, i) => [h, r[i]])));
  const sOf = Object.fromEntries(students.map((s) => [s.ID, s.coach]));
  const seen = {};
  rows.filter((r) => r.Durum === "Bekliyor" || r.Durum === "Onayli").forEach((r) => {
    const k = sOf[r.OgrenciID] + "|" + r.Tarih + "|" + r.Saat;
    check(!seen[k], "çifte randevu: " + k);
    seen[k] = 1;
  });
}
// 2) Su toplamı: +250 +250 -250 = 0.25 L
for (const s of students) {
  const d = ok("kontrol", { action: "student.dashboard", code: s.code, data: { date: TODAY } });
  const w = d.meals.filter((m) => m.OgunTipi === "Su").reduce((a, m) => a + m.SuLitre, 0);
  check(Math.abs(w - 0.25) < 1e-9, `${s.code} su toplamı ${w} (beklenen 0.25)`);
  check(d.meals.every((m) => m.OgrenciID === s.ID), `${s.code} başkasının öğününü görüyor`);
  check(d.student.KalanDers >= 0, `${s.code} kalan ders negatif`);
  const c = d.recent[TODAY];
  check(c && Math.abs(c.water - 0.25) < 1e-9, `${s.code} recent su özeti tutarsız (${c && c.water})`);
}
// 3) Veri ayrımı: hoca başka hocanın öğrencisini göremez / değiştiremez
{
  const elifStu = students.find((x) => x.coach === "elif");
  check(!call("ali", { action: "coach.studentDetail", token: t1, data: { id: elifStu.ID } }, { measure: false }).ok, "Ali, Elif'in öğrencisini görebiliyor");
  check(!call("ali", { action: "coach.saveNutrition", token: t1, data: { studentId: elifStu.ID, HedefKalori: 1 } }, { measure: false }).ok, "Ali, Elif'in öğrencisini değiştirebiliyor");
  check(!call("ali", { action: "admin.overview", token: t1, data: {} }, { measure: false }).ok, "hoca yönetici ekranını açabiliyor");
  const ad = ok("kontrol", { action: "coach.dashboard", token: t1, data: {} });
  check(ad.students.every((x) => students.find((s) => s.ID === x.ID).coach === "ali"), "Ali'nin panelinde başka hocanın öğrencisi var");
}
// 4) Yetkisiz önbellek erişimi: jetonsuz istek önbellekteki yönetici verisini almamalı
{
  ok("kontrol", { action: "admin.overview", token: admin, data: {} });
  const leak = call("saldirgan", { action: "admin.overview", data: {} }, { measure: false });
  check(!leak.ok, "JETONSUZ admin.overview önbellekten veri döndürüyor (tüm öğrenci erişim kodları sızıyor)");
  const leak2 = call("saldirgan", { action: "admin.overview", token: t1, data: {} }, { measure: false });
  check(!leak2.ok, "hoca jetonu ile admin.overview önbellekten veri döndürüyor");
}
// 5) Önbellek tutarlılığı: yazmadan sonraki okuma güncel olmalı (başka öğrencinin yazması dahil)
{
  const a = students[2], b = students[3]; // aynı hoca
  const before = ok("kontrol", { action: "coach.dashboard", token: t1, data: {} });
  ok(a.code, { action: "student.addMeal", code: a.code, data: { Tarih: TODAY, OgunTipi: "Öğle", Aciklama: "Makarna", Kalori: 500, Protein: 15 } });
  const after = ok("kontrol", { action: "coach.dashboard", token: t1, data: {} });
  const m0 = before.students.find((x) => x.ID === a.ID).durum.mealCount, m1 = after.students.find((x) => x.ID === a.ID).durum.mealCount;
  check(m1 === m0 + 1, `hoca paneli öğün sonrası güncellenmedi (${m0} -> ${m1})`);
  const bd0 = ok("kontrol", { action: "student.dashboard", code: b.code, data: { date: TODAY } });
  ok("kontrol", { action: "coach.saveNutrition", token: t1, data: { studentId: b.ID, HedefKalori: 2345, HedefProtein: 150, HedefKarbonhidrat: 200, HedefYag: 70, OgunPlani: "" } });
  const bd1 = ok("kontrol", { action: "student.dashboard", code: b.code, data: { date: TODAY } });
  check(bd1.student.HedefKalori === 2345 && bd0.student.HedefKalori !== 2345, "öğrenci paneli hocanın değişikliğinden sonra eski kaldı");
  // Randevu: başka öğrencinin aldığı saat boş listeden düşmeli
  const c2 = students[4];
  const fs = ok("kontrol", { action: "student.dashboard", code: c2.code, data: { date: TODAY } }).freeSlots;
  const day = Object.keys(fs).sort().pop();
  const slot = fs[day][fs[day].length - 1];
  ok(b.code, { action: "student.requestAppointment", code: b.code, data: { Tarih: day, Saat: slot } });
  const fs2 = ok("kontrol", { action: "student.dashboard", code: c2.code, data: { date: TODAY } }).freeSlots;
  check(!(fs2[day] || []).includes(slot), "başkasının aldığı randevu saati hâlâ boş görünüyor (önbellek)");
}
// 6) Pasifleştirilen hocanın oturumu kapanmalı
{
  A("admin.saveCoach", { coach: { ...h2, Aktif: false } });
  check(!call("elif", { action: "coach.dashboard", token: t2, data: {} }, { measure: false }).ok, "pasif hoca hâlâ panel açabiliyor");
  A("admin.saveCoach", { coach: { ...h2, Aktif: true } });
}

// ---------- Rapor ----------
const fmt = (n) => String(Math.round(n)).padStart(6);
const rows = Object.entries(stats).sort((a, b) => (b[1].free + b[1].lock) / b[1].n - (a[1].free + a[1].lock) / a[1].n);
const total = timeline.reduce((a, m) => a + m.totalMs, 0);
const p = (arr, q) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const waits = timeline.map((m) => m.waitMs || 0);
const totals = timeline.map((m) => m.totalMs);
const report = {
  requests: timeline.length,
  avgMs: Math.round(total / timeline.length),
  p50: Math.round(p(totals, 0.5)),
  p95: Math.round(p(totals, 0.95)),
  maxLockWait: Math.round(Math.max(...waits)),
  avgLockWait: Math.round(waits.reduce((a, b) => a + b, 0) / waits.length),
  bugs,
};
if (!QUIET) {
  console.log("\nİşlem                         adet  ort.ms  kilitms toplu okuma yazma satır  meta  arama özellik önbellek isabet");
  for (const [k, s] of rows) {
    console.log(`${k.padEnd(28)} ${String(s.n).padStart(5)} ${fmt((s.free + s.lock) / s.n)} ${fmt(s.lock / s.n)} ${(s.batch / s.n).toFixed(1).padStart(5)} ${(s.read / s.n).toFixed(1).padStart(5)} ${(s.write / s.n).toFixed(1).padStart(5)} ${(s.rowOp / s.n).toFixed(1).padStart(5)} ${(s.meta / s.n).toFixed(1).padStart(5)} ${(s.find / s.n).toFixed(1).padStart(6)} ${((s.props + s.propWrite) / s.n).toFixed(1).padStart(7)} ${(s.cache / s.n).toFixed(1).padStart(8)} ${String(s.hits).padStart(6)}`);
  }
  console.log(`\n${report.requests} istek · ortalama ${report.avgMs} ms · p50 ${report.p50} · p95 ${report.p95} · kilit bekleme ort ${report.avgLockWait} / en çok ${report.maxLockWait} ms`);
  console.log(bugs.length ? `\n${bugs.length} HATA bulundu` : "\nTüm tutarlılık kontrolleri geçti ✔");
}
if (process.argv.includes("--json")) console.log(JSON.stringify(report));
process.exitCode = bugs.length ? 1 : 0;
