"use client";
import { useEffect, useRef, useState } from "react";
import { cacheKey, peek, remember, setSession } from "@/lib/api";
import { addDays, dayName, longToday, nowHm, prettyDay, today, WEEK } from "@/lib/date";
import type { StudentDashboard } from "@/lib/types";
import { Bar, BottomNav, ErrorBox, Ring, Rings, Skeleton, useCached } from "../ui";
import { ICalendar, IChevR, IClipboard, IDumbbell, IFood, IHome } from "../icons";
import Meals from "./Meals";
import Training from "./Training";
import Booking from "./Booking";
import Checkin from "./Checkin";

type Tab = "home" | "meals" | "training" | "booking" | "checkin";
export type Ctx = {
  data: StudentDashboard;
  setData: (d: StudentDashboard) => void;
  /** Her zaman en güncel veri üzerinde değişiklik yapar (sunucu yanıtı beklenirken başka değişiklikler olmuş olabilir) */
  update: (fn: (d: StudentDashboard) => StudentDashboard) => void;
  reload: () => void;
  date: string;
  setDate: (d: string) => void;
};

export const waterGoal = (kg: number) => (kg > 0 ? Math.min(4, Math.max(1.5, Math.round((kg * 0.035) / 0.25) * 0.25)) : 2.5);

/** Sunucunun gönderdiği son 14 günlük kayıtlardan başka bir günün ekranını hazırlar (sunucu beklenmez) */
function dayFromHistory(d: StudentDashboard, date: string): StudentDashboard | null {
  const h = d.history;
  if (!h || date < h.from || date > today()) return null;
  return { ...d, date, meals: h.meals.filter((m) => m.Tarih === date), workoutLogs: h.workoutLogs.filter((l) => l.Tarih === date) };
}

