"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { prettyDay } from "@/lib/date";

import { AsyncButton, run } from "../ui";
import { IBolt, IMinus, IMoon, IPlus, IScale } from "../icons";
import { Progress } from "../coach/StudentDetail";
import type { Ctx } from "./StudentApp";

const str = (n?: number) => (n ? String(n) : "");
const SLEEP = [["😫", "Çok kötü"], ["😕", "Kötü"], ["😐", "Orta"], ["🙂", "İyi"], ["😴", "Harika"]];
const ENERGY = [["🪫", "Bitkin"], ["😮‍💨", "Düşük"], ["😐", "Orta"], ["💪", "Yüksek"], ["⚡", "Zirvede"]];

function Scale({ value, onChange, opts }: { value: number; onChange: (v: number) => void; opts: string[][] }) {
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {opts.map(([e, l], i) => {
        const on = value === i + 1;
        return (
          <button key={i} type="button" onClick={() => onChange(i + 1)} className={`flex flex-col items-center gap-1 rounded-2xl py-2 transition active:scale-95 ${on ? "bg-g/15 ring-1 ring-g" : "bg-neutral-800/70"}`}>
            <span className={`text-2xl transition ${on ? "scale-110" : "opacity-70 grayscale-[.4]"}`}>{e}</span>
            <span className={`text-[10px] ${on ? "font-semibold text-g" : "text-neutral-500"}`}>{l}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function Checkin({ ctx }: { ctx: Ctx }) {
  const { data } = ctx;
  const w = data.thisWeekCheckin;
  const last = data.progress[data.progress.length - 1];
  const [f, setF] = useState({
    Kilo: str(w?.Kilo),
    UykuPuani: w?.UykuPuani || 0,
    EnerjiPuani: w?.EnerjiPuani || 0,
    BelOlcusu: str(w?.BelOlcusu),
    GogusOlcusu: str(w?.GogusOlcusu),
    KolOlcusu: str(w?.KolOlcusu),
    KalcaOlcusu: str(w?.KalcaOlcusu),
    Not: w?.Not || "",
  });
  const num = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value.replace(",", ".").replace(/[^\d.]/g, "") });

  const kg = Number(f.Kilo) || 0;
  const base = last && last.ID !== w?.ID ? last : data.progress[data.progress.length - 2];
  const prevKg = base?.Kilo || data.student.BaslangicKilo || 0;
  const delta = kg && prevKg ? Math.round((kg - prevKg) * 10) / 10 : 0;
  const step = (n: number) => setF({ ...f, Kilo: String(Math.max(0, Math.round(((Number(f.Kilo) || prevKg || 70) + n) * 10) / 10)) });
  const goodDir = data.student.Hedef === "Kas Kazanımı" ? delta > 0 : delta < 0;

  return (
    <>
      <h1 className="h-title">Check-in</h1>
      <p className="mb-3 text-sm text-neutral-400">Haftada bir kez doldur; antrenörün gelişimini buradan takip eder.</p>
      {w && <div className="card border-g/30 bg-g/5 py-3 text-sm text-g">✓ Bu haftanın check-in&apos;i {prettyDay(w.Tarih)} gönderildi. İstersen güncelleyebilirsin.</div>}

      <div className="card">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-neutral-300">
          <IScale size={18} className="text-g" /> Güncel kilo
        </div>
        <div className="flex items-center justify-between gap-3">
          <button type="button" className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-neutral-800 active:scale-90" onClick={() => step(-0.1)} aria-label="0,1 kg azalt">
            <IMinus />
          </button>
          <div className="flex-1 text-center">
            <div className="flex items-baseline justify-center gap-1">
              <input
                className="w-32 bg-transparent text-center text-5xl font-black tabular-nums outline-none placeholder:text-neutral-700"
                inputMode="decimal"
                placeholder={prevKg ? String(prevKg) : "0"}
                value={f.Kilo}
                onChange={num("Kilo")}
              />
              <span className="text-lg text-neutral-500">kg</span>
            </div>
            {kg > 0 && prevKg > 0 && (
              <div className={`mt-1 text-sm font-semibold ${delta === 0 ? "text-neutral-400" : goodDir ? "text-g" : "text-o"}`}>
                {delta > 0 ? "▲ +" : delta < 0 ? "▼ " : ""}
                {delta} kg <span className="font-normal text-neutral-500">{base ? "önceki check-in'e göre" : "başlangıca göre"}</span>
              </div>
            )}
          </div>
          <button type="button" className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-neutral-800 active:scale-90" onClick={() => step(0.1)} aria-label="0,1 kg artır">
            <IPlus />
          </button>
        </div>
      </div>

      <div className="card">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-neutral-300">
          <IMoon size={18} className="text-indigo-300" /> Bu hafta uykun nasıldı?
        </div>
        <Scale value={f.UykuPuani} onChange={(v) => setF({ ...f, UykuPuani: v })} opts={SLEEP} />
        <div className="mb-2 mt-4 flex items-center gap-2 text-sm font-semibold text-neutral-300">
          <IBolt size={18} className="text-amber-300" /> Enerji seviyen?
        </div>
        <Scale value={f.EnerjiPuani} onChange={(v) => setF({ ...f, EnerjiPuani: v })} opts={ENERGY} />
      </div>

      <div className="card">
        <div className="mb-2 flex items-baseline justify-between">
          <b className="text-sm text-neutral-300">Vücut ölçüleri</b>
          <span className="text-[11px] text-neutral-500">cm · isteğe bağlı</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["BelOlcusu", "Bel"],
              ["GogusOlcusu", "Göğüs"],
              ["KolOlcusu", "Kol"],
              ["KalcaOlcusu", "Kalça"],
            ] as const
          ).map(([k, l]) => {
            const before = base ? Number(base[k]) : 0;
            const d = Number(f[k]) && before ? Math.round((Number(f[k]) - before) * 10) / 10 : 0;
            return (
              <label key={k} className="rounded-2xl bg-neutral-800/70 px-3 py-2">
                <span className="flex justify-between text-[11px] text-neutral-400">
                  {l}
                  {d !== 0 && <span className={k === "KolOlcusu" ? (d > 0 ? "text-g" : "text-o") : d < 0 ? "text-g" : "text-o"}>{d > 0 ? `+${d}` : d}</span>}
                </span>
                <input className="w-full bg-transparent text-xl font-bold tabular-nums outline-none placeholder:font-normal placeholder:text-neutral-600" inputMode="decimal" placeholder={before ? String(before) : "—"} value={f[k]} onChange={num(k)} />
              </label>
            );
          })}
        </div>
      </div>

      <div className="card">
        <b className="mb-2 block text-sm text-neutral-300">Antrenörüne not</b>
        <textarea className="inp min-h-[80px] text-sm" placeholder="Bu hafta nasıl geçti? Ağrı, motivasyon, zorlandığın şeyler…" value={f.Not} onChange={(e) => setF({ ...f, Not: e.target.value })} />
      </div>

      <AsyncButton
        className="pri mb-1 w-full rounded-2xl py-3.5"
        disabled={!f.Kilo || !f.UykuPuani || !f.EnerjiPuani}
        onClick={async () => {
          if (await run(() => api("student.checkin", f), w ? "Check-in güncellendi" : "Check-in gönderildi 💪")) ctx.reload();
        }}
      >
        {w ? "Güncelle" : "Check-in gönder"}
      </AsyncButton>
      {(!f.Kilo || !f.UykuPuani || !f.EnerjiPuani) && <p className="text-center text-[11px] text-neutral-500">Kilo, uyku ve enerji zorunlu.</p>}

      <div className="sec">Gelişimin</div>
      <Progress list={data.progress} />
    </>
  );
}
