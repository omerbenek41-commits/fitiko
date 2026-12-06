"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { addDays, nowHm, prettyDay, today } from "@/lib/date";
import { STATUS_CLS, STATUS_LABEL, type Appointment, type Student } from "@/lib/types";
import { AsyncButton, Bar, Empty, run } from "../ui";
import { MonthCalendar, SlotPicker } from "../Calendar";
import { ICalendar, ITicket } from "../icons";

const MON = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
export function DateTile({ day, tone = "o" }: { day: string; tone?: "o" | "g" | "n" }) {
  return (
    <div className="w-12 shrink-0 overflow-hidden rounded-xl bg-neutral-800 text-center">
      <div className={`py-0.5 text-[9px] font-bold uppercase text-black ${tone === "o" ? "bg-o" : tone === "g" ? "bg-g" : "bg-neutral-500"}`}>{MON[Number(day.slice(5, 7)) - 1]}</div>
      <div className="py-0.5 text-lg font-black">{Number(day.slice(8))}</div>
    </div>
  );
}
import type { Ctx } from "./StudentApp";

type BookingState = { appointment: Appointment; appointments: Appointment[]; freeSlots: Record<string, string[]>; student: Student };

export default function Booking({ ctx }: { ctx: Ctx }) {
  const { data } = ctx;
  const s = data.student;
  const t = today(), now = nowHm();
  // Önbellekteki (ör. dünden kalan) veride geçmiş gün/saatler olabilir: bunlar seçilemesin
  const free: Record<string, string[]> = {};
  Object.entries(data.freeSlots).forEach(([d, list]) => {
    const l = d < t ? [] : d === t ? list.filter((h) => h > now) : list;
    if (l.length) free[d] = l;
  });
  const days = Object.keys(free).sort();
  const [picked, setDay] = useState(days[0] || "");
  const day = free[picked] ? picked : days[0] || "";
  const [time0, setTime] = useState("");
  const time = (free[day] || []).includes(time0) ? time0 : "";
  const [note, setNote] = useState("");
  const upcoming = (a: Appointment) => a.Tarih > t || (a.Tarih === t && a.Saat >= now);
  const active = data.appointments.filter((a) => (a.Durum === "Bekliyor" || a.Durum === "Onayli") && upcoming(a));
  const past = data.appointments.filter((a) => !active.includes(a)).reverse();
  const canBook = s.KalanDers > active.length;
  const slots = free[day] || [];

  // Sunucu yanıtı güncel randevuları ve boş saatleri taşır: ikinci bir yükleme beklenmez
  const apply = (r: BookingState) => ctx.update((d) => ({ ...d, appointments: r.appointments, freeSlots: r.freeSlots, student: r.student }));

  async function request() {
    const Tarih = day, Saat = time;
    // İyimser: talep hemen "Onay bekliyor" olarak görünür, saat listeden düşer
    const tmp: Appointment = { RandevuID: "tmp" + Date.now(), OgrenciID: s.ID, Tarih, Saat, Durum: "Bekliyor", Not: note, DersDusuldu: 0 };
    ctx.update((d) => ({
      ...d,
      appointments: [...d.appointments, tmp].sort((a, b) => (a.Tarih + a.Saat).localeCompare(b.Tarih + b.Saat)),
      freeSlots: { ...d.freeSlots, [Tarih]: (d.freeSlots[Tarih] || []).filter((h) => h !== Saat) },
    }));
    setTime("");
    setNote("");
    const r = await run(() => api<BookingState>("student.requestAppointment", { Tarih, Saat, Not: tmp.Not }), "Talep gönderildi, antrenör onayı bekleniyor");
    if (r) apply(r);
    else {
      ctx.update((d) => ({ ...d, appointments: d.appointments.filter((a) => a.RandevuID !== tmp.RandevuID) }));
      ctx.reload(); // saat başkası tarafından alınmış olabilir: güncel boş saatleri getir
    }
  }

  async function cancel(a: Appointment) {
    if (a.RandevuID.startsWith("tmp")) return;
    if (!confirm(`${prettyDay(a.Tarih)} ${a.Saat} randevun iptal edilsin mi?`)) return;
    const r = await run(() => api<BookingState>("student.cancelAppointment", { id: a.RandevuID }), "Randevu iptal edildi");
    if (r) apply(r);
    else ctx.reload();
  }

  const mine = new Set(active.map((a) => a.Tarih));
  return (
    <>
      <h1 className="h-title mb-3">Randevu</h1>
      <div className="card flex items-center gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${s.KalanDers <= 2 ? "bg-o/15 text-o" : "bg-g/15 text-g"}`}>
          <ITicket size={22} />
        </span>
        <div className="flex-1">
          <div className="mb-1.5 flex items-baseline justify-between">
            <b>Ders paketin</b>
            <span className="tabular-nums">
              <b className={`text-lg ${s.KalanDers <= 2 ? "text-o" : ""}`}>{s.KalanDers}</b>
              <span className="text-xs text-neutral-500"> / {s.ToplamDers} kaldı</span>
            </span>
          </div>
          <Bar v={s.KalanDers} max={s.ToplamDers || 1} color={s.KalanDers <= 2 ? "#ff8a3d" : "#34d27b"} h="h-1.5" />
          {s.KalanDers <= 2 && <div className="mt-1.5 text-xs text-o">Paketin bitmek üzere, yenilemek için antrenörünle konuş.</div>}
        </div>
      </div>

      {active.length > 0 && (
        <>
          <div className="sec">Yaklaşan derslerin</div>
          <div className="card divide-y divide-neutral-800 p-0">
            {active.map((a) => (
              <div key={a.RandevuID} className="flex items-center gap-3 p-3">
                <DateTile day={a.Tarih} tone={a.Durum === "Onayli" ? "g" : "o"} />
                <div className="min-w-0 flex-1">
                  <b className="block">
                    {prettyDay(a.Tarih)} · <span className="tabular-nums">{a.Saat}</span>
                  </b>
                  <span className={`text-xs ${a.Durum === "Onayli" ? "text-g" : "text-amber-300"}`}>{a.Durum === "Bekliyor" ? "⏳ Onay bekliyor" : "✓ Onaylandı"}</span>
                  {a.Not && <div className="truncate text-xs text-neutral-500">“{a.Not}”</div>}
                </div>
                {a.RandevuID.startsWith("tmp") ? (
                  <span className="text-xs text-neutral-500">Gönderiliyor…</span>
                ) : (
                  <AsyncButton className="rounded-full px-3 py-1.5 text-xs font-semibold text-red-400 active:bg-red-500/10" onClick={() => cancel(a)}>
                    İptal
                  </AsyncButton>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="sec">Yeni randevu</div>
      <div className="card">
        {!canBook ? (
          <Empty icon="🎫" text={s.KalanDers <= 0 ? "Paketinde kalan ders yok. Yenilemek için antrenörünle konuş." : "Kalan ders sayın kadar aktif randevun var."} />
        ) : days.length === 0 ? (
          <Empty icon="🗓" text="Önümüzdeki 2 haftada boş saat yok. Antrenörün müsaitlik eklediğinde burada görünecek." />
        ) : (
          <>
            <MonthCalendar
              value={day}
              onChange={(d) => {
                setDay(d);
                setTime("");
              }}
              enabled={(d) => !!free[d]}
              dots={(d) => [...(free[d] ? (["g"] as const) : []), ...(mine.has(d) ? (["o"] as const) : [])]}
              minMonth={t.slice(0, 7)}
              maxMonth={addDays(t, 14).slice(0, 7)}
            />
            <div className="my-3 h-px bg-neutral-800" />
            <div className="mb-2 flex items-baseline justify-between">
              <b>{prettyDay(day)}</b>
              <span className="text-xs text-neutral-500">{slots.length} boş saat</span>
            </div>
            <SlotPicker slots={slots} value={time} onChange={setTime} />
            <input className="inp mb-3 mt-4 text-sm" placeholder="Not ekle (isteğe bağlı, ör. bacak çalışalım)" value={note} onChange={(e) => setNote(e.target.value)} />
            <AsyncButton className="pri w-full rounded-2xl py-3.5" disabled={!time} onClick={request}>
              {time ? `${prettyDay(day)} ${time} · Talep gönder` : "Bir saat seç"}
            </AsyncButton>
            <p className="mt-2 text-center text-[11px] text-neutral-500">Yeşil noktalı günlerde boş saat var. Ay değiştirmek için takvimi kaydır.</p>
          </>
        )}
      </div>

      {past.length > 0 && (
        <>
          <div className="sec">Geçmiş</div>
          <div className="card divide-y divide-neutral-800 p-0">
            {past.slice(0, 20).map((a) => (
              <div key={a.RandevuID} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span className="flex items-center gap-2 text-neutral-300">
                  <ICalendar size={16} className="text-neutral-500" />
                  {prettyDay(a.Tarih)} · <span className="tabular-nums">{a.Saat}</span>
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CLS[a.Durum]}`}>{STATUS_LABEL[a.Durum]}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
