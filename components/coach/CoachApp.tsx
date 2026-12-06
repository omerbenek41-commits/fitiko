"use client";
import { useEffect, useMemo, useState } from "react";
import { api, getConn, resetDemo, setSession } from "@/lib/api";
import { SHORT, WEEK, ago, longToday, nowHm, prettyDay, today } from "@/lib/date";
import { STATUS_CLS, STATUS_LABEL, type Appointment, type Availability, type CoachDashboard, type Status } from "@/lib/types";
import { AsyncButton, BottomNav, Empty, ErrorBox, Field, Loading, Sheet, Spinner, Tabs, run, toast, useCached } from "../ui";
import StudentDetail from "./StudentDetail";
import StudentForm from "./StudentForm";
import NewAppointment, { initials } from "./NewAppointment";
import { MonthCalendar, type Dot } from "../Calendar";
import { ICalendar, IPlus, ISettings, IUsers } from "../icons";

type Tab = "students" | "appts" | "settings";

export default function CoachApp() {
  const { data, setData, error, loading, reload } = useCached<CoachDashboard>("coach.dashboard");
  const [tab, setTab] = useState<Tab>("students");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, open]);
  // Uygulamaya geri dönülünce sessizce yenile (öğrenciler bu arada veri girmiş olabilir)
  useEffect(() => {
    const f = () => document.visibilityState === "visible" && reload(true);
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [reload]);

  const pending = data?.appointments.filter((a) => a.Durum === "Bekliyor").length ?? 0;
  const demo = getConn()?.mode === "demo";

  // İlk girişte (varsayılan admin / 1234) kendi kullanıcı adını ve şifreni belirlemen istenir
  if (data?.credsDefault && !demo)
    return (
      <div className="p-4">
        <div className="mb-4 mt-6 text-center">
          <div className="mb-2 text-4xl">🔐</div>
          <h1 className="text-2xl font-extrabold">Hesabını oluştur</h1>
          <p className="mt-1 text-sm text-neutral-400">Varsayılan giriş bilgileri (admin / 1234) herkesçe bilinir. Devam etmeden önce kendi kullanıcı adını ve şifreni belirle.</p>
        </div>
        <AccountForm forced onDone={() => reload()} />
        <button className="mt-4 w-full text-center text-xs text-neutral-500 underline" onClick={() => setSession(null)}>
          Çıkış yap
        </button>
      </div>
    );

  return (
    <div className="pb-24">
      {open ? (
        <StudentDetail id={open} onBack={() => setOpen(null)} onChanged={() => reload(true)} allAppointments={data?.appointments ?? []} availability={data?.availability ?? []} />
      ) : loading && !data ? (
        <Loading />
      ) : !data ? (
        <div className="p-4">
          <ErrorBox text={error} retry={() => reload()} />
        </div>
      ) : (
        <div className="p-4">
          {tab === "students" && <Students data={data} onOpen={setOpen} reload={() => reload(true)} goAppts={() => setTab("appts")} />}
          {tab === "appts" && <Appointments data={data} reload={() => reload(true)} onUpdate={(appointments) => setData({ ...data, appointments })} />}
          {tab === "settings" && <Settings data={data} onAvail={(availability) => setData({ ...data, availability })} />}
        </div>
      )}
      <BottomNav<Tab>
        value={tab}
        onChange={(t) => {
          setOpen(null);
          setTab(t);
        }}
        items={[
          ["students", <IUsers key="s" />, "Öğrenciler"],
          ["appts", <ICalendar key="a" />, "Randevular", pending],
          ["settings", <ISettings key="t" />, "Ayarlar"],
        ]}
      />
    </div>
  );
}

