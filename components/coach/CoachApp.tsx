"use client";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { api, getConn, prefetchDetails, resetDemo, setSession } from "@/lib/api";
import { SHORT, WEEK, ago, longToday, nowHm, prettyDay, today } from "@/lib/date";
import { STATUS_CLS, STATUS_LABEL, type Appointment, type Availability, type CoachDashboard, type Status, type StudentRow, type StudentStatus } from "@/lib/types";
import { AsyncButton, BottomNav, Empty, ErrorBox, Field, Ring, Sheet, Skeleton, Spinner, Tabs, run, toast, useCached } from "../ui";
import StudentDetail from "./StudentDetail";
import StudentForm from "./StudentForm";
import NewAppointment, { initials } from "./NewAppointment";
import { MonthCalendar, type Dot } from "../Calendar";
import { IAlert, IBolt, ICalendar, IChevR, IClock, IDrop, IDumbbell, IFood, ILogout, IPlus, ISearch, ISettings, ITicket, ITrend, IUsers } from "../icons";

type Tab = "students" | "appts" | "settings";

export default function CoachApp() {
  const { data, setData, error, loading, reload } = useCached<CoachDashboard>("coach.dashboard");
  const [tab, setTab] = useState<Tab>("students");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, open]);
  // Uygulamaya geri dönülünce sessizce yenile (öğrenciler bu arada veri girmiş olabilir)
  useEffect(() => {
    const f = () => document.visibilityState === "visible" && reload(true);
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [reload]);
  // Öğrenci detaylarını arka planda tek istekte önceden yükle: karta dokununca ekran beklemeden açılır
  const ids = data?.students.map((s) => s.ID).join(",") ?? "";
  useEffect(() => {
    if (!ids) return;
    const t = setTimeout(() => prefetchDetails(ids.split(",")), 800);
    return () => clearTimeout(t);
  }, [ids]);

  const pending = data?.appointments.filter((a) => a.Durum === "Bekliyor").length ?? 0;
  const nav: [Tab, ReactNode, string, number?][] = [
    ["students", <IUsers key="s" />, "Öğrenciler"],
    ["appts", <ICalendar key="a" />, "Randevular", pending],
    ["settings", <ISettings key="t" />, "Ayarlar"],
  ];
  const go = (t: Tab) => {
    setOpen(null);
    setTab(t);
  };

  return (
    <div className="min-h-dvh">
      <Sidebar items={nav} value={open ? "students" : tab} onChange={go} username={data?.username} />
      <main className="pb-24 lg:pb-10 lg:pl-64">
        <div className="mx-auto max-w-2xl lg:max-w-5xl lg:px-4">
          {open ? (
            <div key={open} className="screen-in lg:max-w-3xl lg:pt-4">
              <StudentDetail id={open} onBack={() => setOpen(null)} onChanged={() => reload(true)} allAppointments={data?.appointments ?? []} availability={data?.availability ?? []} />
            </div>
          ) : loading && !data ? (
            <div className="p-4 lg:py-8">
              <Skeleton />
            </div>
          ) : !data ? (
            <div className="p-4 lg:py-8">
              <ErrorBox text={error} retry={() => reload()} />
            </div>
          ) : (
            <div key={tab} className="screen-in p-4 lg:py-8">
              {tab === "students" && <Students data={data} onOpen={setOpen} reload={() => reload(true)} goAppts={() => setTab("appts")} />}
              {tab === "appts" && <Appointments data={data} reload={() => reload(true)} onUpdate={(appointments) => setData({ ...data, appointments })} />}
              {tab === "settings" && <Settings data={data} onAvail={(availability) => setData({ ...data, availability })} />}
            </div>
          )}
        </div>
      </main>
      <BottomNav<Tab> className="lg:hidden" value={tab} onChange={go} items={nav} />
    </div>
  );
}

