export type Goal = "Kilo Verme" | "Kas Kazanımı" | "Kondisyon";
export const GOALS: Goal[] = ["Kilo Verme", "Kas Kazanımı", "Kondisyon"];
export const MEALS = ["Kahvaltı", "Öğle", "Akşam", "Ara Öğün"] as const;
export type Status = "Bekliyor" | "Onayli" | "Tamamlandi" | "Iptal";

export type Student = {
  ID: string;
  AdSoyad: string;
  ErisimKodu: string;
  Hedef: Goal;
  BaslangicKilo: number;
  GuncelKilo: number;
  KalanDers: number;
  ToplamDers: number;
  HedefKalori: number;
  HedefProtein: number;
  HedefKarbonhidrat: number;
  HedefYag: number;
  Yas: number;
  Boy: number;
  OgunPlani: string;
  KayitTarihi: string;
};
export type StudentStatus = {
  planCount: number;
  doneCount: number;
  mealCount: number;
  kcal: number;
  protein: number;
  water: number;
  lastActivity: string;
  /** Son 7 gün (yeni Code.gs sürümüyle gelir; eski sürümde yoktur) */
  plan7?: number;
  done7?: number;
  mealDays7?: number;
  checkinThisWeek?: boolean;
  lastCheckin?: string;
};
export type StudentRow = Student & { durum: StudentStatus };

export type ProgramItem = { ID?: string; OgrenciID?: string; Gun: string; Sira?: number; HareketAdi: string; Set: number; Tekrar: string; Dinlenme: number; Not: string };
export type Meal = { KayitID: string; Tarih: string; OgrenciID: string; OgunTipi: string; Aciklama: string; Kalori: number; Protein: number; SuLitre: number; Zaman: string; Foto?: string };
export type WorkoutLog = { Tarih: string; OgrenciID: string; HareketID: string; HareketAdi: string; Tamamlandi: number; Agirlik: string; Zaman: string };
export type Appointment = { RandevuID: string; OgrenciID: string; Tarih: string; Saat: string; Durum: Status; Not: string; DersDusuldu: number; AdSoyad?: string };
export type Checkin = { ID: string; Tarih: string; OgrenciID: string; Kilo: number; BelOlcusu: number; GogusOlcusu: number; KolOlcusu: number; KalcaOlcusu: number; UykuPuani: number; EnerjiPuani: number; Not: string };
export type Availability = { Gun: string; Baslangic: string; Bitis: string; SlotDakika: number };

export type CoachDashboard = {
  students: StudentRow[];
  appointments: Appointment[];
  availability: Availability[];
  credsDefault?: boolean;
  username?: string;
  /** Yönetici girişi: Hocalar sekmesi görünür */
  isAdmin?: boolean;
};
export type CoachAccount = { ID: string; AdSoyad: string; KullaniciAdi: string; Telefon?: string; Aktif: boolean; KayitTarihi?: string };
export type OverviewStudent = { ID: string; AdSoyad: string; ErisimKodu: string; Hedef: string; KalanDers: number; ToplamDers: number; KayitTarihi?: string; lastActivity: string };
export type AdminOverview = {
  admin: { ID: string; AdSoyad: string; students: OverviewStudent[] };
  coaches: (CoachAccount & { students: OverviewStudent[] })[];
};
export type StudentDetail = { student: Student; durum: StudentStatus; program: ProgramItem[]; progress: Checkin[]; meals: Meal[]; workoutLogs: WorkoutLog[]; appointments: Appointment[] };
export type StudentDashboard = {
  student: Student;
  date: string;
  program: ProgramItem[];
  meals: Meal[];
  workoutLogs: WorkoutLog[];
  appointments: Appointment[];
  freeSlots: Record<string, string[]>;
  progress: Checkin[];
  thisWeekCheckin: Checkin | null;
  /** Her hareketin bugünden önceki son kaydı */
  lastLogs?: Record<string, { Tarih: string; Agirlik: string }>;
  /** Son 14 günün özeti */
  recent?: Record<string, DaySummary>;
  /** Son 14 günün öğün ve antrenman kayıtları: Beslenme'de gün değiştirmek sunucuyu beklemeden açılır */
  history?: { from: string; meals: Meal[]; workoutLogs: WorkoutLog[] };
};
export type DaySummary = { kcal: number; meals: number; water: number; done: number };

export type Session = { role: "coach"; token: string; name: string } | { role: "student"; code: string; name: string; id: string };

export const STATUS_LABEL: Record<Status, string> = { Bekliyor: "Bekliyor", Onayli: "Onaylı", Tamamlandi: "Tamamlandı", Iptal: "İptal" };
export const STATUS_CLS: Record<Status, string> = {
  Bekliyor: "bg-amber-400/15 text-amber-300",
  Onayli: "bg-g/15 text-g",
  Tamamlandi: "bg-sky-400/15 text-sky-300",
  Iptal: "bg-neutral-700/40 text-neutral-400 line-through",
};