export default function StudentApp() {
  const [date, setDateRaw] = useState(today());
  const { data, setData, error, reload } = useCached<StudentDashboard>("student.dashboard", { date }, true);
  const [tab, setTab] = useState<Tab>("home");
  const latest = useRef(data);
  latest.current = data;
  // Gün değişince: o günün önbellekte kaydı yoksa son 14 günlük veriden anında hazırla; tazesi arkada gelir.
  // Önceden her gün dokunuşu sunucu yanıtına (1-3 sn) kadar soluk, dokunulamaz bir ekran gösteriyordu.
  const setDate = (d: string) => {
    const key = cacheKey("student.dashboard", { date: d });
    if (latest.current && !peek(key)) {
      const v = dayFromHistory(latest.current, d);
      if (v) remember(key, v);
    }
    setDateRaw(d);
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);
  // Uygulamaya geri dönülünce tazele. Bu arada gün değiştiyse (gece açık kalan uygulama) bugüne geç:
  // aksi halde dünün öğünleri/antrenmanı ve geçmiş randevu saatleri gösteriliyordu.
  const lastDay = useRef(today());
  useEffect(() => {
    const f = () => {
      if (document.visibilityState !== "visible") return;
      const t = today();
      if (t !== lastDay.current) {
        const prev = lastDay.current;
        lastDay.current = t;
        if (date === prev) return setDate(t); // anahtar değişir, veri zaten yeniden yüklenir
      }
      reload();
    };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [reload, date]);

  if (!data)
    return error ? (
      <div className="p-4">
        <ErrorBox text={error} retry={() => reload(false)} />
      </div>
    ) : (
      <div className="p-4">
        <Skeleton variant="home" />
      </div>
    );
  const ctx: Ctx = {
    data,
    setData,
    update: (fn) => {
      if (!latest.current) return;
      const next = fn(latest.current);
      latest.current = next;
      setData(next);
    },
    reload: () => reload(),
    date,
    setDate,
  };
  const pending = !data.thisWeekCheckin ? 1 : 0;

  return (
    <div className="pb-24">
      <div key={tab} className="screen-in p-4">
        {tab === "home" && <Home ctx={ctx} go={setTab} />}
        {tab === "meals" && <Meals ctx={ctx} />}
        {tab === "training" && <Training ctx={ctx} />}
        {tab === "booking" && <Booking ctx={ctx} />}
        {tab === "checkin" && <Checkin ctx={ctx} />}
      </div>
      <BottomNav<Tab>
        value={tab}
        onChange={(t) => {
          if (t === "home" || t === "booking" || t === "checkin") setDate(today());
          setTab(t);
        }}
        items={[
          ["home", <IHome key="h" />, "Bugün"],
          ["meals", <IFood key="m" />, "Beslenme"],
          ["training", <IDumbbell key="t" />, "Antrenman"],
          ["booking", <ICalendar key="b" />, "Randevu"],
          ["checkin", <IClipboard key="c" />, "Check-in", pending],
        ]}
      />
    </div>
  );
}

const MON = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

function Home({ ctx, go }: { ctx: Ctx; go: (t: Tab) => void }) {
  const { data } = ctx;
  const s = data.student;
  const t = today();
  const todays = data.program.filter((p) => p.Gun === dayName(t));
  const done = todays.filter((p) => data.workoutLogs.some((l) => l.HareketID === p.ID && l.Tamamlandi)).length;
  const isToday = data.date === t;
  const food = isToday ? data.meals.filter((m) => m.OgunTipi !== "Su") : [];
  const kcal = food.reduce((a, m) => a + m.Kalori, 0);
  const protein = food.reduce((a, m) => a + m.Protein, 0);
  const water = isToday ? Math.max(0, data.meals.reduce((a, m) => a + m.SuLitre, 0)) : 0;
  const wg = waterGoal(s.GuncelKilo);
  const now = nowHm();
  const next = data.appointments.find((a) => (a.Durum === "Onayli" || a.Durum === "Bekliyor") && (a.Tarih > t || (a.Tarih === t && a.Saat >= now)));
  const first = s.AdSoyad.split(" ")[0];

  // Bu haftanın günleri (Pzt–Paz): antrenman ve öğün kaydı durumu
  const wd = (new Date(t + "T12:00").getDay() + 6) % 7;
  const week = WEEK.map((g, i) => {
    const d = addDays(t, i - wd);
    const plan = data.program.filter((p) => p.Gun === g).length;
    const r = d === t ? { done, meals: food.length } : data.recent?.[d];
    return { d, g, plan, done: r?.done ?? 0, meals: r?.meals ?? 0, future: d > t };
  });
  const streak = (() => {
    let n = 0;
    for (let i = 0; i < 14; i++) {
      const d = addDays(t, -i);
      const r = d === t ? { meals: food.length, done } : data.recent?.[d];
      if (r && (r.meals > 0 || r.done > 0)) n++;
      else if (i > 0) break;
    }
    return n;
  })();

  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <div className="text-[13px] font-semibold uppercase tracking-wide text-neutral-500">{longToday()}</div>
          <h1 className="h-title">{hello()} {first}</h1>
        </div>
        <button
          className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-g to-emerald-700 text-lg font-black text-black"
          onClick={() => confirm("Çıkış yapılsın mı?") && setSession(null)}
          aria-label="Hesap / çıkış"
        >
          {first.charAt(0).toLocaleUpperCase("tr")}
        </button>
      </div>

      <div className="card px-2 py-3">
        <div className="grid grid-cols-7">
          {week.map((w) => {
            const isT = w.d === t;
            const p = w.plan ? w.done / w.plan : w.meals ? 1 : 0;
            return (
              <div key={w.d} className="flex flex-col items-center gap-1">
                <span className={`text-[10px] font-semibold ${isT ? "text-g" : "text-neutral-500"}`}>{w.g.slice(0, 1)}</span>
                <Ring v={w.future ? 0 : p} max={1} color={w.plan ? "#34d27b" : "#38bdf8"} size={34} stroke={4} track={isT ? "#2f3a34" : "#1d211f"}>
                  <span className={`text-[11px] font-bold ${isT ? "text-white" : w.future ? "text-neutral-600" : "text-neutral-300"}`}>{Number(w.d.slice(8))}</span>
                </Ring>
                <span className={`h-1 w-1 rounded-full ${w.meals ? "bg-o" : "bg-transparent"}`} />
              </div>
            );
          })}
        </div>
        <div className="mt-1 flex items-center justify-between px-2 text-[11px] text-neutral-500">
          <span>
            <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-g align-middle" />
            antrenman <span className="ml-2 mr-1 inline-block h-1.5 w-1.5 rounded-full bg-o align-middle" />
            öğün girildi
          </span>
          {streak > 1 && <b className="text-o">🔥 {streak} gün seri</b>}
        </div>
      </div>

      {!data.thisWeekCheckin && (
        <button className="card flex w-full items-center gap-3 border-o/40 bg-gradient-to-r from-o/15 to-transparent text-left" onClick={() => go("checkin")}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-o/20 text-o">
            <IClipboard size={20} />
          </span>
          <div className="flex-1">
            <b>Haftalık check-in zamanı</b>
            <div className="text-xs text-neutral-400">Kilonu, uykunu ve enerjini 30 saniyede bildir.</div>
          </div>
          <IChevR size={18} className="text-o" />
        </button>
      )}

      <button className="card block w-full text-left active:scale-[.99]" onClick={() => go("meals")}>
        <div className="mb-3 flex items-center justify-between">
          <b className="text-[17px]">Bugünkü hedefler</b>
          <IChevR size={18} className="text-neutral-500" />
        </div>
        <div className="flex items-center gap-5">
          <Rings
            size={124}
            stroke={13}
            rings={[
              { v: kcal, max: s.HedefKalori, color: kcal > s.HedefKalori * 1.05 ? "#ff8a3d" : "#34d27b" },
              { v: protein, max: s.HedefProtein, color: "#f472b6" },
              { v: water, max: wg, color: "#38bdf8" },
            ]}
          />
          <div className="flex-1 space-y-2.5">
            <Legend color="text-g" label="Kalori" v={`${Math.round(kcal)}`} max={`${s.HedefKalori} kcal`} />
            <Legend color="text-pink-400" label="Protein" v={`${Math.round(protein)}`} max={`${s.HedefProtein} g`} />
            <Legend color="text-sky-400" label="Su" v={water.toFixed(1).replace(".0", "")} max={`${wg} L`} />
          </div>
        </div>
      </button>

      <div className="card">
        <div className="mb-1 flex items-center justify-between">
          <b className="text-[17px]">Bugünün antrenmanı</b>
          {todays.length > 0 && <span className={`text-sm font-bold tabular-nums ${done === todays.length ? "text-g" : "text-neutral-400"}`}>{done}/{todays.length}</span>}
        </div>
        {todays.length === 0 ? (
          <div className="flex items-center gap-3 py-2 text-sm text-neutral-400">
            <span className="text-3xl">😴</span> Bugün dinlenme günü. Toparlanmak da antrenmanın parçası!
          </div>
        ) : (
          <>
            <div className="mb-3 text-xs text-neutral-500">
              {todays.length} hareket · {todays.reduce((a, p) => a + p.Set, 0)} set · ~{Math.max(10, Math.round(todays.reduce((a, p) => a + p.Set * (45 + p.Dinlenme), 0) / 60 / 5) * 5)} dk
            </div>
            <Bar v={done} max={todays.length} h="h-1.5" />
            <ul className="mt-3 space-y-2">
              {todays.slice(0, 4).map((p) => {
                const ok = data.workoutLogs.some((l) => l.HareketID === p.ID && l.Tamamlandi);
                return (
                  <li key={p.ID} className="flex items-center gap-2.5 text-sm">
                    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] ${ok ? "bg-g text-black" : "border border-neutral-600"}`}>{ok ? "✓" : ""}</span>
                    <span className={`flex-1 truncate ${ok ? "text-neutral-500 line-through" : ""}`}>{p.HareketAdi}</span>
                    <span className="text-xs tabular-nums text-neutral-500">
                      {p.Set}×{p.Tekrar}
                    </span>
                  </li>
                );
              })}
              {todays.length > 4 && <li className="pl-7 text-xs text-neutral-500">+{todays.length - 4} hareket daha</li>}
            </ul>
            <button className={`mt-4 w-full rounded-2xl py-3 font-bold transition active:scale-[.98] ${done === todays.length ? "bg-g/15 text-g" : "bg-g text-black"}`} onClick={() => go("training")}>
              {done === todays.length ? "Tamamlandı 🎉 Detayları gör" : done ? "Antrenmana devam et" : "Antrenmana başla"}
            </button>
          </>
        )}
      </div>

      <button className="card flex w-full items-center gap-3 text-left active:scale-[.99]" onClick={() => go("booking")}>
        {next ? (
          <div className="w-14 shrink-0 overflow-hidden rounded-xl bg-neutral-800 text-center">
            <div className="bg-o py-0.5 text-[10px] font-bold uppercase text-black">{MON[Number(next.Tarih.slice(5, 7)) - 1]}</div>
            <div className="py-1 text-xl font-black">{Number(next.Tarih.slice(8))}</div>
          </div>
        ) : (
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-neutral-800 text-neutral-400">
            <ICalendar />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-xs text-neutral-500">Sıradaki ders</div>
          {next ? (
            <>
              <b className="block text-[17px]">
                {prettyDay(next.Tarih)} · {next.Saat}
              </b>
              <span className={`text-xs ${next.Durum === "Onayli" ? "text-g" : "text-amber-300"}`}>{next.Durum === "Onayli" ? "✓ Onaylandı" : "⏳ Onay bekleniyor"}</span>
            </>
          ) : (
            <b className="block">Randevu al</b>
          )}
          <div className={`text-xs ${s.KalanDers <= 2 ? "text-o" : "text-neutral-500"}`}>
            Pakette {s.KalanDers}/{s.ToplamDers} ders kaldı
          </div>
        </div>
        <IChevR size={18} className="text-neutral-500" />
      </button>
    </>
  );
}

function hello() {
  const h = new Date().getHours();
  return h < 5 ? "İyi geceler" : h < 12 ? "Günaydın" : h < 18 ? "Selam" : "İyi akşamlar";
}

function Legend({ color, label, v, max }: { color: string; label: string; v: string; max: string }) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="tabular-nums">
        <b className={`text-lg ${color}`}>{v}</b>
        <span className="text-xs text-neutral-500"> / {max}</span>
      </div>
    </div>
  );
}
