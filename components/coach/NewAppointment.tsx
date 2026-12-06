"use client";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { addDays, dayName, prettyDay, today } from "@/lib/date";
import type { Appointment, Availability, Student } from "@/lib/types";
import { AsyncButton, run } from "../ui";
import { MonthCalendar, QuarterTimePicker } from "../Calendar";

const toMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Antrenörün takvimden öğrenciye onaylı randevu eklemesi */
export default function NewAppointment({
  students,
  fixedStudent,
  initialDate,
  appointments,
  availability,
  onCreated,
}: {
  students?: Student[];
  fixedStudent?: Student;
  initialDate?: string;
  appointments: Appointment[];
  availability: Availability[];
  onCreated: (a: Appointment) => void;
}) {
  const t = today();
  const [date, setDate] = useState(initialDate || t);
  const [studentId, setStudentId] = useState(fixedStudent?.ID || "");
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");

  const active = appointments.filter((a) => a.Durum === "Onayli" || a.Durum === "Bekliyor");
  const taken = active.filter((a) => a.Tarih === date).map((a) => a.Saat);
  // Müsaitlik aralıklarından o günün önerilen saatleri (dolu olanlar hariç)
  const suggested = useMemo(() => {
    const out: string[] = [];
    availability
      .filter((a) => a.Gun === dayName(date))
      .forEach((a) => {
        const step = Math.max(15, a.SlotDakika || 60);
        for (let m = toMin(a.Baslangic); m + step <= toMin(a.Bitis); m += step) out.push(fromMin(m));
      });
    return out.filter((h, i) => out.indexOf(h) === i && !taken.includes(h)).sort();
  }, [availability, date, taken.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const [time, setTime] = useState(suggested[0] || "10:00");
  const clash = taken.includes(time);
  const past = date < t || (date === t && time < new Date().toTimeString().slice(0, 5));
  const student = fixedStudent || students?.find((s) => s.ID === studentId);
  const list = (students || []).filter((s) => s.AdSoyad.toLocaleLowerCase("tr").includes(q.toLocaleLowerCase("tr")));

  return (
    <div className="pb-2">
      {!fixedStudent && (
        <div className="mb-4">
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-neutral-500">Öğrenci</div>
          {(students?.length || 0) > 6 && <input className="inp mb-2 text-sm" placeholder="İsim ara" value={q} onChange={(e) => setQ(e.target.value)} />}
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {list.map((s) => {
              const on = s.ID === studentId;
              return (
                <button key={s.ID} onClick={() => setStudentId(s.ID)} className={`flex w-[72px] shrink-0 flex-col items-center gap-1 rounded-2xl p-2 transition ${on ? "bg-g/15 ring-1 ring-g" : "bg-neutral-800/60"}`}>
                  <span className={`grid h-10 w-10 place-items-center rounded-full text-sm font-black ${on ? "bg-g text-black" : "bg-neutral-700 text-neutral-200"}`}>{initials(s.AdSoyad)}</span>
                  <span className="w-full truncate text-center text-[11px]">{s.AdSoyad.split(" ")[0]}</span>
                  <span className={`text-[10px] ${s.KalanDers <= 0 ? "text-o" : "text-neutral-500"}`}>{s.KalanDers} ders</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <MonthCalendar
        value={date}
        onChange={setDate}
        enabled={(d) => d >= addDays(t, -30)}
        dots={(d) => {
          const l = active.filter((a) => a.Tarih === d);
          return [...(l.some((a) => a.Durum === "Bekliyor") ? (["o"] as const) : []), ...(l.some((a) => a.Durum === "Onayli") ? (["g"] as const) : [])];
        }}
      />

      <div className="my-3 h-px bg-neutral-800" />
      <div className="mb-2 flex items-baseline justify-between">
        <b>{prettyDay(date)}</b>
        <span className="text-xs text-neutral-500">{taken.length ? `${taken.length} randevu var` : "Boş gün"}</span>
      </div>
      {suggested.length > 0 && (
        <div className="no-scrollbar -mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4">
          <span className="shrink-0 self-center text-[11px] text-neutral-500">Müsait:</span>
          {suggested.map((h) => (
            <button key={h} onClick={() => setTime(h)} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold tabular-nums ${time === h ? "bg-g text-black" : "bg-neutral-800 text-neutral-200"}`}>
              {h}
            </button>
          ))}
        </div>
      )}
      <QuarterTimePicker value={time} onChange={setTime} taken={taken} />

      <input className="inp mb-3 mt-4 text-sm" placeholder="Not (isteğe bağlı)" value={note} onChange={(e) => setNote(e.target.value)} />
      {past && <p className="mb-2 text-center text-xs text-amber-300">Geçmiş bir saat seçtin; ders yapıldıysa sonra “Tamamlandı” işaretleyebilirsin.</p>}
      <AsyncButton
        className="pri w-full rounded-2xl py-3.5"
        disabled={!student || clash}
        onClick={async () => {
          const r = await run(() => api<Appointment>("coach.createAppointment", { studentId: student!.ID, Tarih: date, Saat: time, Not: note }), "Randevu eklendi ✓");
          if (r) onCreated({ ...r, AdSoyad: student!.AdSoyad });
        }}
      >
        {!student ? "Önce öğrenci seç" : clash ? "Bu saat dolu" : `${student.AdSoyad.split(" ")[0]} · ${prettyDay(date)} ${time} · Ekle`}
      </AsyncButton>
    </div>
  );
}

export const initials = (n: string) =>
  n
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toLocaleUpperCase("tr"))
    .join("");
