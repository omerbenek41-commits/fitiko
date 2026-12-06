"use client";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { EXERCISES } from "@/lib/exercises";
import { SHORT, WEEK, dayName, today } from "@/lib/date";
import type { ProgramItem, WorkoutLog } from "@/lib/types";
import { AsyncButton, Empty, run } from "../ui";

type Row = ProgramItem & { key: string };
let k = 0;
const key = () => "k" + ++k;

/** Haftalık (Pzt–Paz) antrenman programı düzenleyici */
export default function ProgramEditor({ studentId, program, logs, onSaved }: { studentId: string; program: ProgramItem[]; logs: WorkoutLog[]; onSaved: (p: ProgramItem[]) => void }) {
  const [rows, setRows] = useState<Row[]>(() => program.map((p) => ({ ...p, key: key() })));
  const [day, setDay] = useState(dayName(today()));
  const [dirty, setDirty] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);

  const list = rows.filter((r) => r.Gun === day);
  const change = (next: Row[]) => {
    setRows(next);
    setDirty(true);
  };
  const patch = (key: string, p: Partial<Row>) => change(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const move = (key: string, dir: -1 | 1) => {
    const idx = list.findIndex((r) => r.key === key);
    const other = list[idx + dir];
    if (!other) return;
    const a = rows.findIndex((r) => r.key === key), b = rows.findIndex((r) => r.key === other.key);
    const next = [...rows];
    [next[a], next[b]] = [next[b], next[a]];
    change(next);
  };
  const add = () => change([...rows, { key: key(), Gun: day, HareketAdi: "", Set: 3, Tekrar: "10", Dinlenme: 60, Not: "" }]);
  const copyTo = (target: string) => {
    const copies = list.map((r) => ({ ...r, ID: undefined, key: key(), Gun: target }));
    change([...rows.filter((r) => r.Gun !== target), ...copies]);
    setCopyOpen(false);
    setDay(target);
  };

  async function save() {
    const bad = rows.find((r) => !r.HareketAdi.trim());
    if (bad) {
      setDay(bad.Gun);
      if (!confirm("İsimsiz hareketler silinecek. Devam edilsin mi?")) return;
    }
    const ordered = WEEK.flatMap((g) => rows.filter((r) => r.Gun === g && r.HareketAdi.trim()));
    const saved = await run(() => api<ProgramItem[]>("coach.saveProgram", { studentId, items: ordered.map(({ key, ...r }) => r) }), "Program kaydedildi");
    if (saved) {
      setRows(saved.map((p) => ({ ...p, key: key() })));
      setDirty(false);
      onSaved(saved);
    }
  }

  const recent = useMemo(() => [...logs].sort((a, b) => b.Tarih.localeCompare(a.Tarih) || b.Zaman.localeCompare(a.Zaman)).slice(0, 15), [logs]);

  return (
    <div>
      <datalist id="exlist">
        {EXERCISES.map((e) => (
          <option key={e.name} value={e.name} />
        ))}
      </datalist>
      <div className="mb-3 grid grid-cols-7 gap-1">
        {WEEK.map((g) => {
          const n = rows.filter((r) => r.Gun === g).length;
          return (
            <button key={g} onClick={() => setDay(g)} className={`rounded-xl border py-2 text-center text-xs ${day === g ? "border-g bg-g/15 text-g" : "border-neutral-800 text-neutral-400"}`}>
              {SHORT[g]}
              <div className={`mt-0.5 text-[10px] ${n ? "" : "opacity-40"}`}>{n ? `${n} hrk` : "dinl."}</div>
            </button>
          );
        })}
      </div>

      <div className="mb-2 flex items-center justify-between">
        <b>{day}</b>
        {list.length > 0 && (
          <button className="text-xs text-neutral-400 underline" onClick={() => setCopyOpen(!copyOpen)}>
            Başka güne kopyala
          </button>
        )}
      </div>
      {copyOpen && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {WEEK.filter((g) => g !== day).map((g) => (
            <button key={g} className="chip" onClick={() => copyTo(g)}>
              → {g}
            </button>
          ))}
        </div>
      )}

      {list.length === 0 && <Empty icon="😴" text="Bu gün dinlenme günü. Hareket ekleyerek antrenman günü yapabilirsin." />}
      {list.map((r, i) => (
        <div key={r.key} className="card p-3">
          <div className="mb-2 flex gap-2">
            <span className="grid h-10 w-7 shrink-0 place-items-center text-sm font-bold text-neutral-500">{i + 1}</span>
            <input className="inp" list="exlist" placeholder="Hareket adı (ör. Bench press)" value={r.HareketAdi} onChange={(e) => patch(r.key, { HareketAdi: e.target.value })} />
          </div>
          <div className="mb-2 grid grid-cols-3 gap-2 pl-9">
            <label className="text-[11px] text-neutral-500">
              Set
              <input className="inp mt-0.5 p-2 text-center" inputMode="numeric" value={r.Set} onChange={(e) => patch(r.key, { Set: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
            </label>
            <label className="text-[11px] text-neutral-500">
              Tekrar
              <input className="inp mt-0.5 p-2 text-center" value={r.Tekrar} placeholder="8-10" onChange={(e) => patch(r.key, { Tekrar: e.target.value })} />
            </label>
            <label className="text-[11px] text-neutral-500">
              Dinlenme (sn)
              <input className="inp mt-0.5 p-2 text-center" inputMode="numeric" value={r.Dinlenme} onChange={(e) => patch(r.key, { Dinlenme: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
            </label>
          </div>
          <div className="flex gap-2 pl-9">
            <input className="inp p-2 text-sm" placeholder="Antrenör notu (isteğe bağlı)" value={r.Not} onChange={(e) => patch(r.key, { Not: e.target.value })} />
            <button className="btn px-2.5" onClick={() => move(r.key, -1)} disabled={i === 0} aria-label="Yukarı">
              ↑
            </button>
            <button className="btn px-2.5" onClick={() => move(r.key, 1)} disabled={i === list.length - 1} aria-label="Aşağı">
              ↓
            </button>
            <button className="btn px-2.5 text-red-400" onClick={() => change(rows.filter((x) => x.key !== r.key))} aria-label="Sil">
              ✕
            </button>
          </div>
        </div>
      ))}
      <button className="btn mb-3 w-full border-dashed" onClick={add}>
        + {day} için hareket ekle
      </button>

      <div style={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))" }} className={`sticky z-10 transition ${dirty ? "" : "pointer-events-none opacity-0"}`}>
        <AsyncButton className="pri w-full py-3 shadow-xl shadow-black" onClick={save}>
          💾 Programı kaydet
        </AsyncButton>
      </div>

      <h3 className="mb-2 mt-4 text-sm font-bold text-neutral-300">Son antrenman kayıtları</h3>
      {recent.length === 0 ? (
        <Empty icon="📝" text="Öğrenci henüz antrenman kaydı girmedi." />
      ) : (
        <div className="card divide-y divide-neutral-800 p-0">
          {recent.map((l) => (
            <div key={l.Tarih + l.HareketID} className="flex items-center justify-between px-4 py-2 text-sm">
              <div>
                <span className={l.Tamamlandi ? "text-g" : "text-neutral-500"}>{l.Tamamlandi ? "✓" : "○"}</span> {l.HareketAdi}
                <div className="text-xs text-neutral-500">{l.Tarih}</div>
              </div>
              <span className="font-mono text-xs text-neutral-300">{l.Agirlik || "—"}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
