// Fitiko günlük canlıya benzer test — ayrı test kopyası, canlı veriye dokunmaz.
//   node gunluk-test/canli-test.mjs            → kısa özet (Türkçe) + gunluk-test/sonuc/ altına JSON ve Markdown
//   node gunluk-test/canli-test.mjs --json     → yalnızca JSON
//
// Ne yapar: apps-script/Code.gs dosyasının KENDİSİNİ bellekteki sahte bir E-Tablo üzerinde çalıştırır (lib/gasMock.mjs).
// 1 yönetici + 5 antrenör + 10 öğrenci gerçek uygulamanın gönderdiği istekleri atar; her isteğin Google servis
// çağrıları sayılır ve gerçek Apps Script'teki süresi tahmin edilir (gunluk-test/olcum.mjs). Hata, veri sızıntısı,
// yavaşlık ve kota riskleri "bulgu" olarak listelenir. İnternete çıkmaz, ücretli hiçbir şey kullanmaz.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createGasRuntime } from "../lib/gasMock.mjs";
import { createMeter, instrumentPrefix, summarize, table } from "./olcum.mjs";

const t0 = performance.now();
const JSON_ONLY = process.argv.includes("--json");
const LIMITS = { slowMs: 3000, lockWaitMs: 20000, simultaneous: 30, propsPerDay: 50000 };

