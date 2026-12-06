/** Yerel saat dilimine göre YYYY-AA-GG */
export const toDay = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const today = () => toDay(new Date());
export const nowHm = () => new Date().toTimeString().slice(0, 5);
export const addDays = (day: string, n: number) => toDay(new Date(new Date(day + "T12:00").getTime() + n * 864e5));

/** Sheets'teki "Gun" değerleri (Date.getDay sırasıyla) */
export const DAY_NAMES = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
/** Pazartesi'den başlayan hafta */
export const WEEK = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
export const SHORT: Record<string, string> = { Pazartesi: "Pzt", Salı: "Sal", Çarşamba: "Çar", Perşembe: "Per", Cuma: "Cum", Cumartesi: "Cmt", Pazar: "Paz" };
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

export const dayName = (day: string) => DAY_NAMES[new Date(day + "T12:00").getDay()];

export function prettyDay(day: string, withWeekday = true) {
  const t = today();
  if (day === t) return "Bugün";
  if (day === addDays(t, -1)) return "Dün";
  if (day === addDays(t, 1)) return "Yarın";
  const d = new Date(day + "T12:00");
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${withWeekday ? " " + dayName(day) : ""}`;
}
export const shortDate = (day: string) => {
  const d = new Date(day + "T12:00");
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
};
export const longToday = () => {
  const d = new Date();
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${dayName(today())}`;
};

/** ISO zaman damgası veya tarih -> "3 sa önce" */
export function ago(stamp: string) {
  if (!stamp) return "henüz yok";
  const t = stamp.length === 10 ? new Date(stamp + "T12:00").getTime() : new Date(stamp).getTime();
  const m = Math.round((Date.now() - t) / 6e4);
  if (!isFinite(m)) return "—";
  if (m < 2) return "az önce";
  if (m < 60) return `${m} dk önce`;
  if (m < 60 * 24) return `${Math.round(m / 60)} sa önce`;
  const d = Math.round(m / 1440);
  return d === 1 ? "dün" : `${d} gün önce`;
}
