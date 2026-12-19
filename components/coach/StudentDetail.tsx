"use client";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { addDays, prettyDay, shortDate, today } from "@/lib/date";
import { STATUS_CLS, STATUS_LABEL, type Appointment, type Availability, type Checkin, type Meal, type Student, type StudentDetail as Detail } from "@/lib/types";
import { AsyncButton, Bar, BarChart, Empty, ErrorBox, Field, LineChart, PhotoViewer, Sheet, Skeleton, Stars, Tabs, copyText, run, thumb, useCached } from "../ui";
import NewAppointment from "./NewAppointment";
import { IChevL, IPlus } from "../icons";
import ProgramEditor from "./ProgramEditor";
import StudentForm from "./StudentForm";

type Tab = "program" | "nutrition" | "progress" | "appts";

export default function StudentDetail({
  id,
  onBack,
  onChanged,
  allAppointments = [],
  availability = [],
}: {
  id: string;
  onBack: () => void;
  onChanged: () => void;
  allAppointments?: Appointment[];
  availability?: Availability[];
}) {
  const { data, setData, error, loading, reload } = useCached<Detail>("coach.studentDetail", { id });
  const [tab, setTab] = useState<Tab>("program");
  const [edit, setEdit] = useState(false);

  const header = (
    <div style={{ top: "env(safe-area-inset-top)" }} className="sticky z-10 -mx-4 mb-3 flex items-center gap-2 bg-[#0d0f0e]/[.97] px-3 py-2.5">
      <button className="flex items-center text-g" onClick={onBack} aria-label="Geri">
        <IChevL size={26} />
      </button>
      <b className="truncate text-lg">{data?.student.AdSoyad ?? "Öğrenci"}</b>
    </div>
  );
  if (loading && !data)
    return (
      <div className="px-4">
        {header}
        <Skeleton variant="detail" />
      </div>
    );
  if (!data)
    return (
      <div className="px-4">
        {header}
        <ErrorBox text={error} retry={() => reload()} />
      </div>
    );

  const s = data.student;
  const lastKg = data.progress.length ? data.progress[data.progress.length - 1].Kilo : s.GuncelKilo;
  const diff = s.BaslangicKilo ? Math.round((lastKg - s.BaslangicKilo) * 10) / 10 : 0;

  async function remove() {
    if (!confirm(`${s.AdSoyad} ve antrenman programı silinsin mi? (Geçmiş kayıtlar E-Tabloda kalır)`)) return;
    if (await run(() => api("coach.deleteStudent", { id: s.ID }), "Öğrenci silindi")) {
      onChanged();
      onBack();
    }
  }

  return (
    <div className="px-4">
      {header}
      <div className="card">
        <div className="mb-3 flex items-start justify-between">
          <div>
            <span className="chip chip-on text-xs">{s.Hedef}</span>
            <div className="mt-2 text-xs text-neutral-400">
              {[s.Yas && `${s.Yas} yaş`, s.Boy && `${s.Boy} cm`, `Kayıt: ${s.KayitTarihi}`].filter(Boolean).join(" · ")}
            </div>
          </div>
          <button className="rounded-xl bg-neutral-800 px-3 py-2 text-center" onClick={() => copyText(s.ErisimKodu, "Kod kopyalandı")}>
            <div className="text-[10px] text-neutral-400">Erişim kodu</div>
            <div className="font-mono font-bold tracking-widest text-g">{s.ErisimKodu}</div>
          </button>
        </div>
        <div className="mb-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-neutral-800/60 p-2">
            <div className="text-[11px] text-neutral-400">Başlangıç</div>
            <b>{s.BaslangicKilo || "—"} kg</b>
          </div>
          <div className="rounded-xl bg-neutral-800/60 p-2">
            <div className="text-[11px] text-neutral-400">Güncel</div>
            <b>{lastKg || "—"} kg</b>
          </div>
          <div className="rounded-xl bg-neutral-800/60 p-2">
            <div className="text-[11px] text-neutral-400">Değişim</div>
            <b className={diff < 0 ? "text-g" : diff > 0 ? "text-o" : ""}>
              {diff > 0 ? "+" : ""}
              {diff} kg
            </b>
          </div>
        </div>
        <div className="mb-1 flex justify-between text-sm">
          <span className="text-neutral-400">Ders paketi</span>
          <b className={s.KalanDers <= 2 ? "text-o" : ""}>
            {s.KalanDers} / {s.ToplamDers} kaldı
          </b>
        </div>
        <Bar v={s.KalanDers} max={s.ToplamDers || 1} color={s.KalanDers <= 2 ? "#ff8a3d" : "#34d27b"} />
        <div className="mt-3 flex gap-2">
          <button className="btn flex-1 text-sm" onClick={() => setEdit(true)}>
            ✏️ Düzenle / Paket
          </button>
          <button className="btn text-sm text-red-400" onClick={remove}>
            🗑
          </button>
        </div>
      </div>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        items={[
          ["program", "Program"],
          ["nutrition", "Beslenme"],
          ["progress", "Gelişim"],
          ["appts", "Dersler"],
        ]}
      />
      {tab === "program" && <ProgramEditor studentId={s.ID} program={data.program} logs={data.workoutLogs} onSaved={(program) => setData({ ...data, program })} />}
      {tab === "nutrition" && <Nutrition data={data} onSaved={(student) => setData({ ...data, student })} />}
      {tab === "progress" && <Progress list={data.progress} />}
      {tab === "appts" && (
        <StudentAppointments
          student={s}
          list={data.appointments}
          allAppointments={allAppointments}
          availability={availability}
          onChanged={() => {
            reload(true);
            onChanged();
          }}
        />
      )}

      {edit && (
        <Sheet title="Öğrenciyi düzenle" onClose={() => setEdit(false)}>
          <StudentForm
            initial={s}
            onSaved={(student) => {
              setData({ ...data, student });
              setEdit(false);
              onChanged();
            }}
          />
        </Sheet>
      )}
    </div>
  );
}

