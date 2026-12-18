// Demo modu için örnek veri. Tüm kayıtlar gerçek API işlemleri (Code.gs) üzerinden eklenir.

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shift = (base, n) => {
  const d = new Date(base + "T12:00");
  d.setDate(d.getDate() + n);
  return ymd(d);
};

/** @param {(req: any) => any} call  ham istek -> yanıt */
export function seedDemo(call) {
  const today = ymd(new Date());
  const ok = (req) => {
    const r = call({ today, now: "06:00", ...req });
    if (!r.ok) throw new Error(req.action + ": " + r.error);
    return r.data;
  };
  const { token } = ok({ action: "login", data: { role: "coach", username: "admin", password: "admin123" } });
  const c = (action, data) => ok({ action, token, data });

  c("coach.saveAvailability", {
    slots: ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma"].map((Gun) => ({ Gun, Baslangic: "09:00", Bitis: "12:00", SlotDakika: 60 }))
      .concat(["Pazartesi", "Çarşamba", "Cuma"].map((Gun) => ({ Gun, Baslangic: "17:00", Bitis: "20:00", SlotDakika: 60 })))
      .concat([{ Gun: "Cumartesi", Baslangic: "10:00", Bitis: "13:00", SlotDakika: 60 }]),
  });

  const ayse = c("coach.saveStudent", { student: { AdSoyad: "Ayşe Kaya", ErisimKodu: "KAYA42", Hedef: "Kilo Verme", Yas: 29, Boy: 166, BaslangicKilo: 72, KalanDers: 12, ToplamDers: 12 } });
  const mert = c("coach.saveStudent", { student: { AdSoyad: "Mert Aydın", ErisimKodu: "AYDN18", Hedef: "Kas Kazanımı", Yas: 24, Boy: 181, BaslangicKilo: 74, KalanDers: 8, ToplamDers: 8 } });

  const days = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
  const full = (s) => [
    { Gun: "Pazartesi", HareketAdi: "Squat", Set: 4, Tekrar: "8-10", Dinlenme: 120, Not: "Dizler ayak uçlarıyla aynı yönde" },
    { Gun: "Pazartesi", HareketAdi: "Bench press", Set: 4, Tekrar: "8", Dinlenme: 90, Not: "" },
    { Gun: "Pazartesi", HareketAdi: "Barbell row", Set: 3, Tekrar: "10", Dinlenme: 90, Not: "Sırt düz" },
    { Gun: "Çarşamba", HareketAdi: "Romanian deadlift", Set: 3, Tekrar: "10", Dinlenme: 90, Not: "" },
    { Gun: "Çarşamba", HareketAdi: "Overhead press", Set: 3, Tekrar: "8", Dinlenme: 90, Not: "" },
    { Gun: "Çarşamba", HareketAdi: "Lat pulldown", Set: 3, Tekrar: "12", Dinlenme: 60, Not: "" },
    { Gun: "Cuma", HareketAdi: "Leg press", Set: 4, Tekrar: "12", Dinlenme: 90, Not: "" },
    { Gun: "Cuma", HareketAdi: "Dumbbell shoulder press", Set: 3, Tekrar: "10", Dinlenme: 60, Not: "" },
    { Gun: "Cuma", HareketAdi: "Plank (sn)", Set: 3, Tekrar: "45 sn", Dinlenme: 45, Not: "Kalça düşmesin" },
  ].concat(s === "mert" ? [] : [{ Gun: "Salı", HareketAdi: "Tempolu yürüyüş", Set: 1, Tekrar: "30 dk", Dinlenme: 0, Not: "Nabız 120-140" }]);
  // Bugünün gününde de hareket olsun ki demo dolu görünsün
  const todayName = days[(new Date(today + "T12:00").getDay() + 6) % 7];
  const extra = [
    { Gun: todayName, HareketAdi: "Hip thrust", Set: 4, Tekrar: "10", Dinlenme: 90, Not: "Tepede 1 sn bekle" },
    { Gun: todayName, HareketAdi: "Dumbbell row", Set: 3, Tekrar: "12", Dinlenme: 60, Not: "" },
    { Gun: todayName, HareketAdi: "Crunch", Set: 3, Tekrar: "15", Dinlenme: 45, Not: "" },
  ];
  const progA = c("coach.saveProgram", { studentId: ayse.ID, items: full("ayse").concat(extra) });
  c("coach.saveProgram", { studentId: mert.ID, items: full("mert").concat(extra) });
  // Üçüncü öğrenci: düzenli ama paketi bitmek üzere (antrenör panelinde "Dikkat gerektirenler" örneği)
  const zey = c("coach.saveStudent", { student: { AdSoyad: "Zeynep Demir", ErisimKodu: "DEMR35", Hedef: "Kondisyon", Yas: 33, Boy: 168, BaslangicKilo: 63, KalanDers: 2, ToplamDers: 10 } });
  const progZ = c("coach.saveProgram", { studentId: zey.ID, items: full("ayse").concat(extra) });

  c("coach.saveNutrition", {
    studentId: ayse.ID, HedefKalori: 1700, HedefProtein: 130, HedefKarbonhidrat: 160, HedefYag: 55,
    OgunPlani: "Kahvaltı: 2 yumurta + 30 g lor + yeşillik + 1 dilim tam buğday\nÖğle: 150 g tavuk + bulgur pilavı (1 kase) + salata\nAra: 1 kase süzme yoğurt + 1 avuç çiğ badem\nAkşam: 200 g ızgara balık veya köfte + bol sebze",
  });

  // Ayşe için geçmiş haftalık check-in'ler (doğrudan geçmiş tarihlerle)
  const s = (code, action, data, day) => ok({ action, code, data, today: day || today });
  [[-35, 72, 92], [-28, 71.4, 91], [-21, 70.9, 90], [-14, 70.1, 88.5], [-7, 69.6, 87.5]].forEach(([d, kg, bel], i) =>
    s("KAYA42", "student.checkin", { Kilo: kg, BelOlcusu: bel, GogusOlcusu: 94 - i * 0.5, KolOlcusu: 29, KalcaOlcusu: 104 - i, UykuPuani: 3 + (i % 3 === 0 ? 1 : 0), EnerjiPuani: 3 + (i > 2 ? 1 : 0), Not: i === 4 ? "Bu hafta çok iyi hissettim" : "" }, shift(today, d))
  );
  [[-21, 74], [-14, 74.6], [-7, 75.1]].forEach(([d, kg]) => s("AYDN18", "student.checkin", { Kilo: kg, BelOlcusu: 80, KolOlcusu: 35 + (d + 21) / 14, UykuPuani: 4, EnerjiPuani: 4 }, shift(today, d)));

  // Son 7 günün antrenman ve öğün kayıtları (haftalık şerit, seri ve 7 günlük uyum dolu görünsün)
  const dayOf = (d) => days[(new Date(d + "T12:00").getDay() + 6) % 7];
  const history = (code, prog, rate) => {
    for (let i = 7; i >= 1; i--) {
      const d = shift(today, -i), g = dayOf(d);
      prog.filter((p) => p.Gun === g).forEach((p, j) => {
        if (((i * 7 + j * 3) % 10) / 10 < rate) s(code, "student.logExercise", { Tarih: d, HareketID: p.ID, Tamamlandi: true, Agirlik: p.Tekrar.includes("sn") || p.Tekrar.includes("dk") ? "" : `${30 + j * 5}kg x ${p.Tekrar}` }, d);
      });
      if (((i * 3) % 10) / 10 < rate) {
        s(code, "student.addMeal", { Tarih: d, OgunTipi: "Kahvaltı", Aciklama: "Yulaf, süt, muz, ceviz", Kalori: 420, Protein: 22 }, d);
        s(code, "student.addMeal", { Tarih: d, OgunTipi: "Öğle", Aciklama: "Tavuk, bulgur, salata", Kalori: 560, Protein: 44 }, d);
        s(code, "student.addMeal", { Tarih: d, OgunTipi: "Akşam", Aciklama: "Izgara köfte, sebze", Kalori: 610, Protein: 40 }, d);
        s(code, "student.water", { Tarih: d, ml: 1750 }, d);
      }
    }
  };
  history("KAYA42", progA, 0.75);
  history("DEMR35", progZ, 0.95);
  [[-14, 63, 74], [-7, 62.4, 73], [0, 61.9, 72]].forEach(([d, kg, bel]) => s("DEMR35", "student.checkin", { Kilo: kg, BelOlcusu: bel, UykuPuani: 4, EnerjiPuani: 5 }, shift(today, d)));
  s("DEMR35", "student.addMeal", { Tarih: today, OgunTipi: "Kahvaltı", Aciklama: "Omlet, peynir, zeytin", Kalori: 410, Protein: 26 });
  s("DEMR35", "student.water", { Tarih: today, ml: 1000 });

  // Bugünkü kayıtlar
  s("KAYA42", "student.addMeal", { Tarih: today, OgunTipi: "Kahvaltı", Aciklama: "2 yumurta, lor, domates, 1 dilim ekmek", Kalori: 380, Protein: 28 });
  s("KAYA42", "student.addMeal", { Tarih: today, OgunTipi: "Öğle", Aciklama: "Tavuk göğsü, bulgur, salata", Kalori: 520, Protein: 45 });
  s("KAYA42", "student.water", { Tarih: today, ml: 500 });
  s("KAYA42", "student.water", { Tarih: today, ml: 250 });
  const first = progA.find((p) => p.Gun === todayName);
  if (first) s("KAYA42", "student.logExercise", { Tarih: today, HareketID: first.ID, Tamamlandi: true, Agirlik: "40kg x 10" });

  // Randevular
  const slots = s("KAYA42", "student.dashboard", {}).freeSlots;
  const dates = Object.keys(slots).filter((d) => d > today).sort();
  if (dates[0]) s("KAYA42", "student.requestAppointment", { Tarih: dates[0], Saat: slots[dates[0]][0], Not: "Bacak günü" });
  if (dates[1]) {
    const a = s("AYDN18", "student.requestAppointment", { Tarih: dates[1], Saat: slots[dates[1]][1] || slots[dates[1]][0] });
    c("coach.setAppointment", { id: a.appointment.RandevuID, status: "Onayli" });
  }
  const past = c("coach.createAppointment", { studentId: ayse.ID, Tarih: shift(today, -3), Saat: "10:00" });
  c("coach.setAppointment", { id: past.RandevuID, status: "Tamamlandi" });
  return { username: "admin", password: "admin123", codes: ["KAYA42", "AYDN18", "DEMR35"] };
}
