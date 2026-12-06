"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { dayName, nowHm, prettyDay, shortDate, SHORT, today } from "@/lib/date";
import { STATUS_CLS, STATUS_LABEL, type Appointment } from "@/lib/types";
import { AsyncButton, Bar, Empty, run } from "../ui";
import type { Ctx } from "./StudentApp";

export default function Booking({ ctx }: { ctx: Ctx }) {
  const { data } = ctx;
  const s = data.student;
  const days = Object.keys(data.freeSlots).sort();
  const [picked, setDay] = useState(days[0] || "");
  const day = data.freeSlots[picked] ? picked : days[0] || "";
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const t = today(), now = nowHm();
  const upcoming = (a: Appointment) => a.Tarih > t || (a.Tarih === t && a.Saat >= now);
  const active = data.appointments.filter((a) => (a.Durum === "Bekliyor" || a.Durum === "Onayli") && upcoming(a));
  const past = data.appointments.filter((a) => !active.includes(a)).reverse();
  const canBook = s.KalanDers > active.length;
  const slots = data.freeSlots[day] || [];

  async function request() {
    const r = await run(() => api("student.requestAppointment", { Tarih: day, Saat: time, Not: note }), "Talep gönderildi, antrenör onayı bekleniyor");
    setTime("");
    setNote("");
    ctx.reload(); // başarısızsa da tazele: slot başkası tarafından alınmış olabilir
    return r;
  }

  async function cancel(a: Appointment) {
    if (!confirm(`${prettyDay(a.Tarih)} ${a.Saat} randevun iptal edilsin mi?`)) return;
    if (await run(() => api("student.cancelAppointment", { id: a.RandevuID }), "Randevu iptal edildi")) ctx.reload();
  }

  return (
    <>
      <h1 className="mb-3 text-2xl font-extrabold">Randevu</h1>
      <div className="card">
        <div className="mb-1 flex justify-between text-sm">
          <b>🎫 Ders paketin</b>
          <span className={s.KalanDers <= 2 ? "font-bold text-o" : "text-neutral-300"}>
            {s.KalanDers} / {s.ToplamDers} ders kaldı
          </span>
        </div>
        <Bar v={s.KalanDers} max={s.ToplamDers || 1} color={s.KalanDers <= 2 ? "#ff8a3d" : "#34d27b"} />
        {s.KalanDers <= 2 && <div className="mt-2 text-xs text-o">Paketin bitmek üzere, yenilemek için antrenörünle konuş.</div>}
      </div>

      {active.length > 0 && (
        <>
          <h3 className="mb-2 text-sm font-bold text-neutral-300">Aktif randevuların</h3>
          {active.map((a) => (
            <div key={a.RandevuID} className="card flex items-center justify-between p-3">
              <div>
                <b>
                  {prettyDay(a.Tarih)} · {a.Saat}
                </b>
                <div className="mt-1">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CLS[a.Durum]}`}>{a.Durum === "Bekliyor" ? "⏳ Onay bekliyor" : "✓ Onaylandı"}</span>
                </div>
              </div>
              <AsyncButton className="btn text-xs text-red-400" onClick={() => cancel(a)}>
                İptal et
              </AsyncButton>
            </div>
          ))}
        </>
      )}

      <div className="card">
        <b className="mb-3 block">➕ Yeni randevu talebi</b>
        {!canBook ? (
          <div className="text-sm text-neutral-400">{s.KalanDers <= 0 ? "Paketinde kalan ders yok." : "Kalan ders sayın kadar aktif randevun var."}</div>
        ) : days.length === 0 ? (
          <Empty icon="🗓" text="Önümüzdeki 2 haftada boş saat yok. Antrenörün müsaitlik eklediğinde burada görünecek." />
        ) : (
          <>
            <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {days.map((d) => (
                <button
                  key={d}
                  onClick={() => {
                    setDay(d);
                    setTime("");
                  }}
                  className={`min-w-[62px] shrink-0 rounded-xl border px-2 py-2 text-center ${day === d ? "border-g bg-g/15 text-g" : "border-neutral-800 text-neutral-300"}`}
                >
                  <div className="text-[11px] opacity-80">{d === t ? "Bugün" : SHORT[dayName(d)]}</div>
                  <div className="text-sm font-bold">{shortDate(d)}</div>
                  <div className="text-[10px] text-neutral-500">{data.freeSlots[d].length} boş</div>
                </button>
              ))}
            </div>
            <div className="mb-3 grid grid-cols-4 gap-1.5">
              {slots.map((h) => (
                <button key={h} onClick={() => setTime(h)} className={`rounded-lg border py-2 font-mono text-sm ${time === h ? "border-g bg-g font-bold text-black" : "border-neutral-700"}`}>
                  {h}
                </button>
              ))}
            </div>
            <input className="inp mb-3 text-sm" placeholder="Not (isteğe bağlı, ör. bacak çalışalım)" value={note} onChange={(e) => setNote(e.target.value)} />
            <AsyncButton className="pri w-full py-3" disabled={!time} onClick={request}>
              {time ? `${prettyDay(day)} ${time} için talep gönder` : "Bir saat seç"}
            </AsyncButton>
          </>
        )}
      </div>

      {past.length > 0 && (
        <>
          <h3 className="mb-2 text-sm font-bold text-neutral-300">Geçmiş</h3>
          {past.slice(0, 20).map((a) => (
            <div key={a.RandevuID} className="flex items-center justify-between border-b border-neutral-800 px-1 py-2 text-sm">
              <span>
                {prettyDay(a.Tarih)} · {a.Saat}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CLS[a.Durum]}`}>{STATUS_LABEL[a.Durum]}</span>
            </div>
          ))}
        </>
      )}
    </>
  );
}
