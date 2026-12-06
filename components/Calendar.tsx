"use client";
// iPhone Takvim uygulamasından esinlenen ay görünümü ve saat seçiciler
import { useEffect, useRef, useState } from "react";
import { today as todayFn, toDay } from "@/lib/date";
import { IChevL, IChevR } from "./icons";

const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const WD = ["PZT", "SAL", "ÇAR", "PER", "CUM", "CMT", "PAZ"];

const ym = (day: string) => day.slice(0, 7);
function shiftMonth(m: string, n: number) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 1 + n, 1, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function monthGrid(m: string) {
  const [y, mo] = m.split("-").map(Number);
  const first = new Date(y, mo - 1, 1, 12);
  const lead = (first.getDay() + 6) % 7; // Pazartesi başlangıçlı
  const days = new Date(y, mo, 0).getDate();
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let i = 1; i <= days; i++) cells.push(toDay(new Date(y, mo - 1, i, 12)));
  while (cells.length % 7) cells.push(null);
  return cells;
}

export type Dot = "g" | "o" | "s" | "n"; // yeşil, turuncu, mavi, gri

export function MonthCalendar({
  value,
  onChange,
  enabled,
  dots,
  minMonth,
  maxMonth,
}: {
  value: string;
  onChange: (d: string) => void;
  /** false dönen günler seçilemez (soluk görünür) */
  enabled?: (d: string) => boolean;
  /** Günün altında gösterilecek noktalar */
  dots?: (d: string) => Dot[];
  minMonth?: string;
  maxMonth?: string;
}) {
  const t = todayFn();
  const [month, setMonth] = useState(ym(value || t));
  useEffect(() => {
    if (value) setMonth(ym(value));
  }, [value]);
  const canPrev = !minMonth || shiftMonth(month, -1) >= minMonth;
  const canNext = !maxMonth || shiftMonth(month, 1) <= maxMonth;
  const go = (n: number) => (n < 0 ? canPrev : canNext) && setMonth(shiftMonth(month, n));

  // Sağa/sola kaydırarak ay değiştir
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [y, mo] = month.split("-").map(Number);

  return (
    <div
      className="select-none"
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const s = touch.current;
        touch.current = null;
        if (!s) return;
        const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
      }}
    >
      <div className="mb-2 flex items-center justify-between">
        <div className="text-lg font-bold">
          {MONTHS[mo - 1]} <span className="text-g">{y}</span>
        </div>
        <div className="flex items-center gap-1">
          {month !== ym(t) && (
            <button className="mr-1 rounded-full px-2.5 py-1 text-xs font-semibold text-g active:bg-neutral-800" onClick={() => setMonth(ym(t))}>
              Bugün
            </button>
          )}
          <button className="grid h-8 w-8 place-items-center rounded-full text-g active:bg-neutral-800 disabled:text-neutral-700" disabled={!canPrev} onClick={() => go(-1)} aria-label="Önceki ay">
            <IChevL size={20} />
          </button>
          <button className="grid h-8 w-8 place-items-center rounded-full text-g active:bg-neutral-800 disabled:text-neutral-700" disabled={!canNext} onClick={() => go(1)} aria-label="Sonraki ay">
            <IChevR size={20} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 border-b border-neutral-800 pb-1.5 text-center text-[10px] font-semibold tracking-wide text-neutral-500">
        {WD.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 pt-1.5">
        {monthGrid(month).map((d, i) => {
          if (!d) return <div key={i} className="h-11" />;
          const on = enabled ? enabled(d) : true;
          const sel = d === value;
          const isT = d === t;
          const ds = dots?.(d) ?? [];
          return (
            <button key={d} disabled={!on} onClick={() => onChange(d)} className="flex h-11 flex-col items-center justify-start" aria-label={d} aria-pressed={sel}>
              <span
                className={`grid h-8 w-8 place-items-center rounded-full text-[15px] transition ${
                  sel ? (isT ? "bg-g font-bold text-black" : "bg-white font-bold text-black") : isT ? "font-bold text-g" : on ? "text-neutral-100" : "text-neutral-700"
                }`}
              >
                {Number(d.slice(8))}
              </span>
              <span className="mt-0.5 flex h-1.5 gap-0.5">
                {ds.slice(0, 3).map((c, j) => (
                  <span key={j} className={`h-1.5 w-1.5 rounded-full ${{ g: "bg-g", o: "bg-o", s: "bg-sky-400", n: "bg-neutral-500" }[c]}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Boş saatleri Sabah / Öğleden sonra / Akşam gruplarıyla gösterir */
export function SlotPicker({ slots, value, onChange }: { slots: string[]; value: string; onChange: (s: string) => void }) {
  const groups: [string, string[]][] = [
    ["Sabah", slots.filter((s) => s < "12:00")],
    ["Öğleden sonra", slots.filter((s) => s >= "12:00" && s < "17:00")],
    ["Akşam", slots.filter((s) => s >= "17:00")],
  ];
  return (
    <div className="space-y-3">
      {groups
        .filter(([, l]) => l.length)
        .map(([g, l]) => (
          <div key={g}>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{g}</div>
            <div className="grid grid-cols-4 gap-1.5">
              {l.map((h) => (
                <button
                  key={h}
                  onClick={() => onChange(h)}
                  className={`rounded-xl py-2.5 text-sm font-semibold tabular-nums transition active:scale-95 ${value === h ? "bg-g text-black" : "bg-neutral-800 text-neutral-100"}`}
                >
                  {h}
                </button>
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}

const ROW = 40;
/** iOS tarzı kaydırmalı seçim tekerleği */
function Wheel({ items, value, onChange, label, muted }: { items: string[]; value: string; onChange: (v: string) => void; label?: string; muted?: (v: string) => boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const idx = Math.max(0, items.indexOf(value));
  useEffect(() => {
    const el = ref.current;
    if (el && Math.round(el.scrollTop / ROW) !== idx) el.scrollTo({ top: idx * ROW, behavior: "smooth" });
  }, [idx]);
  return (
    <div className="relative flex-1">
      <div
        ref={ref}
        className="no-scrollbar h-[200px] snap-y snap-mandatory overflow-y-scroll overscroll-contain"
        style={{ maskImage: "linear-gradient(transparent, #000 30%, #000 70%, transparent)", WebkitMaskImage: "linear-gradient(transparent, #000 30%, #000 70%, transparent)" }}
        onScroll={(e) => {
          const el = e.currentTarget;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            const i = Math.min(items.length - 1, Math.max(0, Math.round(el.scrollTop / ROW)));
            if (items[i] !== value) onChange(items[i]);
          }, 90);
        }}
      >
        <div style={{ height: ROW * 2 }} />
        {items.map((it, i) => (
          <button
            key={it}
            onClick={() => ref.current?.scrollTo({ top: i * ROW, behavior: "smooth" })}
            style={{ height: ROW }}
            className={`block w-full snap-center text-center text-[22px] tabular-nums transition ${it === value ? "font-semibold text-white" : "text-neutral-500"} ${muted?.(it) ? "line-through opacity-50" : ""}`}
          >
            {it}
          </button>
        ))}
        <div style={{ height: ROW * 2 }} />
      </div>
      {label && <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-neutral-500">{label}</div>}
    </div>
  );
}

const HOURS = Array.from({ length: 18 }, (_, i) => String(i + 6).padStart(2, "0")); // 06–23
const QUARTERS = ["00", "15", "30", "45"];

/** Saat + çeyrek dakika (00/15/30/45) tekerleği; taken: dolu saatler üstü çizili gösterilir */
export function QuarterTimePicker({ value, onChange, taken = [] }: { value: string; onChange: (v: string) => void; taken?: string[] }) {
  const [h, m] = (value || "10:00").split(":");
  const mm = QUARTERS.includes(m) ? m : "00";
  const busy = taken.includes(`${h}:${mm}`);
  return (
    <div>
      <div className="relative flex gap-2 rounded-2xl bg-neutral-800/50 px-6">
        <div className="pointer-events-none absolute inset-x-2 top-1/2 h-10 -translate-y-1/2 rounded-xl bg-neutral-700/50" />
        <Wheel items={HOURS} value={h} onChange={(v) => onChange(`${v}:${mm}`)} label="sa" muted={(v) => QUARTERS.every((q) => taken.includes(`${v}:${q}`))} />
        <div className="grid place-items-center text-2xl font-semibold text-neutral-400">:</div>
        <Wheel items={QUARTERS} value={mm} onChange={(v) => onChange(`${h}:${v}`)} label="dk" muted={(v) => taken.includes(`${h}:${v}`)} />
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        {QUARTERS.map((q) => (
          <button key={q} onClick={() => onChange(`${h}:${q}`)} className={`rounded-lg py-1.5 text-sm font-semibold tabular-nums ${mm === q ? "bg-g text-black" : "bg-neutral-800 text-neutral-300"}`}>
            :{q}
          </button>
        ))}
      </div>
      {busy && <div className="mt-2 text-center text-xs text-o">Bu saatte başka bir randevu var.</div>}
    </div>
  );
}
