"use client";
import { useEffect, useRef, useState } from "react";
import { setSession } from "@/lib/api";
import { dayName, longToday, nowHm, prettyDay, today } from "@/lib/date";
import type { StudentDashboard } from "@/lib/types";
import { Bar, BottomNav, ErrorBox, Loading, Ring, useCached } from "../ui";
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

export default function StudentApp() {
  const [date, setDate] = useState(today());
  const { data, setData, error, reload } = useCached<StudentDashboard>("student.dashboard", { date }, true);
  const [tab, setTab] = useState<Tab>("home");
  const latest = useRef(data);
  latest.current = data;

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
      <Loading />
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
      <div className="p-4">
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
          ["home", "🏠", "Bugün"],
          ["meals", "🥗", "Beslenme"],
          ["training", "🏋️", "Antrenman"],
          ["booking", "📅", "Randevu"],
          ["checkin", "📋", "Check-in", pending],
        ]}
      />
    </div>
  );
}

function Home({ ctx, go }: { ctx: Ctx; go: (t: Tab) => void }) {
  const { data } = ctx;
  const s = data.student;
  const t = today();
  const isToday = data.date === t;
  const todays = data.program.filter((p) => p.Gun === dayName(t));
  const done = todays.filter((p) => data.workoutLogs.some((l) => l.HareketID === p.ID && l.Tamamlandi)).length;
  const food = data.meals.filter((m) => m.OgunTipi !== "Su");
  const kcal = food.reduce((a, m) => a + m.Kalori, 0);
  const protein = food.reduce((a, m) => a + m.Protein, 0);
  const water = Math.max(0, data.meals.reduce((a, m) => a + m.SuLitre, 0));
  const wg = waterGoal(s.GuncelKilo);
  const now = nowHm();
  const next = data.appointments.find((a) => (a.Durum === "Onayli" || a.Durum === "Bekliyor") && (a.Tarih > t || (a.Tarih === t && a.Saat >= now)));

  return (
    <>
      <div className="mb-4 flex items-start justify-between">
        <div>
          <div className="text-xs text-neutral-400">{longToday()}</div>
          <h1 className="text-2xl font-extrabold">Selam {s.AdSoyad.split(" ")[0]} 💪</h1>
          <span className="chip chip-on mt-1 inline-block text-xs">{s.Hedef}</span>
        </div>
        <button className="text-xs text-neutral-500 underline" onClick={() => confirm("Çıkış yapılsın mı?") && setSession(null)}>
          Çıkış
        </button>
      </div>

      {!data.thisWeekCheckin && (
        <button className="card flex w-full items-center justify-between border-o/50 bg-o/5 text-left" onClick={() => go("checkin")}>
          <div>
            <b className="text-o">📋 Haftalık check-in zamanı</b>
            <div className="text-xs text-neutral-400">Kilonu, uykunu ve enerjini antrenörüne bildir.</div>
          </div>
          <span className="text-o">›</span>
        </button>
      )}

      <button className="card block w-full text-left" onClick={() => go("training")}>
        <div className="mb-2 flex items-center justify-between">
          <b>🏋️ Bugünün antrenmanı</b>
          {todays.length > 0 && (
            <span className={`text-sm font-bold ${done === todays.length ? "text-g" : "text-neutral-300"}`}>
              {done}/{todays.length}
            </span>
          )}
        </div>
        {todays.length === 0 ? (
          <div className="text-sm text-neutral-400">😴 Bugün dinlenme günü. Toparlanmak da antrenmanın parçası!</div>
        ) : (
          <>
            <Bar v={done} max={todays.length} />
            <ul className="mt-3 space-y-1 text-sm">
              {todays.slice(0, 5).map((p) => {
                const ok = data.workoutLogs.some((l) => l.HareketID === p.ID && l.Tamamlandi);
                return (
                  <li key={p.ID} className={`flex justify-between ${ok ? "text-neutral-500 line-through" : ""}`}>
                    <span>
                      {ok ? "✅" : "▫️"} {p.HareketAdi}
                    </span>
                    <span className="text-xs text-neutral-400">
                      {p.Set}×{p.Tekrar}
                    </span>
                  </li>
                );
              })}
              {todays.length > 5 && <li className="text-xs text-neutral-500">+{todays.length - 5} hareket daha</li>}
            </ul>
            <div className="mt-3 text-right text-sm text-g">{done === todays.length ? "Harika, tamamlandı! 🎉" : "Antrenmana başla ›"}</div>
          </>
        )}
      </button>

      {isToday && (
        <button className="card block w-full text-left" onClick={() => go("meals")}>
          <b className="mb-3 block">🥗 Bugünkü beslenme</b>
          <div className="flex items-center gap-4">
            <Ring v={kcal} max={s.HedefKalori} color={kcal > s.HedefKalori * 1.05 ? "#ff8a3d" : "#34d27b"} size={96}>
              <div className="text-lg font-black">{Math.round(kcal)}</div>
              <div className="text-[10px] text-neutral-400">/ {s.HedefKalori} kcal</div>
            </Ring>
            <div className="flex-1 space-y-3 text-sm">
              <div>
                <div className="mb-1 flex justify-between">
                  <span>Protein</span>
                  <span className="text-neutral-400">
                    {Math.round(protein)} / {s.HedefProtein} g
                  </span>
                </div>
                <Bar v={protein} max={s.HedefProtein} color="#f472b6" />
              </div>
              <div>
                <div className="mb-1 flex justify-between">
                  <span>Su</span>
                  <span className="text-neutral-400">
                    {water.toFixed(2)} / {wg} L
                  </span>
                </div>
                <Bar v={water} max={wg} color="#38bdf8" />
              </div>
            </div>
          </div>
        </button>
      )}

      <button className="card block w-full text-left" onClick={() => go("booking")}>
        <div className="flex items-center justify-between">
          <b>📅 Yaklaşan randevu</b>
          <span className={`text-xs ${s.KalanDers <= 2 ? "text-o" : "text-neutral-400"}`}>
            {s.KalanDers}/{s.ToplamDers} ders kaldı
          </span>
        </div>
        {next ? (
          <div className="mt-2 flex items-center justify-between">
            <div>
              <div className="text-lg font-bold">
                {prettyDay(next.Tarih)} · {next.Saat}
              </div>
              <div className={`text-xs ${next.Durum === "Onayli" ? "text-g" : "text-amber-300"}`}>{next.Durum === "Onayli" ? "✓ Onaylandı" : "⏳ Antrenör onayı bekleniyor"}</div>
            </div>
          </div>
        ) : (
          <div className="mt-2 text-sm text-neutral-400">Planlanmış ders yok. Randevu al ›</div>
        )}
      </button>
    </>
  );
}