// ---- Test kopyası: Code.gs + sayaç + test yönetici şifresi (gerçek şifre kullanılmaz) ----
const meter = createMeter();
globalThis.__fitikoMeter = meter;
const names = ["SpreadsheetApp", "PropertiesService", "CacheService", "LockService"];
const code = readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8");
const src = instrumentPrefix(names, "globalThis.__fitikoMeter") + code + "\n;CONFIG.YONETICI_SIFRE = 'gunluk-test-yonetici';";
const rt = createGasRuntime(src, { load: () => null, save: () => {} });

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = ymd(new Date());
const addDays = (s, n) => { const x = new Date(s + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const DAYN = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const todayName = DAYN[new Date(today + "T12:00:00Z").getUTCDay()];

const records = [];
const findings = [];
const finding = (id, severity, title, detail) => { if (!findings.some((f) => f.id === id)) findings.push({ id, severity, title, detail }); };

/** Bir isteği gönderir, süresini ölçer. expectFail: bu isteğin reddedilmesi beklenir (yetki testi). */
function call(who, req, { expectFail = false, phase = "akış" } = {}) {
  meter.begin();
  const c0 = performance.now();
  let res;
  try { res = rt.call({ today, now: "08:30", ...req }); } catch (e) { res = { ok: false, error: "ÇÖKME: " + e.message }; }
  const cpu = performance.now() - c0;
  const m = meter.end();
  const rec = { who, action: req.action, phase, ok: !!res.ok, expectFail, ms: m.ms + cpu, lockHeld: m.lockHeld, cells: m.cells, ops: m.ops, error: res.error };
  records.push(rec);
  if (expectFail && res.ok) finding(`yetki-${req.action}-${who}`, "hata", `Yetkisiz istek kabul edildi: ${req.action}`, `${who} başkasına ait veriye erişebildi (${phase}).`);
  if (!expectFail && !res.ok) finding(`istek-hatasi-${req.action}-${String(res.error).slice(0, 40)}`, "hata", `${req.action} başarısız oldu`, `${who}: ${res.error}`);
  return res;
}

// ---- 1. Kurulum ve yönetici ----
meter.begin(); rt.setup(); meter.end();
const adminLogin = call("yönetici", { action: "login", data: { role: "coach", username: "admin", password: "gunluk-test-yonetici" } });
const adminToken = adminLogin.data && adminLogin.data.token;
const admin = (action, data, o) => call("yönetici", { action, token: adminToken, data }, o);

// Kullanıcı sayısı ortam değişkeniyle ayarlanır (gece işi 5 antrenör × 3 öğrenci = 20 kişi çalıştırır)
const COACHES = Math.max(2, +process.env.FITIKO_ANTRENOR || 5), PER_COACH = Math.max(1, +process.env.FITIKO_OGRENCI_BASINA || 2);
const coaches = [];
for (let i = 1; i <= COACHES; i++) {
  const r = admin("admin.saveCoach", { coach: { AdSoyad: `Test Hoca ${i}`, KullaniciAdi: `testhoca${i}`, Sifre: `test-sifre-${i}`, Telefon: "" } });
  coaches.push({ i, id: r.data && r.data.ID, user: `testhoca${i}`, pass: `test-sifre-${i}`, students: [] });
}

// ---- 2. Antrenörler: giriş, müsaitlik, öğrenci, program, beslenme ----
const slots = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma"].map((Gun) => ({ Gun, Baslangic: "09:00", Bitis: "12:00", SlotDakika: 60 }))
  .concat(["Pazartesi", "Çarşamba", "Cuma"].map((Gun) => ({ Gun, Baslangic: "17:00", Bitis: "20:00", SlotDakika: 60 })))
  .concat([{ Gun: "Cumartesi", Baslangic: "10:00", Bitis: "13:00", SlotDakika: 60 }, { Gun: "Pazar", Baslangic: "10:00", Bitis: "12:00", SlotDakika: 60 }]);
const program = (n) => [
  { Gun: todayName, HareketAdi: "Squat", Set: 4, Tekrar: "8-10", Dinlenme: 120, Not: "" },
  { Gun: todayName, HareketAdi: "Bench press", Set: 4, Tekrar: "8", Dinlenme: 90, Not: "" },
  { Gun: todayName, HareketAdi: "Plank (sn)", Set: 3, Tekrar: "45 sn", Dinlenme: 45, Not: "" },
  { Gun: "Çarşamba", HareketAdi: "Romanian deadlift", Set: 3, Tekrar: "10", Dinlenme: 90, Not: "" },
  { Gun: "Cuma", HareketAdi: "Leg press", Set: 4, Tekrar: String(10 + n), Dinlenme: 90, Not: "" },
];
const GOALS = ["Kilo Verme", "Kas Kazanımı", "Kondisyon"];
let sn = 0;
for (const c of coaches) {
  const lr = call(c.user, { action: "login", data: { role: "coach", username: c.user, password: c.pass } });
  c.token = lr.data && lr.data.token;
  const as = (action, data, o) => call(c.user, { action, token: c.token, data }, o);
  c.as = as;
  as("coach.saveAvailability", { slots });
  for (let k = 0; k < PER_COACH; k++) {
    sn++;
    const st = as("coach.saveStudent", { student: { AdSoyad: `Test Öğrenci ${sn}`, ErisimKodu: `TST${pad(sn)}X`, Hedef: GOALS[sn % 3], Yas: 20 + sn, Boy: 170, BaslangicKilo: 60 + sn, KalanDers: 8, ToplamDers: 8 } });
    const s = { n: sn, coach: c, id: st.data && st.data.ID, code: `TST${pad(sn)}X` };
    as("coach.saveProgram", { studentId: s.id, items: program(sn) });
    as("coach.saveNutrition", { studentId: s.id, HedefKalori: 1800 + sn * 10, HedefProtein: 120, HedefKarbonhidrat: 180, HedefYag: 60, OgunPlani: "Kahvaltı: yumurta\nÖğle: tavuk" });
    c.students.push(s);
  }
  as("coach.dashboard", {});
}
const students = coaches.flatMap((c) => c.students);

// ---- 3. Öğrenciler: bir günlük kullanım ----
const appts = [];
for (const s of students) {
  const stu = (action, data, o) => call(s.code, { action, code: s.code, data }, o);
  const login = call(s.code, { action: "login", data: { role: "student", code: s.code.toLowerCase() } });
  const dash = stu("student.dashboard", {});
  stu("student.dashboard", {}); // ikinci açılış: önbellekten gelmeli
  stu("student.addMeal", { Tarih: today, OgunTipi: "Kahvaltı", Aciklama: "2 yumurta, peynir", Kalori: 350, Protein: 22 });
  const m2 = stu("student.addMeal", { Tarih: today, OgunTipi: "Öğle", Aciklama: "Tavuk, bulgur", Kalori: 600, Protein: 40 });
  stu("student.water", { Tarih: today, ml: 250 });
  stu("student.water", { Tarih: today, ml: 250 });
  const prog = (dash.data && dash.data.program) || (login.data && login.data.dashboard && login.data.dashboard.program) || [];
  const todayItems = prog.filter((p) => p.Gun === todayName).slice(0, 2);
  if (todayItems.length < 2) finding("program-bugun-eksik", "hata", "Bugünün antrenman hareketleri öğrenciye gelmedi", `${s.code}: ${todayItems.length} hareket görüldü, 2 bekleniyordu.`);
  todayItems.forEach((p) => stu("student.logExercise", { Tarih: today, HareketID: p.ID, Tamamlandi: true, Agirlik: "40kg x 10" }));
  stu("student.checkin", { Kilo: 60 + s.n - 0.4, UykuPuani: 4, EnerjiPuani: 4 });
  const free = (dash.data && dash.data.freeSlots) || {};
  const day = Object.keys(free).sort().find((d) => (free[d] || []).length);
  if (day) {
    const a = stu("student.requestAppointment", { Tarih: day, Saat: free[day][0] });
    if (a.ok) appts.push({ s, id: a.data.appointment.RandevuID, Tarih: day, Saat: free[day][0] });
  } else finding("bos-saat-yok", "hata", "Öğrenci randevu için boş saat göremedi", `${s.code}: 14 günde hiç boş saat yok (müsaitlik kayıtlı).`);
  s.mealId = m2.data && m2.data.KayitID;
}

// ---- 4. Antrenörler randevuları onaylar, paneli ve detayları açar ----
for (const c of coaches) {
  const d = c.as("coach.dashboard", {});
  const mine = appts.filter((a) => a.s.coach === c);
  mine.forEach((a) => c.as("coach.setAppointment", { id: a.id, status: "Onayli" }));
  c.as("coach.details", { ids: c.students.map((s) => s.id) });
  const ids = ((d.data && d.data.students) || []).map((x) => x.ID).sort();
  const want = c.students.map((s) => s.id).sort();
  if (JSON.stringify(ids) !== JSON.stringify(want)) finding(`panel-ogrenci-${c.i}`, "hata", "Antrenör panelinde yanlış öğrenci listesi", `Test Hoca ${c.i}: ${ids.length} öğrenci görüyor, ${want.length} bekleniyordu.`);
  const dur = (d.data && d.data.students || []).map((x) => x.durum && x.durum.mealCount);
  if (dur.some((n) => n !== 2)) finding("panel-ogun-sayisi", "hata", "Antrenör panelindeki öğün sayısı yanlış", `Test Hoca ${c.i}: ${JSON.stringify(dur)} (her öğrenci 2 öğün ekledi).`);
}

// ---- 5. Yetki ve veri ayrımı (başkasının verisi görülmemeli) ----
const [c1, c2] = coaches;
call(c1.user, { action: "coach.studentDetail", token: c1.token, data: { id: c2.students[0].id } }, { expectFail: true, phase: "yetki" });
call(c1.user, { action: "coach.saveNutrition", token: c1.token, data: { studentId: c2.students[0].id, HedefKalori: 1 } }, { expectFail: true, phase: "yetki" });
call(students[0].code, { action: "student.deleteMeal", code: students[0].code, data: { id: students[1].mealId } }, { expectFail: true, phase: "yetki" });
call(c1.user, { action: "admin.overview", token: c1.token, data: {} }, { expectFail: true, phase: "yetki" });
call("yabancı", { action: "student.dashboard", code: "YANLIS", data: {} }, { expectFail: true, phase: "yetki" });
{
  const det = call(c1.user, { action: "coach.details", token: c1.token, data: { ids: students.map((s) => s.id) } });
  const leaked = Object.keys(det.data || {}).filter((id) => !c1.students.some((s) => s.id === id));
  if (leaked.length) finding("details-sizinti", "hata", "Antrenör başka antrenörün öğrencisinin detayını alabiliyor", `${leaked.length} öğrenci sızdı (coach.details).`);
  const sd = call(students[0].code, { action: "student.dashboard", code: students[0].code, data: {} });
  const otherMeals = ((sd.data && sd.data.meals) || []).filter((m) => m.OgrenciID && m.OgrenciID !== students[0].id);
  if (otherMeals.length) finding("ogrenci-sizinti", "hata", "Öğrenci panelinde başka öğrencinin öğünleri görünüyor", `${otherMeals.length} kayıt.`);
}
{
  const ov = admin("admin.overview", {});
  const counts = ((ov.data && ov.data.coaches) || []).map((c) => (c.students || []).length);
  if (counts.length !== COACHES || counts.some((n) => n !== PER_COACH)) finding("yonetici-ozet", "hata", "Yönetici özetinde hoca/öğrenci sayısı yanlış", `Görülen: ${JSON.stringify(counts)}`);
}

// ---- 6. Eşzamanlılık: herkes aynı anda yazarsa (Apps Script yazmaları tek kilitte sıraya girer) ----
const lastWrite = {};
for (const r of records) if (r.lockHeld > 0 && r.phase === "akış") lastWrite[r.who] = Math.max(lastWrite[r.who] || 0, r.lockHeld);
const queue = Object.values(lastWrite).sort((a, b) => b - a);
const burstWait = Math.round(queue.reduce((a, b) => a + b, 0) - (queue[queue.length - 1] || 0));
if (burstWait > LIMITS.lockWaitMs * 0.5) finding("kilit-kuyrugu", "risk", "Aynı anda yazan kullanıcılar kilitte uzun bekliyor",
  `${queue.length} kişi aynı anda kayıt yaparsa sondaki ~${burstWait} ms bekler (sınır ${LIMITS.lockWaitMs} ms, aşılırsa "Sunucu hatası").`);

// ---- 7. 30 gün sonra: tablo büyüyünce panel ne kadar yavaşlar (yalnızca bellekte) ----
{
  const S = rt.state.sheets;
  const hdr = (n) => S[n][0];
  const put = (n, o) => S[n].push(hdr(n).map((h) => (o[h] === undefined ? "" : o[h])));
  for (let d = 1; d <= 30; d++) {
    const t = addDays(today, -d);
    for (const s of students) {
      put("OgunKayitlari", { Tarih: t, OgrenciID: s.id, OgunTipi: "Kahvaltı", Aciklama: "yumurta", Kalori: 300, Protein: 20, SuLitre: 0, KayitID: `h${d}${s.n}a`, Zaman: t + "T08:00:00Z" });
      put("OgunKayitlari", { Tarih: t, OgrenciID: s.id, OgunTipi: "Öğle", Aciklama: "tavuk", Kalori: 600, Protein: 40, SuLitre: 0, KayitID: `h${d}${s.n}b`, Zaman: t + "T12:00:00Z" });
      put("OgunKayitlari", { Tarih: t, OgrenciID: s.id, OgunTipi: "Su", Aciklama: "1500 ml su", Kalori: 0, Protein: 0, SuLitre: 1.5, KayitID: `h${d}${s.n}w`, Zaman: t + "T20:00:00Z" });
      put("AntrenmanKayitlari", { Tarih: t, OgrenciID: s.id, HareketID: "x", HareketAdi: "Squat", Tamamlandi: 1, Agirlik: "", Zaman: t + "T18:00:00Z" });
    }
  }
  for (const n of Object.keys(rt.state.max)) rt.state.max[n] = Math.max(rt.state.max[n], S[n].length + 10);
  rt.state.props.DATA_VER = "buyume" + Date.now();
  call(c1.user, { action: "coach.dashboard", token: c1.token, data: {} }, { phase: "30gün" });
  call(students[0].code, { action: "student.addMeal", code: students[0].code, data: { Tarih: today, OgunTipi: "Akşam", Aciklama: "Köfte", Kalori: 450, Protein: 30 } }, { phase: "30gün" });
  call(students[0].code, { action: "student.dashboard", code: students[0].code, data: {} }, { phase: "30gün" });
}

// ---- Özet ve bulgular ----
const flow = records.filter((r) => r.phase !== "30gün");
const stats = summarize(flow);
const grown = summarize(records.filter((r) => r.phase === "30gün"));
for (const s of [...stats, ...grown]) if (s.p95 > LIMITS.slowMs) finding(`yavas-${s.action}`, "yavas", `${s.action} yavaş (~${(s.p95 / 1000).toFixed(1)} sn)`, `Tahmini p95 ${s.p95} ms, ${s.cells} hücre okuyor.`);
const g = Object.fromEntries(grown.map((x) => [x.action, x]));
const base = Object.fromEntries(stats.map((x) => [x.action, x]));
if (g["coach.dashboard"] && base["coach.dashboard"] && g["coach.dashboard"].p95 > base["coach.dashboard"].p95 * 1.5)
  finding("buyume-panel", "risk", "Veri büyüdükçe antrenör paneli yavaşlıyor", `Bugün ~${base["coach.dashboard"].p95} ms, 30 günlük veriyle ~${g["coach.dashboard"].p95} ms (her açılışta tüm sekmeler baştan okunuyor).`);

// Hiçbir şey yazmadığı halde yazma kilidini tutan istekler: diğer kullanıcıların kayıtlarını boşuna bekletir
{
  const WRITES = /^(Sheets\.(setValues|setValue|appendRow|deleteRow|insertRowsAfter|clearContent)|Properties\.(setProperty|setProperties|deleteProperty))$/;
  const idle = {};
  for (const r of flow) if (r.ok && r.lockHeld > 300 && !Object.keys(r.ops).some((k) => WRITES.test(k))) {
    const k = r.action + (r.who && /^TST/.test(r.who) ? " (öğrenci)" : "");
    idle[k] = Math.max(idle[k] || 0, Math.round(r.lockHeld));
  }
  for (const [k, ms] of Object.entries(idle)) finding(`gereksiz-kilit-${k}`, "yavas", `${k} hiçbir şey yazmadığı halde kilidi tutuyor`,
    `Kilit ~${ms} ms tutuluyor; bu sırada diğer kullanıcıların kayıtları bekliyor. Okuma işlemi kilit dışında çalışabilir.`);
}

// Günlük kota tahmini: her öğrenci günde ~12, her antrenör günde ~30 istek atarsa
const propOps = (r) => Object.entries(r.ops).filter(([k]) => k.startsWith("Properties.")).reduce((a, [, n]) => a + n, 0);
const propsPerReq = flow.reduce((a, r) => a + propOps(r), 0) / flow.length;
const reqPerDay = students.length * 12 + COACHES * 30;
const projected = Math.round(propsPerReq * reqPerDay);
const perUserCap = Math.floor(LIMITS.propsPerDay / (propsPerReq * 20)); // 20 istek/kullanıcı/gün varsayımıyla
if (projected > LIMITS.propsPerDay * 0.5) finding("kota-properties", "risk", "Günlük Properties kotasına yaklaşılıyor", `Tahmini ${projected}/gün (sınır ${LIMITS.propsPerDay}).`);

const errors = flow.filter((r) => !r.ok && !r.expectFail).length;
const wall = Math.round(performance.now() - t0);
const result = {
  app: "fitiko", date: new Date().toISOString(), users: { coaches: COACHES, students: students.length },
  requests: records.length, errors, wallMs: wall, burstWaitMs: burstWait, burstUsers: queue.length, propsPerReq: +propsPerReq.toFixed(2), propsProjectedPerDay: projected, usersBeforePropsQuota: perUserCap,
  stats, grown, findings,
};

const sev = { hata: "🔴 Hata", yavas: "🟠 Yavaş", risk: "🟡 Risk" };
const md = [
  `# Fitiko günlük test — ${today}`,
  "",
  `${COACHES} antrenör + ${students.length} öğrenci, ${records.length} istek, ${errors} beklenmeyen hata. Script ${(wall / 1000).toFixed(1)} sn sürdü (yerel, ücretsiz).`,
  `Süreler gerçek Apps Script için **tahmindir** (sıcak sunucu; soğuk açılışta +1-3 sn eklenebilir).`,
  "",
  findings.length ? "## Bulgular\n" + findings.map((f) => `- ${sev[f.severity]} — **${f.title}**: ${f.detail}`).join("\n") : "## Bulgular\nYeni bulgu yok.",
  "",
  "## İşlem süreleri (bugünkü veri)",
  table(stats),
  "",
  "## 30 günlük veriyle",
  table(grown),
  "",
  `Aynı anda ${queue.length} yazma: sondaki ~${burstWait} ms bekler. İstek başına ${result.propsPerReq} Properties çağrısı → günde ~${projected} (sınır ${LIMITS.propsPerDay}); bu hızla ~${perUserCap} aktif kullanıcıya kadar yeter.`,
].join("\n");

const out = new URL("./sonuc/", import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL("son.json", out), JSON.stringify(result, null, 2));
writeFileSync(new URL("son.md", out), md + "\n");
if (JSON_ONLY) console.log(JSON.stringify(result));
else console.log(`Fitiko: ${records.length} istek, ${errors} hata, ${findings.length} bulgu, ${(wall / 1000).toFixed(1)} sn. Rapor: gunluk-test/sonuc/son.md`);
process.exitCode = findings.some((f) => f.severity === "hata") ? 1 : 0;
