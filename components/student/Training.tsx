"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { SHORT, WEEK, dayName, prettyDay, today } from "@/lib/date";
import type { ProgramItem, WorkoutLog } from "@/lib/types";
import { Empty, Ring, run } from "../ui";
import { ICheck, IClock, IPlus } from "../icons";
import type { Ctx } from "./StudentApp";

/** Bir hareketin set kayıtları. Sunucuda okunabilir metin olarak saklanır: "60kg×10 ✓ · 60kg×8 ✓ · 55kg×-" */
type SetRow = { kg: string; reps: string; done: boolean };
const SEP = " · ";
export function formatSets(rows: SetRow[]) {
  return rows.map((r) => `${r.kg || "-"}kg×${r.reps || "-"}${r.done ? " ✓" : ""}`).join(SEP);
}
export function parseSets(s: string): SetRow[] | null {
  if (!s) return [];
  const parts = s.split(SEP);
  const out: SetRow[] = [];
  for (const p of parts) {
    const m = /^(\S*?)kg×(\S*?)( ✓)?$/.exec(p.trim());
    if (!m) return null; // eski serbest metin kaydı
    out.push({ kg: m[1] === "-" ? "" : m[1], reps: m[2] === "-" ? "" : m[2], done: !!m[3] });
  }
  return out;
}
const firstNum = (t: string) => (/\d+/.exec(t) || [""])[0];