function Nutrition({ data, onSaved }: { data: Detail; onSaved: (s: Student) => void }) {
  const s = data.student;
  const [f, setF] = useState({ HedefKalori: String(s.HedefKalori), HedefProtein: String(s.HedefProtein), HedefKarbonhidrat: String(s.HedefKarbonhidrat), HedefYag: String(s.HedefYag), OgunPlani: s.OgunPlani || "" });
  const n = (v: string) => Number(v) || 0;
  const macroKcal = n(f.HedefProtein) * 4 + n(f.HedefKarbonhidrat) * 4 + n(f.HedefYag) * 9;
  const distribute = () => {
    const kcal = n(f.HedefKalori), p = n(f.HedefProtein);
    const fat = Math.round((kcal * 0.25) / 9);
    setF({ ...f, HedefYag: String(fat), HedefKarbonhidrat: String(Math.max(0, Math.round((kcal - p * 4 - fat * 9) / 4))) });
  };

  const last7 = useMemo(() => {
    const t = today();
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(t, i - 6);
      const meals = data.meals.filter((m) => m.Tarih === d && m.OgunTipi !== "Su");
      return { d, kcal: meals.reduce((a, m) => a + m.Kalori, 0), protein: meals.reduce((a, m) => a + m.Protein, 0), water: data.meals.filter((m) => m.Tarih === d).reduce((a, m) => a + m.SuLitre, 0), meals };
    });
  }, [data.meals]);
  const [openDay, setOpenDay] = useState(today());
  const [photo, setPhoto] = useState<Meal | null>(null);
  const od = last7.find((x) => x.d === openDay);
  const photos = data.meals.filter((m) => m.Foto).sort((a, b) => b.Zaman.localeCompare(a.Zaman));

  return (
    <div>
      {photos.length > 0 && (
        <div className="card">
          <div className="mb-2 flex items-baseline justify-between">
            <b>📷 Öğün fotoğrafları</b>
            <span className="text-xs text-neutral-500">son 14 gün · {photos.length}</span>
          </div>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            {photos.map((m) => (
              <button key={m.KayitID} className="relative h-28 w-28 shrink-0 overflow-hidden rounded-2xl bg-neutral-800" onClick={() => setPhoto(m)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumb(m.Foto, 320)} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-4 text-left text-[10px] leading-tight text-white">
                  {prettyDay(m.Tarih, false)} · {m.OgunTipi}
                  <br />
                  {m.Kalori} kcal
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {photo?.Foto && <PhotoViewer src={photo.Foto} caption={`${prettyDay(photo.Tarih)} · ${photo.OgunTipi} · ${photo.Aciklama} · ${photo.Kalori} kcal, ${photo.Protein} g protein`} onClose={() => setPhoto(null)} />}
      <div className="card">
        <b className="mb-3 block">Günlük makro hedefleri</b>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Kalori (kcal)">
            <input className="inp" inputMode="numeric" value={f.HedefKalori} onChange={(e) => setF({ ...f, HedefKalori: e.target.value })} />
          </Field>
          <Field label="Protein (g)">
            <input className="inp" inputMode="numeric" value={f.HedefProtein} onChange={(e) => setF({ ...f, HedefProtein: e.target.value })} />
          </Field>
          <Field label="Karbonhidrat (g)">
            <input className="inp" inputMode="numeric" value={f.HedefKarbonhidrat} onChange={(e) => setF({ ...f, HedefKarbonhidrat: e.target.value })} />
          </Field>
          <Field label="Yağ (g)">
            <input className="inp" inputMode="numeric" value={f.HedefYag} onChange={(e) => setF({ ...f, HedefYag: e.target.value })} />
          </Field>
        </div>
        <div className="mb-3 flex items-center justify-between text-xs text-neutral-400">
          <span>
            Makrolardan: <b className={Math.abs(macroKcal - n(f.HedefKalori)) > 100 ? "text-o" : "text-g"}>{macroKcal} kcal</b>
          </span>
          <button className="underline" onClick={distribute}>
            Karb/yağı kaloriye göre dağıt
          </button>
        </div>
        <Field label="Örnek öğün planı" hint="Her satır bir öğün. Öğrenci bunu Beslenme sekmesinde görür.">
          <textarea className="inp min-h-[140px] text-sm" value={f.OgunPlani} onChange={(e) => setF({ ...f, OgunPlani: e.target.value })} placeholder={"Kahvaltı: 3 yumurta + yulaf\nÖğle: 150 g tavuk + pilav + salata\n…"} />
        </Field>
        <AsyncButton
          className="pri w-full"
          onClick={async () => {
            const st = await run(() => api<Student>("coach.saveNutrition", { studentId: s.ID, ...f }), "Beslenme planı kaydedildi");
            if (st) onSaved(st);
          }}
        >
          Kaydet
        </AsyncButton>
      </div>

      <div className="card">
        <b className="mb-1 block">Son 7 gün kalori</b>
        <p className="mb-2 text-xs text-neutral-500">Kesikli çizgi: hedef. Bir güne dokun → öğünleri gör.</p>
        <BarChart bars={last7.map((x) => ({ x: shortDate(x.d).split(" ")[0], y: x.kcal }))} target={s.HedefKalori} />
        <div className="mt-2 flex gap-1 overflow-x-auto">
          {last7.map((x) => (
            <button key={x.d} className={`chip shrink-0 text-xs ${openDay === x.d ? "chip-on" : ""}`} onClick={() => setOpenDay(x.d)}>
              {prettyDay(x.d, false)}
            </button>
          ))}
        </div>
        {od && (
          <div className="mt-3 text-sm">
            <div className="mb-2 flex gap-3 text-xs text-neutral-400">
              <span>🔥 {od.kcal} kcal</span>
              <span>🥩 {Math.round(od.protein)} g protein</span>
              <span>💧 {od.water.toFixed(2)} L</span>
            </div>
            {od.meals.length === 0 ? (
              <div className="text-xs text-neutral-500">Bu gün öğün girilmemiş.</div>
            ) : (
              od.meals.map((m) => (
                <div key={m.KayitID} className="flex items-center gap-3 border-t border-neutral-800 py-2">
                  {m.Foto && (
                    <button className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-neutral-800" onClick={() => setPhoto(m)} aria-label="Fotoğrafı büyüt">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={thumb(m.Foto)} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                    </button>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="text-neutral-400">{m.OgunTipi}:</span> {m.Aciklama}
                  </span>
                  <span className="shrink-0 pl-2 text-xs text-neutral-400">
                    {m.Kalori} kcal · {m.Protein} g
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const MEASURES: [keyof Checkin, string][] = [
  ["Kilo", "Kilo"],
  ["BelOlcusu", "Bel"],
  ["GogusOlcusu", "Göğüs"],
  ["KolOlcusu", "Kol"],
  ["KalcaOlcusu", "Kalça"],
];

export function Progress({ list }: { list: Checkin[] }) {
  const [m, setM] = useState<keyof Checkin>("Kilo");
  const pts = list.filter((c) => Number(c[m]) > 0).map((c) => ({ x: shortDate(c.Tarih), y: Number(c[m]) }));
  const unit = m === "Kilo" ? " kg" : " cm";
  const first = pts[0]?.y, last = pts[pts.length - 1]?.y;
  return (
    <div>
      <div className="card">
        <div className="mb-3 flex flex-wrap gap-1.5">
          {MEASURES.map(([k, l]) => (
            <button key={k} className={`chip text-xs ${m === k ? "chip-on" : ""}`} onClick={() => setM(k)}>
              {l}
            </button>
          ))}
        </div>
        <LineChart points={pts} unit={unit} />
        {pts.length >= 2 && (
          <div className="mt-2 text-center text-sm text-neutral-400">
            {first}
            {unit} → <b className="text-white">{last}{unit}</b> ({last - first > 0 ? "+" : ""}
            {Math.round((last - first) * 10) / 10}
            {unit})
          </div>
        )}
      </div>
      <h3 className="mb-2 text-sm font-bold text-neutral-300">Haftalık check-in'ler</h3>
      {list.length === 0 && <Empty icon="📋" text="Henüz check-in yok." />}
      {[...list].reverse().map((c) => (
        <div key={c.ID || c.Tarih} className="card p-3 text-sm">
          <div className="mb-1 flex items-center justify-between">
            <b>{prettyDay(c.Tarih)}</b>
            <b className="text-g">{c.Kilo} kg</b>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-400">
            <span className="flex items-center gap-1">
              Uyku <Stars value={c.UykuPuani} size="text-xs" />
            </span>
            <span className="flex items-center gap-1">
              Enerji <Stars value={c.EnerjiPuani} size="text-xs" />
            </span>
            {c.BelOlcusu > 0 && <span>Bel {c.BelOlcusu}</span>}
            {c.GogusOlcusu > 0 && <span>Göğüs {c.GogusOlcusu}</span>}
            {c.KolOlcusu > 0 && <span>Kol {c.KolOlcusu}</span>}
            {c.KalcaOlcusu > 0 && <span>Kalça {c.KalcaOlcusu}</span>}
          </div>
          {c.Not && <div className="mt-2 rounded-lg bg-neutral-800/60 p-2 text-xs italic text-neutral-300">“{c.Not}”</div>}
        </div>
      ))}
    </div>
  );
}

function StudentAppointments({
  student,
  list,
  allAppointments,
  availability,
  onChanged,
}: {
  student: Student;
  list: Appointment[];
  allAppointments: Appointment[];
  availability: Availability[];
  onChanged: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const done = list.filter((a) => a.Durum === "Tamamlandi").length;
  // Çakışma kontrolü için tüm öğrencilerin randevuları (antrenör panosundan) + bu öğrencininkiler
  const merged = [...allAppointments.filter((a) => !list.some((x) => x.RandevuID === a.RandevuID)), ...list];
  return (
    <div>
      <button className="card flex w-full items-center gap-3 text-left active:scale-[.99]" onClick={() => setAdding(true)}>
        <span className="grid h-10 w-10 place-items-center rounded-full bg-g text-black">
          <IPlus />
        </span>
        <div className="flex-1">
          <b className="block">Takvimden randevu ekle</b>
          <span className="text-xs text-neutral-400">Gün ve saat seç (00 / 15 / 30 / 45) · onaylı olarak eklenir</span>
        </div>
      </button>
      <div className="mb-2 px-1 text-xs text-neutral-400">
        Toplam {list.length} randevu · {done} ders tamamlandı · {student.KalanDers} ders kaldı
      </div>
      {list.length === 0 && <Empty icon="📅" text="Randevu yok." />}
      {[...list].reverse().map((a) => (
        <div key={a.RandevuID} className="card flex items-center justify-between p-3 text-sm">
          <div>
            <b>{prettyDay(a.Tarih)}</b> · <span className="tabular-nums">{a.Saat}</span>
            {a.Not && <div className="text-xs text-neutral-500">{a.Not}</div>}
          </div>
          <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CLS[a.Durum]}`}>{STATUS_LABEL[a.Durum]}</span>
        </div>
      ))}
      <p className="text-center text-xs text-neutral-500">Durum değiştirmek için alttaki Randevular sekmesini kullan.</p>
      {adding && (
        <Sheet title={`${student.AdSoyad} · randevu`} onClose={() => setAdding(false)}>
          <NewAppointment
            fixedStudent={student}
            initialDate={addDays(today(), 1)}
            appointments={merged}
            availability={availability}
            onCreated={() => {
              setAdding(false);
              onChanged();
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
