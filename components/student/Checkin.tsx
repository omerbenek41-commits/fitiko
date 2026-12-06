"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { prettyDay } from "@/lib/date";
import type { Checkin as C } from "@/lib/types";
import { AsyncButton, Field, Stars, run } from "../ui";
import { Progress } from "../coach/StudentDetail";
import type { Ctx } from "./StudentApp";

const str = (n?: number) => (n ? String(n) : "");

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
  const ph = (k: keyof C) => (last && Number(last[k]) ? `son: ${last[k]}` : "");

  return (
    <>
      <h1 className="mb-1 text-2xl font-extrabold">Haftalık check-in</h1>
      <p className="mb-3 text-sm text-neutral-400">Haftada bir kez doldur; antrenörün gelişimini buradan takip eder.</p>
      {w && <div className="card border-g/40 bg-g/5 text-sm text-g">✓ Bu haftanın check-in'i {prettyDay(w.Tarih)} gönderildi. İstersen güncelleyebilirsin.</div>}

      <div className="card">
        <Field label="Güncel kilo (kg) *">
          <input className="inp text-lg font-bold" inputMode="decimal" placeholder={ph("Kilo")} value={f.Kilo} onChange={num("Kilo")} />
        </Field>
        <div className="mb-3 flex items-center justify-between">
          <span className="text-sm">😴 Uyku kalitesi</span>
          <Stars value={f.UykuPuani} onChange={(v) => setF({ ...f, UykuPuani: v })} />
        </div>
        <div className="mb-4 flex items-center justify-between">
          <span className="text-sm">⚡ Enerji seviyesi</span>
          <Stars value={f.EnerjiPuani} onChange={(v) => setF({ ...f, EnerjiPuani: v })} />
        </div>
        <div className="mb-1 text-xs text-neutral-400">Vücut ölçüleri (cm, isteğe bağlı)</div>
        <div className="grid grid-cols-4 gap-2">
          {(
            [
              ["BelOlcusu", "Bel"],
              ["GogusOlcusu", "Göğüs"],
              ["KolOlcusu", "Kol"],
              ["KalcaOlcusu", "Kalça"],
            ] as const
          ).map(([k, l]) => (
            <label key={k} className="text-[11px] text-neutral-500">
              {l}
              <input className="inp mt-0.5 p-2 text-center" inputMode="decimal" placeholder={last && last[k] ? String(last[k]) : "—"} value={f[k]} onChange={num(k)} />
            </label>
          ))}
        </div>
        <Field label="Antrenörüne not">
          <textarea className="inp mt-1 min-h-[70px] text-sm" placeholder="Bu hafta nasıl geçti? Ağrı, motivasyon, zorlandığın şeyler…" value={f.Not} onChange={(e) => setF({ ...f, Not: e.target.value })} />
        </Field>
        <AsyncButton
          className="pri w-full py-3"
          disabled={!f.Kilo || !f.UykuPuani || !f.EnerjiPuani}
          onClick={async () => {
            if (await run(() => api("student.checkin", f), w ? "Check-in güncellendi" : "Check-in gönderildi 💪")) ctx.reload();
          }}
        >
          {w ? "Güncelle" : "Gönder"}
        </AsyncButton>
        {(!f.UykuPuani || !f.EnerjiPuani) && <p className="mt-2 text-center text-[11px] text-neutral-500">Kilo, uyku ve enerji puanı zorunlu.</p>}
      </div>

      <h3 className="mb-2 mt-4 text-sm font-bold text-neutral-300">Gelişimin</h3>
      <Progress list={data.progress} />
    </>
  );
}