function Students({ data, onOpen, reload, goAppts }: { data: CoachDashboard; onOpen: (id: string) => void; reload: () => void; goAppts: () => void }) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const t = today();
  const list = data.students.filter((s) => s.AdSoyad.toLocaleLowerCase("tr").includes(q.toLocaleLowerCase("tr")) || s.ErisimKodu.includes(q.toUpperCase()));
  const todays = data.appointments.filter((a) => a.Tarih === t && (a.Durum === "Onayli" || a.Durum === "Bekliyor"));
  const pending = data.appointments.filter((a) => a.Durum === "Bekliyor").length;
  const active = data.students.filter((s) => s.durum.mealCount > 0 || s.durum.doneCount > 0).length;

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <div className="text-[13px] font-semibold uppercase tracking-wide text-neutral-500">{longToday()}</div>
          <h1 className="h-title">Merhaba Hocam 👋</h1>
        </div>
        <button className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-g text-black active:scale-90" onClick={() => setAdding(true)} aria-label="Öğrenci ekle">
          <IPlus />
        </button>
      </div>


      <div className="mb-3 grid grid-cols-3 gap-2 text-center">
        <div className="card mb-0 p-3">
          <div className="text-2xl font-black">{data.students.length}</div>
          <div className="text-[11px] text-neutral-400">öğrenci</div>
        </div>
        <div className="card mb-0 p-3">
          <div className="text-2xl font-black text-g">{active}</div>
          <div className="text-[11px] text-neutral-400">bugün aktif</div>
        </div>
        <button className="card mb-0 p-3" onClick={goAppts}>
          <div className={`text-2xl font-black ${pending ? "text-o" : ""}`}>{pending}</div>
          <div className="text-[11px] text-neutral-400">bekleyen talep</div>
        </button>
      </div>

      {todays.length > 0 && (
        <div className="card">
          <b className="mb-2 block text-sm">📅 Bugünkü dersler</b>
          {todays.map((a) => (
            <div key={a.RandevuID} className="flex justify-between py-1 text-sm">
              <span>
                <b className="font-mono">{a.Saat}</b> {a.AdSoyad}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CLS[a.Durum]}`}>{STATUS_LABEL[a.Durum]}</span>
            </div>
          ))}
        </div>
      )}

      {data.students.length > 4 && <input className="inp mb-3" placeholder="🔍 İsim veya kod ara" value={q} onChange={(e) => setQ(e.target.value)} />}
      {data.students.length === 0 && (
        <div className="card py-8 text-center">
          <div className="mb-2 text-4xl">👥</div>
          <p className="mb-4 text-sm text-neutral-400">Henüz öğrenci yok. İlk öğrencini ekleyerek başla.</p>
          <button className="pri px-6 py-3" onClick={() => setAdding(true)}>
            + Öğrenci ekle
          </button>
        </div>
      )}

      {list.map((s) => {
        const d = s.durum;
        const restDay = d.planCount === 0;
        const allDone = !restDay && d.doneCount >= d.planCount;
        return (
          <button key={s.ID} className="card block w-full text-left transition active:scale-[.99]" onClick={() => onOpen(s.ID)}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-neutral-800 text-sm font-black text-g">{initials(s.AdSoyad)}</span>
              <div className="min-w-0 flex-1">
                <b className="block truncate">{s.AdSoyad}</b>
                <div className="text-xs text-neutral-400">
                  {s.Hedef} · <span className="font-mono">{s.ErisimKodu}</span> · son aktivite {ago(d.lastActivity)}
                </div>
              </div>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${s.KalanDers <= 2 ? "bg-o/20 text-o" : "bg-neutral-800 text-neutral-300"}`}>
                {s.KalanDers}/{s.ToplamDers} ders
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <span className={`rounded-lg px-2 py-1.5 text-center ${d.mealCount ? "bg-g/10 text-g" : "bg-neutral-800/60 text-neutral-500"}`}>🍽 {d.mealCount ? `${d.kcal} kcal` : "öğün yok"}</span>
              <span className={`rounded-lg px-2 py-1.5 text-center ${allDone ? "bg-g/10 text-g" : d.doneCount ? "bg-amber-400/10 text-amber-300" : "bg-neutral-800/60 text-neutral-500"}`}>
                🏋️ {restDay ? "dinlenme" : `${d.doneCount}/${d.planCount}${allDone ? " ✓" : ""}`}
              </span>
              <span className={`rounded-lg px-2 py-1.5 text-center ${d.water ? "bg-sky-400/10 text-sky-300" : "bg-neutral-800/60 text-neutral-500"}`}>💧 {d.water.toFixed(2)} L</span>
            </div>
          </button>
        );
      })}

      {adding && (
        <Sheet title="Yeni öğrenci" onClose={() => setAdding(false)}>
          <StudentForm
            onSaved={() => {
              setAdding(false);
              reload();
            }}
          />
        </Sheet>
      )}
    </>
  );
}