export default function Training({ ctx }: { ctx: Ctx }) {
  const { data } = ctx;
  const t = today();
  const todayName = dayName(t);
  const [day, setDay] = useState(todayName);
  const [timer, setTimer] = useState<{ end: number; total: number } | null>(null);
  const isToday = day === todayName && data.date === t;
  const list = data.program.filter((p) => p.Gun === day);
  const logOf = (p: ProgramItem) => data.workoutLogs.find((l) => l.HareketID === p.ID);
  const done = list.filter((p) => logOf(p)?.Tamamlandi).length;
  const totalSets = list.reduce((a, p) => a + Math.max(1, p.Set), 0);
  const doneSets = isToday
    ? list.reduce((a, p) => {
        const l = logOf(p);
        const rows = parseSets(l?.Agirlik || "");
        // Eski serbest metin kayıtlarında set bilgisi yok: hareket tamamlandıysa tüm setler sayılır
        return a + (rows && rows.length ? rows.filter((r) => r.done).length : l?.Tamamlandi ? Math.max(1, p.Set) : 0);
      }, 0)
    : 0;
  const minutes = Math.max(10, Math.round(list.reduce((a, p) => a + p.Set * (45 + p.Dinlenme), 0) / 60 / 5) * 5);

  // Günlük kayıtlar her zaman bugüne ait olsun
  useEffect(() => {
    if (data.date !== t) ctx.setDate(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(p: ProgramItem, patch: Partial<WorkoutLog>) {
    const cur = logOf(p);
    const next: WorkoutLog = { Tarih: t, OgrenciID: data.student.ID, HareketID: p.ID!, HareketAdi: p.HareketAdi, Tamamlandi: cur?.Tamamlandi ?? 0, Agirlik: cur?.Agirlik ?? "", Zaman: new Date().toISOString(), ...patch };
    ctx.update((d) => ({ ...d, workoutLogs: [...d.workoutLogs.filter((l) => l.HareketID !== p.ID), next] }));
    const r = await run(() => api("student.logExercise", { Tarih: t, HareketID: p.ID, Tamamlandi: !!next.Tamamlandi, Agirlik: next.Agirlik }));
    if (!r) ctx.reload();
  }

  return (
    <>
      <h1 className="h-title mb-3">Antrenman</h1>
      <div className="mb-3 grid grid-cols-7 gap-1">
        {WEEK.map((g) => {
          const n = data.program.filter((p) => p.Gun === g).length;
          const sel = day === g;
          return (
            <button key={g} onClick={() => setDay(g)} className={`relative flex flex-col items-center rounded-2xl py-2 transition ${sel ? "bg-g text-black" : "bg-neutral-900 text-neutral-300"}`}>
              <span className={`text-[11px] font-semibold ${sel ? "text-black/70" : g === todayName ? "text-g" : "text-neutral-500"}`}>{SHORT[g]}</span>
              <span className="text-sm font-bold">{n || "–"}</span>
              {g === todayName && !sel && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-g" />}
            </button>
          );
        })}
      </div>

      {list.length > 0 && (
        <div className="card flex items-center gap-4">
          <Ring v={isToday ? doneSets : 0} max={totalSets} color="#34d27b" size={72} stroke={8}>
            <div className="text-lg font-black tabular-nums">{isToday ? `${Math.round((doneSets / totalSets) * 100)}%` : list.length}</div>
            {!isToday && <div className="text-[9px] text-neutral-500">hareket</div>}
          </Ring>
          <div className="flex-1">
            <b className="text-[17px]">{isToday ? "Bugünün antrenmanı" : day}</b>
            <div className="mt-0.5 text-sm text-neutral-400">
              {list.length} hareket · {totalSets} set · ~{minutes} dk
            </div>
            {isToday ? (
              <div className={`mt-1 text-sm font-semibold ${done === list.length ? "text-g" : "text-neutral-300"}`}>
                {done === list.length ? "🎉 Bitirdin, eline sağlık!" : `${doneSets}/${totalSets} set tamamlandı`}
              </div>
            ) : (
              <div className="mt-1 text-xs text-neutral-500">Önizleme · kayıtları o gün girebilirsin</div>
            )}
          </div>
        </div>
      )}

      {list.length === 0 && <Empty icon="😴" text={`${day} için program yok — dinlenme günü.`} />}
      {data.program.length === 0 && <p className="text-center text-xs text-neutral-500">Antrenörün henüz program yazmadı.</p>}

      {list.map((p, i) => (
        <Exercise
          key={p.ID}
          p={p}
          index={i}
          log={logOf(p)}
          last={data.lastLogs?.[p.ID!]}
          isToday={isToday}
          onSave={(patch) => save(p, patch)}
          onRest={() => p.Dinlenme > 0 && setTimer({ end: Date.now() + p.Dinlenme * 1000, total: p.Dinlenme })}
        />
      ))}

      {timer && <RestTimer timer={timer} setTimer={setTimer} />}
    </>
  );
}

function Exercise({
  p,
  index,
  log,
  last,
  isToday,
  onSave,
  onRest,
}: {
  p: ProgramItem;
  index: number;
  log?: WorkoutLog;
  last?: { Tarih: string; Agirlik: string };
  isToday: boolean;
  onSave: (patch: Partial<WorkoutLog>) => void;
  onRest: () => void;
}) {
  const planned = Math.max(1, p.Set);
  const fromLog = () => {
    const parsed = parseSets(log?.Agirlik || "");
    const rows = parsed && parsed.length ? parsed : [];
    while (rows.length < planned) rows.push({ kg: "", reps: "", done: !!log?.Tamamlandi && !parsed?.length });
    return rows;
  };
  const [rows, setRows] = useState<SetRow[]>(fromLog);
  const logKey = `${log?.Agirlik}|${log?.Tamamlandi}`;
  useEffect(() => setRows(fromLog()), [logKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const legacy = log?.Agirlik && parseSets(log.Agirlik) === null ? log.Agirlik : "";
  const prev = parseSets(last?.Agirlik || "");
  const prevText = last?.Agirlik && !prev ? last.Agirlik : "";
  const ok = !!log?.Tamamlandi;
  const allDone = rows.every((r) => r.done);

  const commit = (next: SetRow[]) => {
    setRows(next);
    const agirlik = formatSets(next);
    const tam = next.every((r) => r.done) ? 1 : 0;
    if (agirlik !== (log?.Agirlik || "") || tam !== (log?.Tamamlandi || 0)) onSave({ Agirlik: agirlik, Tamamlandi: tam });
  };
  // Boş bırakılan değerleri önceki set / geçen sefer / plan ile doldur (Hevy/Strong gibi)
  const filled = (r: SetRow, i: number, list: SetRow[]): SetRow => ({
    ...r,
    kg: r.kg || list[i - 1]?.kg || prev?.[i]?.kg || "",
    reps: r.reps || prev?.[i]?.reps || firstNum(p.Tekrar) || list[i - 1]?.reps || "",
  });
  const toggle = (i: number) => {
    const next = rows.map((r, j) => (j === i ? (r.done ? { ...r, done: false } : { ...filled(r, j, rows), done: true }) : r));
    navigator.vibrate?.(15);
    commit(next);
    if (!rows[i].done && !next.every((r) => r.done)) onRest();
  };
  const toggleAll = () => {
    const target = !allDone;
    const next: SetRow[] = [];
    rows.forEach((r, j) => next.push(target ? { ...filled(r, j, next), done: true } : { ...r, done: false }));
    commit(next);
  };

  return (
    <div className={`card p-0 transition ${ok ? "border-g/30" : ""}`}>
      <div className="flex items-start gap-3 p-3 pb-2">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${ok ? "bg-g text-black" : "bg-neutral-800 text-neutral-300"}`}>{ok ? <ICheck size={16} /> : index + 1}</span>
        <div className="min-w-0 flex-1">
          <b className="block leading-tight">{p.HareketAdi}</b>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-neutral-400">
            <span>
              {p.Set} set × {p.Tekrar}
            </span>
            {p.Dinlenme > 0 && (
              <span className="flex items-center gap-1">
                <IClock size={12} /> {p.Dinlenme} sn
              </span>
            )}
          </div>
        </div>
        {isToday && (
          <button className={`rounded-full px-3 py-1.5 text-xs font-semibold ${allDone ? "bg-g/15 text-g" : "bg-neutral-800 text-neutral-300"}`} onClick={toggleAll}>
            {allDone ? "Tamamlandı" : "Hepsi ✓"}
          </button>
        )}
      </div>
      {p.Not && <div className="mx-3 mb-2 rounded-xl bg-amber-300/10 px-3 py-2 text-xs text-amber-200">💬 {p.Not}</div>}
      {last && (prevText || (prev && prev.length > 0)) && (
        <div className="mx-3 mb-2 text-[11px] text-neutral-500">
          Geçen sefer ({prettyDay(last.Tarih, false)}): {prevText || prev!.filter((r) => r.kg || r.reps).map((r) => `${r.kg || "–"}×${r.reps || "–"}`).join(", ")}
        </div>
      )}

      {isToday ? (
        <div className="px-2 pb-2">
          <div className="grid grid-cols-[2rem_1fr_1fr_1fr_2.75rem] items-center gap-1.5 px-1 pb-1 text-center text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
            <span>Set</span>
            <span>Önceki</span>
            <span>Kg</span>
            <span>Tekrar</span>
            <span>✓</span>
          </div>
          {rows.map((r, i) => (
            <div key={i} className={`grid grid-cols-[2rem_1fr_1fr_1fr_2.75rem] items-center gap-1.5 rounded-xl px-1 py-1 transition ${r.done ? "bg-g/10" : ""}`}>
              <span className="text-center text-sm font-bold text-neutral-400">{i + 1}</span>
              <span className="truncate text-center text-xs tabular-nums text-neutral-500">{prev?.[i] && (prev[i].kg || prev[i].reps) ? `${prev[i].kg || "–"}×${prev[i].reps || "–"}` : "—"}</span>
              <SetInput value={r.kg} placeholder={rows[i - 1]?.kg || prev?.[i]?.kg || "kg"} onCommit={(v) => commit(rows.map((x, j) => (j === i ? { ...x, kg: v } : x)))} done={r.done} />
              <SetInput value={r.reps} placeholder={prev?.[i]?.reps || firstNum(p.Tekrar) || "–"} onCommit={(v) => commit(rows.map((x, j) => (j === i ? { ...x, reps: v } : x)))} done={r.done} />
              <button
                className={`mx-auto grid h-9 w-9 place-items-center rounded-xl transition active:scale-90 ${r.done ? "pop bg-g text-black" : "bg-neutral-800 text-neutral-500"}`}
                onClick={() => toggle(i)}
                aria-label={`Set ${i + 1} ${r.done ? "tamamlanmadı" : "tamamlandı"}`}
              >
                <ICheck size={16} />
              </button>
            </div>
          ))}
          <div className="mt-1 flex items-center justify-between px-1">
            <button className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-g active:bg-neutral-800" onClick={() => commit([...rows, { kg: rows[rows.length - 1]?.kg || "", reps: "", done: false }])}>
              <IPlus size={14} /> Set ekle
            </button>
            {rows.length > planned && (
              <button className="rounded-lg px-2 py-1.5 text-xs text-neutral-500 active:bg-neutral-800" onClick={() => commit(rows.slice(0, -1))}>
                Son seti sil
              </button>
            )}
          </div>
          {legacy && <div className="px-1 pt-1 text-[11px] text-neutral-500">Not: {legacy}</div>}
        </div>
      ) : (
        <div className="h-1" />
      )}
    </div>
  );
}

function SetInput({ value, placeholder, onCommit, done }: { value: string; placeholder: string; onCommit: (v: string) => void; done: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      className={`w-full rounded-lg py-2 text-center text-[15px] font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-neutral-600 focus:ring-1 focus:ring-g/60 ${done ? "bg-transparent" : "bg-neutral-800"}`}
      inputMode="decimal"
      placeholder={placeholder}
      value={v}
      onChange={(e) => setV(e.target.value.replace(",", ".").replace(/[^\d.]/g, "").slice(0, 6))}
      onBlur={() => v !== value && onCommit(v)}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

function RestTimer({ timer, setTimer }: { timer: { end: number; total: number }; setTimer: (t: { end: number; total: number } | null) => void }) {
  const [, tick] = useState(0);
  const left = Math.max(0, Math.ceil((timer.end - Date.now()) / 1000));
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (left === 0) {
      navigator.vibrate?.([200, 100, 200]);
      const id = setTimeout(() => setTimer(null), 2500);
      return () => clearTimeout(id);
    }
  }, [left, setTimer]);
  const adj = (n: number) => setTimer({ end: Math.max(Date.now(), timer.end + n * 1000), total: Math.max(1, timer.total + n) });
  return (
    <div style={{ bottom: "calc(4.25rem + env(safe-area-inset-bottom))" }} className="sheet-up fixed inset-x-0 z-20 mx-auto max-w-2xl px-3">
      <div className="flex items-center gap-3 rounded-[22px] border border-white/10 bg-neutral-900/95 p-3 shadow-2xl shadow-black backdrop-blur-xl">
        <Ring v={timer.total - left} max={timer.total} color={left ? "#ff8a3d" : "#34d27b"} size={52} stroke={5}>
          <span className="text-xs font-bold tabular-nums">{left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "✓"}</span>
        </Ring>
        <div className="flex-1">
          <div className="text-sm font-bold">{left ? "Dinlenme" : "Sıradaki sete geç!"}</div>
          <div className="text-xs text-neutral-500">{left ? "Nefesini topla" : "Hadi 💪"}</div>
        </div>
        <button className="rounded-full bg-neutral-800 px-2.5 py-1.5 text-xs font-semibold tabular-nums" onClick={() => adj(-15)}>
          −15
        </button>
        <button className="rounded-full bg-neutral-800 px-2.5 py-1.5 text-xs font-semibold tabular-nums" onClick={() => adj(15)}>
          +15
        </button>
        <button className="rounded-full bg-o px-3 py-1.5 text-xs font-bold text-black" onClick={() => setTimer(null)}>
          Geç
        </button>
      </div>
    </div>
  );
}
