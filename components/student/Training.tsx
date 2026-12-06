"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { SHORT, WEEK, dayName, today } from "@/lib/date";
import type { ProgramItem, WorkoutLog } from "@/lib/types";
import { Bar, Empty, run } from "../ui";
import type { Ctx } from "./StudentApp";

export default function Training({ ctx }: { ctx: Ctx }) {
  const { data, setData } = ctx;
  const t = today();
  const todayName = dayName(t);
  const [day, setDay] = useState(todayName);
  const [timer, setTimer] = useState<{ end: number; total: number } | null>(null);
  const isToday = day === todayName && data.date === t;
  const list = data.program.filter((p) => p.Gun === day);
  const logOf = (p: ProgramItem) => data.workoutLogs.find((l) => l.HareketID === p.ID);
  const done = list.filter((p) => logOf(p)?.Tamamlandi).length;

  // Günlük kayıtlar her zaman bugüne ait olsun
  useEffect(() => {
    if (data.date !== t) ctx.setDate(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(p: ProgramItem, patch: Partial<WorkoutLog>) {
    const cur = logOf(p);
    const next: WorkoutLog = { Tarih: t, OgrenciID: data.student.ID, HareketID: p.ID!, HareketAdi: p.HareketAdi, Tamamlandi: cur?.Tamamlandi ?? 0, Agirlik: cur?.Agirlik ?? "", Zaman: new Date().toISOString(), ...patch };
    setData({ ...data, workoutLogs: [...data.workoutLogs.filter((l) => l.HareketID !== p.ID), next] });
    const r = await run(() => api("student.logExercise", { Tarih: t, HareketID: p.ID, Tamamlandi: !!next.Tamamlandi, Agirlik: next.Agirlik }));
    if (!r) ctx.reload();
  }

  return (
    <>
      <h1 className="mb-3 text-2xl font-extrabold">Antrenman</h1>
      <div className="mb-3 grid grid-cols-7 gap-1">
        {WEEK.map((g) => {
          const n = data.program.filter((p) => p.Gun === g).length;
          return (
            <button key={g} onClick={() => setDay(g)} className={`relative rounded-xl border py-2 text-center text-xs ${day === g ? "border-g bg-g/15 text-g" : "border-neutral-800 text-neutral-400"}`}>
              {SHORT[g]}
              <div className="mt-0.5 text-[10px]">{n ? `${n}` : "–"}</div>
              {g === todayName && <span className="absolute -top-1 right-1 h-2 w-2 rounded-full bg-o" />}
            </button>
          );
        })}
      </div>

      {list.length > 0 && (
        <div className="card">
          <div className="mb-1 flex justify-between text-sm">
            <b>{isToday ? "Bugün" : day}</b>
            <span className="text-neutral-400">{isToday ? `${done}/${list.length} tamamlandı` : `${list.length} hareket`}</span>
          </div>
          {isToday && <Bar v={done} max={list.length} />}
          {isToday && done === list.length && <div className="mt-2 text-center text-sm font-bold text-g">🎉 Antrenmanı bitirdin, eline sağlık!</div>}
          {!isToday && <div className="text-xs text-neutral-500">Önizleme. Kayıtları o gün girebilirsin.</div>}
        </div>
      )}

      {list.length === 0 && <Empty icon="😴" text={`${day} için program yok — dinlenme günü.`} />}
      {data.program.length === 0 && <p className="text-center text-xs text-neutral-500">Antrenörün henüz program yazmadı.</p>}

      {list.map((p, i) => {
        const log = logOf(p);
        const ok = !!log?.Tamamlandi;
        return (
          <div key={p.ID} className={`card p-3 transition ${ok ? "border-g/40 bg-g/5" : ""}`}>
            <div className="flex items-start gap-3">
              {isToday ? (
                <button
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 text-lg ${ok ? "border-g bg-g text-black" : "border-neutral-600"}`}
                  onClick={() => {
                    save(p, { Tamamlandi: ok ? 0 : 1 });
                    if (!ok && p.Dinlenme > 0 && i < list.length - 1) setTimer({ end: Date.now() + p.Dinlenme * 1000, total: p.Dinlenme });
                  }}
                  aria-label={ok ? "Tamamlanmadı olarak işaretle" : "Tamamlandı olarak işaretle"}
                >
                  {ok ? "✓" : ""}
                </button>
              ) : (
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-neutral-800 text-sm text-neutral-400">{i + 1}</span>
              )}
              <div className="min-w-0 flex-1">
                <b className={ok ? "text-neutral-400 line-through" : ""}>{p.HareketAdi}</b>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-neutral-300">
                  <span>
                    <b>{p.Set}</b> set × <b>{p.Tekrar}</b>
                  </span>
                  {p.Dinlenme > 0 && <span className="text-neutral-500">⏱ {p.Dinlenme} sn dinlenme</span>}
                </div>
                {p.Not && <div className="mt-1.5 rounded-lg bg-neutral-800/70 px-2 py-1 text-xs text-amber-200">💬 {p.Not}</div>}
                {isToday && <WeightInput value={log?.Agirlik ?? ""} onSave={(v) => save(p, { Agirlik: v })} />}
              </div>
            </div>
          </div>
        );
      })}

      {timer && <RestTimer timer={timer} onClose={() => setTimer(null)} />}
    </>
  );
}

function WeightInput({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => {
    setV(value);
  }, [value]);
  return (
    <input
      className="inp mt-2 p-2 font-mono text-sm"
      placeholder="Kaldırdığın ağırlık (ör. 60kg x 10)"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() !== value && onSave(v.trim())}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

function RestTimer({ timer, onClose }: { timer: { end: number; total: number }; onClose: () => void }) {
  const [, tick] = useState(0);
  const left = Math.max(0, Math.ceil((timer.end - Date.now()) / 1000));
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (left === 0) {
      navigator.vibrate?.([200, 100, 200]);
      const id = setTimeout(onClose, 2500);
      return () => clearTimeout(id);
    }
  }, [left, onClose]);
  return (
    <div style={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))" }} className="fixed inset-x-0 z-20 mx-auto max-w-2xl px-4">
      <div className="flex items-center gap-3 rounded-2xl border border-neutral-700 bg-neutral-900 p-3 shadow-2xl">
        <div className="text-2xl">{left ? "⏱" : "🔔"}</div>
        <div className="flex-1">
          <div className="text-sm font-bold">{left ? `Dinlenme: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Sıradaki harekete geç!"}</div>
          <Bar v={timer.total - left} max={timer.total} color="#ff8a3d" />
        </div>
        <button className="btn px-3 text-sm" onClick={onClose}>
          Geç
        </button>
      </div>
    </div>
  );
}