/** Masaüstü (geniş ekran) sol menü */
function Sidebar({ items, value, onChange, username }: { items: [Tab, ReactNode, string, number?][]; value: Tab; onChange: (t: Tab) => void; username?: string }) {
  const demo = getConn()?.mode === "demo";
  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-white/[0.06] bg-[#0a0c0b] px-4 py-6 lg:flex">
      <div className="mb-8 flex items-center gap-2.5 px-2">
        <img src="./icon.svg" alt="" width={36} height={36} className="h-9 w-9 rounded-[22%] ring-1 ring-white/10" />
        <div className="text-xl font-black tracking-tight">
          Fiti<span className="text-g">ko</span>
        </div>
        {demo && <span className="ml-auto rounded-full bg-o/15 px-2 py-0.5 text-[10px] font-bold uppercase text-o">Demo</span>}
      </div>
      <nav className="space-y-1">
        {items.map(([id, ic, label, badge]) => (
          <button
            key={id}
            onClick={() => onChange(id)}
            aria-current={value === id ? "page" : undefined}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-semibold transition ${value === id ? "bg-g/10 text-g" : "text-neutral-400 hover:bg-white/[0.04] hover:text-neutral-200"}`}
          >
            {ic}
            <span className="flex-1 text-left">{label}</span>
            {!!badge && <span className="min-w-[22px] rounded-full bg-o px-1.5 text-center text-xs font-bold leading-[22px] text-black">{badge}</span>}
          </button>
        ))}
      </nav>
      <div className="mt-auto flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-neutral-900 p-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-g to-emerald-700 font-black text-black">{(username || "A").charAt(0).toLocaleUpperCase("tr")}</span>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-sm">{username || "Antrenör"}</b>
          <span className="text-xs text-neutral-500">Antrenör</span>
        </div>
        <button className="grid h-8 w-8 place-items-center rounded-lg text-neutral-400 hover:bg-white/5 hover:text-white" onClick={() => confirm("Çıkış yapılsın mı?") && setSession(null)} aria-label="Çıkış yap" title="Çıkış yap">
          <ILogout size={18} />
        </button>
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Öğrenciler: özet, dikkat gerektirenler, öğrenci kartları
// ---------------------------------------------------------------------------

const HUES = [152, 24, 200, 280, 330, 45, 175, 260];
/** İsme göre sabit avatar rengi */
export function avatarStyle(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = HUES[h % HUES.length];
  return { background: `hsl(${hue} 45% 16%)`, color: `hsl(${hue} 75% 62%)` };
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "İyi geceler" : h < 12 ? "Günaydın" : h < 18 ? "İyi günler" : "İyi akşamlar";
}

function daysSince(stamp: string) {
  if (!stamp) return Infinity;
  const t = stamp.length === 10 ? new Date(stamp + "T12:00").getTime() : new Date(stamp).getTime();
  return isFinite(t) ? Math.floor((Date.now() - t) / 864e5) : Infinity;
}

/** Son 7 gün antrenman uyumu (0-1); veri yoksa null */
export function compliance(d: StudentStatus) {
  return d.plan7 ? Math.min(1, (d.done7 ?? 0) / d.plan7) : null;
}

type Reason = { text: string; tone: "red" | "o" | "amber" };
/** Rakip uygulamalardaki "Dikkat gerektirenler" mantığı: paket bitiyor, uzun süredir aktivite yok, düşük uyum, check-in eksik */
function reasons(s: StudentRow, t: string): Reason[] {
  const d = s.durum;
  const out: Reason[] = [];
  if (s.KalanDers <= 2) out.push({ text: s.KalanDers <= 0 ? "Paket bitti" : `Pakette ${s.KalanDers} ders`, tone: "o" });
  const idle = daysSince(d.lastActivity);
  const isNew = s.KayitTarihi && daysSince(s.KayitTarihi) < 3;
  if (idle >= 3 && !(isNew && idle === Infinity)) out.push({ text: idle === Infinity ? "Hiç kayıt girmedi" : `${idle} gündür kayıt yok`, tone: "red" });
  const c = compliance(d);
  if (c !== null && (d.plan7 ?? 0) >= 3 && c < 0.5 && idle < 3) out.push({ text: `Antrenman uyumu %${Math.round(c * 100)}`, tone: "amber" });
  const wd = (new Date(t + "T12:00").getDay() + 6) % 7; // 0 = Pazartesi
  if (d.checkinThisWeek === false && wd >= 3 && !isNew) out.push({ text: "Check-in yok", tone: "amber" });
  return out;
}
const TONE: Record<Reason["tone"], string> = { red: "bg-red-500/12 text-red-400", o: "bg-o/15 text-o", amber: "bg-amber-400/12 text-amber-300" };

function Kpi({ icon, value, label, tone = "", onClick }: { icon: ReactNode; value: ReactNode; label: string; tone?: string; onClick?: () => void }) {
  const cls = "flex items-center gap-3 rounded-[18px] border border-white/[0.06] bg-neutral-900 p-3 text-left transition active:scale-[.98]";
  const body = (
    <>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.04] ${tone || "text-neutral-300"}`}>{icon}</span>
      <div className="min-w-0">
        <div className={`text-[22px] font-black leading-none tabular-nums ${tone}`}>{value}</div>
        <div className="mt-1 truncate text-[11.5px] text-neutral-400">{label}</div>
      </div>
    </>
  );
  return onClick ? (
    <button className={cls} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Students({ data, onOpen, reload, goAppts }: { data: CoachDashboard; onOpen: (id: string) => void; reload: () => void; goAppts: () => void }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "attention" | "active">("all");
  const [adding, setAdding] = useState(false);
  const t = today();
  const todays = data.appointments.filter((a) => a.Tarih === t && (a.Durum === "Onayli" || a.Durum === "Bekliyor")).sort((a, b) => a.Saat.localeCompare(b.Saat));
  const pending = data.appointments.filter((a) => a.Durum === "Bekliyor").length;
  const isActive = (s: StudentRow) => s.durum.mealCount > 0 || s.durum.doneCount > 0 || s.durum.water > 0;
  const active = data.students.filter(isActive).length;
  const why = useMemo(() => new Map(data.students.map((s) => [s.ID, reasons(s, t)])), [data.students, t]);
  const attention = data.students.filter((s) => why.get(s.ID)!.length).sort((a, b) => why.get(b.ID)!.length - why.get(a.ID)!.length);
  const comps = data.students.map((s) => compliance(s.durum)).filter((c): c is number => c !== null);
  const avg = comps.length ? Math.round((comps.reduce((a, c) => a + c, 0) / comps.length) * 100) : null;

  const ql = q.toLocaleLowerCase("tr");
  const list = data.students
    .filter((s) => (filter === "attention" ? why.get(s.ID)!.length > 0 : filter === "active" ? isActive(s) : true))
    .filter((s) => s.AdSoyad.toLocaleLowerCase("tr").includes(ql) || s.ErisimKodu.includes(q.toUpperCase()));

  return (
    <>
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <div className="text-[13px] font-semibold uppercase tracking-wide text-neutral-500">{longToday()}</div>
          <h1 className="h-title">{greeting()} Hocam</h1>
        </div>
        <button className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-g px-3 font-bold text-black transition active:scale-95 lg:px-5" onClick={() => setAdding(true)} aria-label="Öğrenci ekle">
          <IPlus />
          <span className="hidden lg:inline">Öğrenci ekle</span>
        </button>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
        <Kpi icon={<IUsers size={20} />} value={data.students.length} label="öğrenci" />
        <Kpi icon={<IBolt size={20} />} value={`${active}/${data.students.length}`} label="bugün aktif" tone={active ? "text-g" : ""} />
        <Kpi icon={<ICalendar size={20} />} value={pending} label="bekleyen talep" tone={pending ? "text-o" : ""} onClick={goAppts} />
        {avg !== null ? (
          <Kpi icon={<ITrend size={20} />} value={`%${avg}`} label="ortalama uyum" tone={avg >= 70 ? "text-g" : avg >= 50 ? "text-amber-300" : "text-red-400"} />
        ) : (
          <Kpi icon={<IClock size={20} />} value={todays.length} label="bugünkü ders" />
        )}
      </div>

      <div className={attention.length > 0 && todays.length > 0 ? "lg:grid lg:grid-cols-2 lg:gap-3" : ""}>
        {attention.length > 0 && (
          <div className="card lg:mb-0">
            <div className="mb-2 flex items-center justify-between">
              <b className="flex items-center gap-2 text-[15px]">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-o/15 text-o">
                  <IAlert size={16} />
                </span>
                Dikkat gerektirenler
              </b>
              <span className="text-xs text-neutral-500">{attention.length} öğrenci</span>
            </div>
            <ul className="-mx-1">
              {attention.slice(0, 4).map((s) => (
                <li key={s.ID}>
                  <button className="flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left transition hover:bg-white/[0.03] active:scale-[.99]" onClick={() => onOpen(s.ID)}>
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-black" style={avatarStyle(s.AdSoyad)}>
                      {initials(s.AdSoyad)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <b className="block truncate text-sm">{s.AdSoyad}</b>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {why.get(s.ID)!.map((r) => (
                          <span key={r.text} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONE[r.tone]}`}>
                            {r.text}
                          </span>
                        ))}
                      </div>
                    </div>
                    <IChevR size={16} className="shrink-0 text-neutral-600" />
                  </button>
                </li>
              ))}
            </ul>
            {attention.length > 4 && (
              <button className="mt-1 w-full text-center text-xs font-semibold text-g" onClick={() => setFilter("attention")}>
                Tümünü gör ({attention.length})
              </button>
            )}
          </div>
        )}

        {todays.length > 0 && (
          <div className="card lg:mb-0">
            <div className="mb-2 flex items-center justify-between">
              <b className="flex items-center gap-2 text-[15px]">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-g/15 text-g">
                  <ICalendar size={16} />
                </span>
                Bugünkü dersler
              </b>
              <button className="text-xs font-semibold text-g" onClick={goAppts}>
                Takvim
              </button>
            </div>
            {todays.map((a) => (
              <div key={a.RandevuID} className="flex items-center gap-3 border-t border-white/[0.04] py-2 text-sm first:border-0">
                <b className="w-12 font-mono tabular-nums">{a.Saat}</b>
                <span className="min-w-0 flex-1 truncate">{a.AdSoyad}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CLS[a.Durum]}`}>{STATUS_LABEL[a.Durum]}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {data.students.length === 0 ? (
        <div className="card mt-3 py-10 text-center">
          <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-g/10 text-g">
            <IUsers size={28} />
          </div>
          <b className="mb-1 block text-lg">İlk öğrencini ekle</b>
          <p className="mx-auto mb-5 max-w-xs text-sm text-neutral-400">Öğrenci eklediğinde ona özel 6 haneli bir giriş kodu oluşur. Kodu paylaş, öğrencin hemen başlasın.</p>
          <button className="pri px-6 py-3" onClick={() => setAdding(true)}>
            + Öğrenci ekle
          </button>
        </div>
      ) : (
        <>
          <div className="mb-3 mt-5 flex flex-wrap items-center gap-2">
            {(
              [
                ["all", `Tümü ${data.students.length}`],
                ["attention", `Dikkat ${attention.length}`],
                ["active", `Bugün aktif ${active}`],
              ] as const
            ).map(([id, label]) => (
              <button key={id} className={`chip text-[13px] font-semibold ${filter === id ? "chip-on" : ""}`} onClick={() => setFilter(id)}>
                {label}
              </button>
            ))}
            {data.students.length > 4 && (
              <label className="relative ml-auto w-full sm:w-56">
                <ISearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
                <input className="inp py-2 pl-9 text-sm" placeholder="İsim veya kod ara" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
            )}
          </div>
          {list.length === 0 && <Empty icon="🔎" text="Bu filtrede öğrenci yok." />}
          <div className="grid gap-3 lg:grid-cols-2">
            {list.map((s) => (
              <StudentCard key={s.ID} s={s} flagged={why.get(s.ID)!.length > 0} onOpen={() => onOpen(s.ID)} />
            ))}
          </div>
        </>
      )}

      {adding && (
        <Sheet title="Yeni öğrenci" onClose={() => setAdding(false)}>
          <StudentForm
            onSaved={() => {
              setAdding(false);
              reload();
            }}
          />
        </Sheet>
      )}
    </>
  );
}

function StudentCard({ s, flagged, onOpen }: { s: StudentRow; flagged: boolean; onOpen: () => void }) {
  const d = s.durum;
  const restDay = d.planCount === 0;
  const allDone = !restDay && d.doneCount >= d.planCount;
  const c = compliance(d);
  const pill = "flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-center";
  return (
    <button className="card mb-0 block w-full text-left transition hover:border-white/10 active:scale-[.99]" onClick={onOpen}>
      <div className="mb-3 flex items-center gap-3">
        <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full text-sm font-black" style={avatarStyle(s.AdSoyad)}>
          {initials(s.AdSoyad)}
          {flagged && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-o ring-2 ring-neutral-900" />}
        </span>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-[16px]">{s.AdSoyad}</b>
          <div className="truncate text-xs text-neutral-400">
            {s.Hedef} · <span className="font-mono">{s.ErisimKodu}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-neutral-500">son aktivite {ago(d.lastActivity)}</div>
        </div>
        {c !== null ? (
          <div className="flex shrink-0 flex-col items-center">
            <Ring v={c} max={1} size={46} stroke={5} color={c === 0 ? "transparent" : c >= 0.7 ? "#34d27b" : c >= 0.5 ? "#fbbf24" : "#f87171"}>
              <span className={`${c >= 1 ? "text-[10px]" : "text-[11px]"} font-bold tabular-nums`}>%{Math.round(c * 100)}</span>
            </Ring>
            <span className="mt-0.5 text-[9.5px] text-neutral-500">7 gün uyum</span>
          </div>
        ) : null}
      </div>
      <div className="grid grid-cols-4 gap-1.5 text-[11.5px] font-medium">
        <span className={`${pill} ${d.mealCount ? "bg-g/10 text-g" : "bg-neutral-800/60 text-neutral-500"}`}>
          <IFood size={13} />
          {d.mealCount ? d.kcal : "—"}
        </span>
        <span className={`${pill} ${allDone ? "bg-g/10 text-g" : d.doneCount ? "bg-amber-400/10 text-amber-300" : "bg-neutral-800/60 text-neutral-500"}`}>
          <IDumbbell size={13} />
          {restDay ? "dinl." : `${d.doneCount}/${d.planCount}`}
        </span>
        <span className={`${pill} ${d.water ? "bg-sky-400/10 text-sky-300" : "bg-neutral-800/60 text-neutral-500"}`}>
          <IDrop size={13} />
          {d.water ? `${d.water.toFixed(1)}L` : "—"}
        </span>
        <span className={`${pill} ${s.KalanDers <= 2 ? "bg-o/15 text-o" : "bg-neutral-800/60 text-neutral-300"}`}>
          <ITicket size={13} />
          {s.KalanDers}/{s.ToplamDers}
        </span>
      </div>
    </button>
  );
}

const MON = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

function Appointments({ data, reload, onUpdate }: { data: CoachDashboard; reload: () => void; onUpdate: (l: Appointment[]) => void }) {
  const list = data.appointments;
  const t = today(), now = nowHm();
  const isPast = (a: Appointment) => a.Tarih < t || (a.Tarih === t && a.Saat < now);
  const groups = {
    pending: list.filter((a) => a.Durum === "Bekliyor"),
    todo: list.filter((a) => a.Durum === "Onayli" && isPast(a)),
    history: list.filter((a) => a.Durum === "Tamamlandi" || a.Durum === "Iptal").reverse(),
  };
  const [seg, setSeg] = useState<"calendar" | keyof typeof groups>(groups.pending.length ? "pending" : "calendar");
  const [day, setDay] = useState(t);
  const [adding, setAdding] = useState(false);

  async function set(a: Appointment, status: Status, msg: string) {
    if (status === "Iptal" && !confirm(`${a.AdSoyad} – ${prettyDay(a.Tarih)} ${a.Saat} randevusu iptal edilsin mi?`)) return;
    // İyimser: kart hemen yeni durumuna geçer; hata olursa sunucudan tazelenir
    onUpdate(list.map((x) => (x.RandevuID === a.RandevuID ? { ...x, Durum: status } : x)));
    await run(() => api<{ KalanDers: number }>("coach.setAppointment", { id: a.RandevuID, status }), msg);
    reload();
  }

  const dayList = list.filter((a) => a.Tarih === day && a.Durum !== "Iptal").sort((x, y) => x.Saat.localeCompare(y.Saat));
  const cancelled = list.filter((a) => a.Tarih === day && a.Durum === "Iptal").length;
  const shown = seg === "calendar" ? [] : groups[seg];

  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <h1 className="h-title">Randevular</h1>
        <button className="grid h-10 w-10 place-items-center rounded-full bg-g text-black active:scale-90" onClick={() => setAdding(true)} aria-label="Randevu ekle">
          <IPlus />
        </button>
      </div>
      <Tabs<"calendar" | keyof typeof groups>
        value={seg}
        onChange={setSeg}
        items={[
          ["calendar", "Takvim"],
          ["pending", `Talepler${groups.pending.length ? ` (${groups.pending.length})` : ""}`],
          ["todo", `İşaretle${groups.todo.length ? ` (${groups.todo.length})` : ""}`],
          ["history", "Geçmiş"],
        ]}
      />

      {seg === "calendar" ? (
        <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
          <div className="card lg:sticky lg:top-6">
            <MonthCalendar
              value={day}
              onChange={setDay}
              dots={(d) => {
                const l = list.filter((a) => a.Tarih === d);
                const out: Dot[] = [];
                if (l.some((a) => a.Durum === "Bekliyor")) out.push("o");
                if (l.some((a) => a.Durum === "Onayli")) out.push("g");
                if (l.some((a) => a.Durum === "Tamamlandi")) out.push("s");
                return out;
              }}
            />
            <div className="mt-2 flex justify-center gap-4 text-[11px] text-neutral-500">
              <span><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-o align-middle" />talep</span>
              <span><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-g align-middle" />onaylı</span>
              <span><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-sky-400 align-middle" />tamamlandı</span>
            </div>
          </div>
          <div>
          <div className="mb-2 mt-4 flex items-center justify-between px-1 lg:mt-0">
            <b className="text-lg">{prettyDay(day)}</b>
            <button className="flex items-center gap-1 rounded-full bg-g/15 px-3 py-1.5 text-sm font-semibold text-g active:scale-95" onClick={() => setAdding(true)}>
              <IPlus size={16} /> Ekle
            </button>
          </div>
          {dayList.length === 0 ? (
            <div className="card py-6 text-center text-sm text-neutral-500">
              Bu gün ders yok.
              <button className="mt-3 block w-full text-g" onClick={() => setAdding(true)}>
                + {prettyDay(day)} için randevu ekle
              </button>
            </div>
          ) : (
            <div className="relative space-y-2 pl-[4.75rem]">
              <div className="absolute bottom-2 left-[3.86rem] top-2 w-px bg-neutral-800" />
              {dayList.map((a) => (
                <div key={a.RandevuID} className="relative">
                  <div className="absolute -left-[4.75rem] top-3 w-[3.1rem] text-right text-sm font-bold tabular-nums">{a.Saat}</div>
                  <span className={`absolute -left-[1.2rem] top-[1.1rem] h-2.5 w-2.5 rounded-full ring-4 ring-[#0d0f0e] ${a.Durum === "Bekliyor" ? "bg-o" : a.Durum === "Onayli" ? "bg-g" : "bg-sky-400"}`} />
                  <ApptCard a={a} set={set} compact />
                </div>
              ))}
            </div>
          )}
          {cancelled > 0 && <p className="mt-2 text-center text-xs text-neutral-600">{cancelled} iptal edilmiş randevu gizlendi</p>}
          </div>
        </div>
      ) : (
        <>
          {seg === "todo" && shown.length > 0 && <p className="mb-2 text-xs text-neutral-400">Saati geçmiş onaylı dersler. Yapıldıysa “Tamamlandı” işaretle; paketten 1 ders otomatik düşer.</p>}
          {shown.length === 0 && <Empty icon="📭" text={{ pending: "Bekleyen talep yok.", todo: "İşaretlenecek ders yok.", history: "Geçmiş kayıt yok." }[seg]} />}
          {shown.map((a) => (
            <ApptCard key={a.RandevuID} a={a} set={set} />
          ))}
        </>
      )}

      {adding && (
        <Sheet title="Yeni randevu" onClose={() => setAdding(false)}>
          <NewAppointment
            students={data.students}
            initialDate={seg === "calendar" ? day : t}
            appointments={list}
            availability={data.availability}
            onCreated={(a) => {
              onUpdate([...list, a]);
              setAdding(false);
              setDay(a.Tarih);
              setSeg("calendar");
              reload();
            }}
          />
        </Sheet>
      )}
    </>
  );
}

function ApptCard({ a, set, compact }: { a: Appointment; set: (a: Appointment, s: Status, msg: string) => Promise<void>; compact?: boolean }) {
  return (
    <div className="card mb-0 p-3 [&+&]:mt-2">
      <div className="mb-2 flex items-start gap-3">
        {!compact && (
          <div className="w-12 shrink-0 overflow-hidden rounded-xl bg-neutral-800 text-center">
            <div className="bg-o py-0.5 text-[9px] font-bold uppercase text-black">{MON[Number(a.Tarih.slice(5, 7)) - 1]}</div>
            <div className="py-0.5 text-lg font-black">{Number(a.Tarih.slice(8))}</div>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <b className="block truncate">{a.AdSoyad}</b>
          {!compact && (
            <div className="text-sm text-neutral-400">
              {prettyDay(a.Tarih)} · <b className="tabular-nums text-neutral-200">{a.Saat}</b>
            </div>
          )}
          {a.Not && <div className="mt-0.5 truncate text-xs italic text-neutral-500">“{a.Not}”</div>}
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STATUS_CLS[a.Durum]}`}>{STATUS_LABEL[a.Durum]}</span>
      </div>
      <div className="flex gap-2">
        {a.Durum === "Bekliyor" && (
          <>
            <AsyncButton className="pri flex-1 text-sm" onClick={() => set(a, "Onayli", "Onaylandı")}>
              ✓ Onayla
            </AsyncButton>
            <AsyncButton className="btn flex-1 text-sm text-red-400" onClick={() => set(a, "Iptal", "Reddedildi")}>
              Reddet
            </AsyncButton>
          </>
        )}
        {a.Durum === "Onayli" && (
          <>
            <AsyncButton className="pri flex-1 text-sm" onClick={() => set(a, "Tamamlandi", "Ders tamamlandı, paketten düşüldü")}>
              ✓ Tamamlandı
            </AsyncButton>
            <AsyncButton className="btn text-sm text-red-400" onClick={() => set(a, "Iptal", "İptal edildi")}>
              İptal
            </AsyncButton>
          </>
        )}
        {a.Durum === "Tamamlandi" && (
          <AsyncButton className="btn text-xs" onClick={() => set(a, "Onayli", "Geri alındı, ders iade edildi")}>
            ↺ Geri al
          </AsyncButton>
        )}
      </div>
    </div>
  );
}

type Slot = Availability & { key: number };
let sk = 0;

function Settings({ data, onAvail }: { data: CoachDashboard; onAvail: (a: Availability[]) => void }) {
  const [slots, setSlots] = useState<Slot[]>(() => data.availability.map((a) => ({ ...a, key: ++sk })));
  const demo = getConn()?.mode === "demo";
  const byDay = useMemo(() => WEEK.map((g) => [g, slots.filter((s) => s.Gun === g)] as const), [slots]);
  const patch = (key: number, p: Partial<Slot>) => setSlots(slots.map((s) => (s.key === key ? { ...s, ...p } : s)));

  return (
    <>
      <h1 className="h-title mb-3">Ayarlar</h1>
      <div className="lg:grid lg:grid-cols-[1.25fr_1fr] lg:items-start lg:gap-3">
      <div className="card">
        <b className="block">🗓 Haftalık müsaitlik</b>
        <p className="mb-3 text-xs text-neutral-400">Öğrenciler bu saat aralıklarındaki boş slotlardan randevu talep eder.</p>
        {byDay.map(([g, list]) => (
          <div key={g} className="border-t border-neutral-800 py-2">
            <div className="flex items-center justify-between">
              <b className={`text-sm ${list.length ? "" : "text-neutral-500"}`}>{g}</b>
              <button className="text-xs text-g" onClick={() => setSlots([...slots, { key: ++sk, Gun: g, Baslangic: "09:00", Bitis: "12:00", SlotDakika: 60 }])}>
                + aralık
              </button>
            </div>
            {list.map((s) => (
              <div key={s.key} className="mt-2 flex items-center gap-1.5">
                <input type="time" className="inp min-w-0 flex-1 p-2 text-sm" value={s.Baslangic} onChange={(e) => patch(s.key, { Baslangic: e.target.value })} />
                <span className="text-neutral-500">–</span>
                <input type="time" className="inp min-w-0 flex-1 p-2 text-sm" value={s.Bitis} onChange={(e) => patch(s.key, { Bitis: e.target.value })} />
                <select className="inp w-auto shrink-0 p-1.5 text-sm" value={s.SlotDakika} onChange={(e) => patch(s.key, { SlotDakika: Number(e.target.value) })}>
                  {[30, 45, 60, 90].map((m) => (
                    <option key={m} value={m}>
                      {m} dk
                    </option>
                  ))}
                </select>
                <button className="btn shrink-0 px-2.5 text-red-400" onClick={() => setSlots(slots.filter((x) => x.key !== s.key))} aria-label="Sil">
                  ✕
                </button>
              </div>
            ))}
          </div>
        ))}
        <div className="mb-3 mt-1 flex flex-wrap gap-1.5 border-t border-neutral-800 pt-3">
          <span className="text-xs text-neutral-500">Hızlı:</span>
          <button
            className="chip text-xs"
            onClick={() => setSlots(WEEK.slice(0, 5).flatMap((g) => [{ key: ++sk, Gun: g, Baslangic: "09:00", Bitis: "12:00", SlotDakika: 60 }, { key: ++sk, Gun: g, Baslangic: "17:00", Bitis: "21:00", SlotDakika: 60 }]))}
          >
            Hafta içi 09-12 & 17-21
          </button>
          <button className="chip text-xs" onClick={() => setSlots([])}>
            Temizle
          </button>
        </div>
        <AsyncButton
          className="pri w-full"
          onClick={async () => {
            const r = await run(() => api<Availability[]>("coach.saveAvailability", { slots: slots.map(({ key, ...s }) => s) }), "Müsaitlik kaydedildi");
            if (r) onAvail(r);
          }}
        >
          Müsaitliği kaydet
        </AsyncButton>
        <p className="mt-2 text-center text-[11px] text-neutral-500">
          Özet: {byDay.filter(([, l]) => l.length).map(([g, l]) => `${SHORT[g]} ${l.map((s) => `${s.Baslangic}-${s.Bitis}`).join(", ")}`).join(" · ") || "müsaitlik yok"}
        </p>
      </div>

      <div className="card">
        <b className="mb-1 block">🔐 Hesap bilgileri</b>
        <p className="mb-3 text-xs text-neutral-400">
          Kullanıcı adın: <b className="text-neutral-200">{data.username ?? "—"}</b>
          {data.credsDefault ? (
            <>
              {" "}
              · şifre: <b className="font-mono text-neutral-200">admin123</b> (varsayılan)
            </>
          ) : null}
          . İstersen buradan değiştirebilirsin; değiştirdiğinde diğer cihazlardaki antrenör oturumları kapanır.
        </p>
        {demo ? <p className="text-xs text-neutral-500">Deneme modunda hesap değiştirilemez.</p> : <AccountForm initialUser={data.username} onDone={() => {}} />}
      </div>
      </div>

      <div className="flex gap-2">
        <button className="btn flex-1 py-3" onClick={() => confirm("Çıkış yapılsın mı?") && setSession(null)}>
          Çıkış yap
        </button>
        {demo && (
          <button
            className="btn flex-1 py-3 text-red-400"
            onClick={() => {
              if (confirm("Örnek veriler sıfırlansın mı?")) {
                resetDemo();
                setSession(null);
              }
            }}
          >
            Örnek verileri sıfırla
          </button>
        )}
      </div>
    </>
  );
}

/** Kullanıcı adı / şifre belirleme formu (ilk kurulum ve Ayarlar) */
function AccountForm({ initialUser, onDone }: { initialUser?: string; onDone: () => void }) {
  const [f, setF] = useState({ currentPassword: "", newUsername: initialUser ?? "", newPassword: "", repeat: "" });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const type = show ? "text" : "password";
  async function save() {
    if (busy) return;
    if (f.newUsername.trim().length < 3) return toast("Kullanıcı adı en az 3 karakter olmalı.", true);
    if (f.newPassword.length < 6) return toast("Şifre en az 6 karakter olmalı.", true);
    if (f.newPassword !== f.repeat) return toast("Şifreler aynı değil.", true);
    setBusy(true);
    const r = await run(() => api<{ username: string }>("coach.changeCredentials", { currentPassword: f.currentPassword, newUsername: f.newUsername.trim(), newPassword: f.newPassword }), "Hesap bilgileri kaydedildi ✓");
    setBusy(false);
    if (r) {
      setF({ currentPassword: "", newUsername: r.username, newPassword: "", repeat: "" });
      onDone();
    }
  }
  return (
    <form
      className=""
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Field label="Mevcut şifre">
        <input className="inp" type={type} autoComplete="current-password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} />
      </Field>
      <Field label="Kullanıcı adı" hint="Harf, rakam, nokta, tire. Boşluk yok. Girişte büyük/küçük harf fark etmez.">
        <input
          className="inp"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="ör. omerhoca"
          value={f.newUsername}
          onChange={(e) => setF({ ...f, newUsername: e.target.value.replace(/\s/g, "") })}
        />
      </Field>
      <Field label="Yeni şifre (en az 6 karakter)">
        <input className="inp" type={type} name="new-password" autoComplete="new-password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} />
      </Field>
      <Field label="Yeni şifre (tekrar)">
        <input className="inp" type={type} autoComplete="new-password" value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })} />
      </Field>
      <label className="mb-3 flex items-center gap-2 text-sm text-neutral-400">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Şifreleri göster
      </label>
      <button className="pri w-full py-3" disabled={busy}>
        {busy ? <Spinner /> : "Hesap bilgilerini kaydet"}
      </button>
    </form>
  );
}