const MON = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

function Appointments({ data, reload, onUpdate }: { data: CoachDashboard; reload: () => void; onUpdate: (l: Appointment[]) => void }) {
  const list = data.appointments;
  const t = today(), now = nowHm();
  const isPast = (a: Appointment) => a.Tarih < t || (a.Tarih === t && a.Saat < now);
  const groups = {
    pending: list.filter((a) => a.Durum === "Bekliyor"),
    todo: list.filter((a) => a.Durum === "Onayli" && isPast(a)),
    history: list.filter((a) => a.Durum === "Tamamlandi" || a.Durum === "Iptal").reverse(),
  };
  const [seg, setSeg] = useState<"calendar" | keyof typeof groups>(groups.pending.length ? "pending" : "calendar");
  const [day, setDay] = useState(t);
  const [adding, setAdding] = useState(false);

  async function set(a: Appointment, status: Status, msg: string) {
    if (status === "Iptal" && !confirm(`${a.AdSoyad} – ${prettyDay(a.Tarih)} ${a.Saat} randevusu iptal edilsin mi?`)) return;
    // İyimser: kart hemen yeni durumuna geçer; hata olursa sunucudan tazelenir
    onUpdate(list.map((x) => (x.RandevuID === a.RandevuID ? { ...x, Durum: status } : x)));
    await run(() => api<{ KalanDers: number }>("coach.setAppointment", { id: a.RandevuID, status }), msg);
    reload();
  }

  const dayList = list.filter((a) => a.Tarih === day && a.Durum !== "Iptal").sort((x, y) => x.Saat.localeCompare(y.Saat));
  const cancelled = list.filter((a) => a.Tarih === day && a.Durum === "Iptal").length;
  const shown = seg === "calendar" ? [] : groups[seg];

  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <h1 className="h-title">Randevular</h1>
        <button className="grid h-10 w-10 place-items-center rounded-full bg-g text-black active:scale-90" onClick={() => setAdding(true)} aria-label="Randevu ekle">
          <IPlus />
        </button>
      </div>
      <Tabs<"calendar" | keyof typeof groups>
        value={seg}
        onChange={setSeg}
        items={[
          ["calendar", "Takvim"],
          ["pending", `Talepler${groups.pending.length ? ` (${groups.pending.length})` : ""}`],
          ["todo", `İşaretle${groups.todo.length ? ` (${groups.todo.length})` : ""}`],
          ["history", "Geçmiş"],
        ]}
      />

      {seg === "calendar" ? (
        <>
          <div className="card">
            <MonthCalendar
              value={day}
              onChange={setDay}
              dots={(d) => {
                const l = list.filter((a) => a.Tarih === d);
                const out: Dot[] = [];
                if (l.some((a) => a.Durum === "Bekliyor")) out.push("o");
                if (l.some((a) => a.Durum === "Onayli")) out.push("g");
                if (l.some((a) => a.Durum === "Tamamlandi")) out.push("s");
                return out;
              }}
            />
            <div className="mt-2 flex justify-center gap-4 text-[11px] text-neutral-500">
              <span><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-o align-middle" />talep</span>
              <span><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-g align-middle" />onaylı</span>
              <span><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-sky-400 align-middle" />tamamlandı</span>
            </div>
          </div>
          <div className="mb-2 mt-4 flex items-center justify-between px-1">
            <b className="text-lg">{prettyDay(day)}</b>
            <button className="flex items-center gap-1 rounded-full bg-g/15 px-3 py-1.5 text-sm font-semibold text-g active:scale-95" onClick={() => setAdding(true)}>
              <IPlus size={16} /> Ekle
            </button>
          </div>
          {dayList.length === 0 ? (
            <div className="card py-6 text-center text-sm text-neutral-500">
              Bu gün ders yok.
              <button className="mt-3 block w-full text-g" onClick={() => setAdding(true)}>
                + {prettyDay(day)} için randevu ekle
              </button>
            </div>
          ) : (
            <div className="relative space-y-2 pl-[4.75rem]">
              <div className="absolute bottom-2 left-[3.86rem] top-2 w-px bg-neutral-800" />
              {dayList.map((a) => (
                <div key={a.RandevuID} className="relative">
                  <div className="absolute -left-[4.75rem] top-3 w-[3.1rem] text-right text-sm font-bold tabular-nums">{a.Saat}</div>
                  <span className={`absolute -left-[1.2rem] top-[1.1rem] h-2.5 w-2.5 rounded-full ring-4 ring-[#0d0f0e] ${a.Durum === "Bekliyor" ? "bg-o" : a.Durum === "Onayli" ? "bg-g" : "bg-sky-400"}`} />
                  <ApptCard a={a} set={set} compact />
                </div>
              ))}
            </div>
          )}
          {cancelled > 0 && <p className="mt-2 text-center text-xs text-neutral-600">{cancelled} iptal edilmiş randevu gizlendi</p>}
        </>
      ) : (
        <>
          {seg === "todo" && shown.length > 0 && <p className="mb-2 text-xs text-neutral-400">Saati geçmiş onaylı dersler. Yapıldıysa “Tamamlandı” işaretle; paketten 1 ders otomatik düşer.</p>}
          {shown.length === 0 && <Empty icon="📭" text={{ pending: "Bekleyen talep yok.", todo: "İşaretlenecek ders yok.", history: "Geçmiş kayıt yok." }[seg]} />}
          {shown.map((a) => (
            <ApptCard key={a.RandevuID} a={a} set={set} />
          ))}
        </>
      )}

      {adding && (
        <Sheet title="Yeni randevu" onClose={() => setAdding(false)}>
          <NewAppointment
            students={data.students}
            initialDate={seg === "calendar" ? day : t}
            appointments={list}
            availability={data.availability}
            onCreated={(a) => {
              onUpdate([...list, a]);
              setAdding(false);
              setDay(a.Tarih);
              setSeg("calendar");
              reload();
            }}
          />
        </Sheet>
      )}
    </>
  );
}

function ApptCard({ a, set, compact }: { a: Appointment; set: (a: Appointment, s: Status, msg: string) => Promise<void>; compact?: boolean }) {
  return (
    <div className="card mb-0 p-3 [&+&]:mt-2">
      <div className="mb-2 flex items-start gap-3">
        {!compact && (
          <div className="w-12 shrink-0 overflow-hidden rounded-xl bg-neutral-800 text-center">
            <div className="bg-o py-0.5 text-[9px] font-bold uppercase text-black">{MON[Number(a.Tarih.slice(5, 7)) - 1]}</div>
            <div className="py-0.5 text-lg font-black">{Number(a.Tarih.slice(8))}</div>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <b className="block truncate">{a.AdSoyad}</b>
          {!compact && (
            <div className="text-sm text-neutral-400">
              {prettyDay(a.Tarih)} · <b className="tabular-nums text-neutral-200">{a.Saat}</b>
            </div>
          )}
          {a.Not && <div className="mt-0.5 truncate text-xs italic text-neutral-500">“{a.Not}”</div>}
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STATUS_CLS[a.Durum]}`}>{STATUS_LABEL[a.Durum]}</span>
      </div>
      <div className="flex gap-2">
        {a.Durum === "Bekliyor" && (
          <>
            <AsyncButton className="pri flex-1 text-sm" onClick={() => set(a, "Onayli", "Onaylandı")}>
              ✓ Onayla
            </AsyncButton>
            <AsyncButton className="btn flex-1 text-sm text-red-400" onClick={() => set(a, "Iptal", "Reddedildi")}>
              Reddet
            </AsyncButton>
          </>
        )}
        {a.Durum === "Onayli" && (
          <>
            <AsyncButton className="pri flex-1 text-sm" onClick={() => set(a, "Tamamlandi", "Ders tamamlandı, paketten düşüldü")}>
              ✓ Tamamlandı
            </AsyncButton>
            <AsyncButton className="btn text-sm text-red-400" onClick={() => set(a, "Iptal", "İptal edildi")}>
              İptal
            </AsyncButton>
          </>
        )}
        {a.Durum === "Tamamlandi" && (
          <AsyncButton className="btn text-xs" onClick={() => set(a, "Onayli", "Geri alındı, ders iade edildi")}>
            ↺ Geri al
          </AsyncButton>
        )}
      </div>
    </div>
  );
}

type Slot = Availability & { key: number };
let sk = 0;

function Settings({ data, onAvail }: { data: CoachDashboard; onAvail: (a: Availability[]) => void }) {
  const [slots, setSlots] = useState<Slot[]>(() => data.availability.map((a) => ({ ...a, key: ++sk })));
  const demo = getConn()?.mode === "demo";
  const byDay = useMemo(() => WEEK.map((g) => [g, slots.filter((s) => s.Gun === g)] as const), [slots]);
  const patch = (key: number, p: Partial<Slot>) => setSlots(slots.map((s) => (s.key === key ? { ...s, ...p } : s)));

  return (
    <>
      <h1 className="h-title mb-3">Ayarlar</h1>
      <div className="card">
        <b className="block">🗓 Haftalık müsaitlik</b>
        <p className="mb-3 text-xs text-neutral-400">Öğrenciler bu saat aralıklarındaki boş slotlardan randevu talep eder.</p>
        {byDay.map(([g, list]) => (
          <div key={g} className="border-t border-neutral-800 py-2">
            <div className="flex items-center justify-between">
              <b className={`text-sm ${list.length ? "" : "text-neutral-500"}`}>{g}</b>
              <button className="text-xs text-g" onClick={() => setSlots([...slots, { key: ++sk, Gun: g, Baslangic: "09:00", Bitis: "12:00", SlotDakika: 60 }])}>
                + aralık
              </button>
            </div>
            {list.map((s) => (
              <div key={s.key} className="mt-2 flex items-center gap-1.5">
                <input type="time" className="inp min-w-0 flex-1 p-2 text-sm" value={s.Baslangic} onChange={(e) => patch(s.key, { Baslangic: e.target.value })} />
                <span className="text-neutral-500">–</span>
                <input type="time" className="inp min-w-0 flex-1 p-2 text-sm" value={s.Bitis} onChange={(e) => patch(s.key, { Bitis: e.target.value })} />
                <select className="inp w-auto shrink-0 p-1.5 text-sm" value={s.SlotDakika} onChange={(e) => patch(s.key, { SlotDakika: Number(e.target.value) })}>
                  {[30, 45, 60, 90].map((m) => (
                    <option key={m} value={m}>
                      {m} dk
                    </option>
                  ))}
                </select>
                <button className="btn shrink-0 px-2.5 text-red-400" onClick={() => setSlots(slots.filter((x) => x.key !== s.key))} aria-label="Sil">
                  ✕
                </button>
              </div>
            ))}
          </div>
        ))}
        <div className="mb-3 mt-1 flex flex-wrap gap-1.5 border-t border-neutral-800 pt-3">
          <span className="text-xs text-neutral-500">Hızlı:</span>
          <button
            className="chip text-xs"
            onClick={() => setSlots(WEEK.slice(0, 5).flatMap((g) => [{ key: ++sk, Gun: g, Baslangic: "09:00", Bitis: "12:00", SlotDakika: 60 }, { key: ++sk, Gun: g, Baslangic: "17:00", Bitis: "21:00", SlotDakika: 60 }]))}
          >
            Hafta içi 09-12 & 17-21
          </button>
          <button className="chip text-xs" onClick={() => setSlots([])}>
            Temizle
          </button>
        </div>
        <AsyncButton
          className="pri w-full"
          onClick={async () => {
            const r = await run(() => api<Availability[]>("coach.saveAvailability", { slots: slots.map(({ key, ...s }) => s) }), "Müsaitlik kaydedildi");
            if (r) onAvail(r);
          }}
        >
          Müsaitliği kaydet
        </AsyncButton>
        <p className="mt-2 text-center text-[11px] text-neutral-500">
          Özet: {byDay.filter(([, l]) => l.length).map(([g, l]) => `${SHORT[g]} ${l.map((s) => `${s.Baslangic}-${s.Bitis}`).join(", ")}`).join(" · ") || "müsaitlik yok"}
        </p>
      </div>

      <div className="card">
        <b className="mb-1 block">🔐 Hesap bilgileri</b>
        <p className="mb-3 text-xs text-neutral-400">
          Kullanıcı adın: <b className="text-neutral-200">{data.username ?? "—"}</b>. Değiştirdiğinde diğer cihazlardaki antrenör oturumları kapanır.
        </p>
        {demo ? <p className="text-xs text-neutral-500">Deneme modunda hesap değiştirilemez.</p> : <AccountForm initialUser={data.username} onDone={() => {}} />}
      </div>

      <div className="flex gap-2">
        <button className="btn flex-1 py-3" onClick={() => confirm("Çıkış yapılsın mı?") && setSession(null)}>
          Çıkış yap
        </button>
        {demo && (
          <button
            className="btn flex-1 py-3 text-red-400"
            onClick={() => {
              if (confirm("Örnek veriler sıfırlansın mı?")) {
                resetDemo();
                setSession(null);
              }
            }}
          >
            Örnek verileri sıfırla
          </button>
        )}
      </div>
    </>
  );
}

/** Kullanıcı adı / şifre belirleme formu (ilk kurulum ve Ayarlar) */
function AccountForm({ forced, initialUser, onDone }: { forced?: boolean; initialUser?: string; onDone: () => void }) {
  const [f, setF] = useState({ currentPassword: forced ? "1234" : "", newUsername: forced ? "" : initialUser ?? "", newPassword: "", repeat: "" });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const type = show ? "text" : "password";
  async function save() {
    if (busy) return;
    if (f.newUsername.trim().length < 3) return toast("Kullanıcı adı en az 3 karakter olmalı.", true);
    if (f.newPassword.length < 6) return toast("Şifre en az 6 karakter olmalı.", true);
    if (f.newPassword !== f.repeat) return toast("Şifreler aynı değil.", true);
    setBusy(true);
    const r = await run(() => api<{ username: string }>("coach.changeCredentials", { currentPassword: f.currentPassword, newUsername: f.newUsername.trim(), newPassword: f.newPassword }), "Hesap bilgileri kaydedildi ✓");
    setBusy(false);
    if (r) {
      setF({ currentPassword: "", newUsername: r.username, newPassword: "", repeat: "" });
      onDone();
    }
  }
  return (
    <form
      className={forced ? "card" : ""}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Field label={forced ? "Şu anki şifre (az önce girdiğin)" : "Mevcut şifre"}>
        <input className="inp" type={type} autoComplete="current-password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} />
      </Field>
      <Field label="Kullanıcı adı" hint="Harf, rakam, nokta, tire. Boşluk yok. Girişte büyük/küçük harf fark etmez.">
        <input
          className="inp"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="ör. omerhoca"
          value={f.newUsername}
          onChange={(e) => setF({ ...f, newUsername: e.target.value.replace(/\s/g, "") })}
        />
      </Field>
      <Field label="Yeni şifre (en az 6 karakter)">
        <input className="inp" type={type} name="new-password" autoComplete="new-password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} />
      </Field>
      <Field label="Yeni şifre (tekrar)">
        <input className="inp" type={type} autoComplete="new-password" value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })} />
      </Field>
      <label className="mb-3 flex items-center gap-2 text-sm text-neutral-400">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Şifreleri göster
      </label>
      <button className="pri w-full py-3" disabled={busy}>
        {busy ? <Spinner /> : forced ? "Kaydet ve devam et" : "Hesap bilgilerini kaydet"}
      </button>
    </form>
  );
}
