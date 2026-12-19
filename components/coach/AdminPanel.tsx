"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { ago } from "@/lib/date";
import type { AdminOverview, CoachAccount, OverviewStudent } from "@/lib/types";
import { AsyncButton, Empty, ErrorBox, Field, Sheet, Skeleton, copyText, run, useCached } from "../ui";
import { IChevR, IPlus, IShield, IUsers } from "../icons";
import { initials } from "./NewAppointment";
import { avatarStyle } from "./CoachApp";

/** Yönetici paneli: hoca ekle / düzenle / pasifleştir / sil, hocaları ve öğrencilerini listele, öğrenci taşı */
export default function AdminPanel() {
  const { data, error, loading, reload } = useCached<AdminOverview>("admin.overview");
  const [edit, setEdit] = useState<CoachAccount | "new" | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  if (loading && !data) return <Skeleton />;
  if (!data) return <ErrorBox text={error || "Bu ekran için Code.gs'nin yeni sürümü gerekli."} retry={() => reload(false)} />;

  const all = data.coaches.reduce((n, c) => n + c.students.length, data.admin.students.length);
  const active = data.coaches.filter((c) => c.Aktif).length;
  const targets = [{ ID: data.admin.ID, AdSoyad: `${data.admin.AdSoyad} (yönetici)` }, ...data.coaches.map((c) => ({ ID: c.ID, AdSoyad: c.AdSoyad }))];

  return (
    <>
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <div className="text-[13px] font-semibold uppercase tracking-wide text-neutral-500">Yönetici</div>
          <h1 className="h-title">Hocalar</h1>
        </div>
        <button className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-g px-4 font-bold text-black transition active:scale-95" onClick={() => setEdit("new")}>
          <IPlus />
          Hoca ekle
        </button>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2">
        {(
          [
            [data.coaches.length, "hoca"],
            [active, "aktif hoca"],
            [all, "toplam öğrenci"],
          ] as const
        ).map(([v, l]) => (
          <div key={l} className="rounded-[18px] border border-white/[0.06] bg-neutral-900 p-3">
            <div className="text-[22px] font-black leading-none tabular-nums">{v}</div>
            <div className="mt-1 text-[11.5px] text-neutral-400">{l}</div>
          </div>
        ))}
      </div>

      {data.coaches.length === 0 && (
        <div className="card mb-3 py-8 text-center">
          <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-g/10 text-g">
            <IShield size={28} />
          </div>
          <b className="mb-1 block text-lg">Henüz hoca yok</b>
          <p className="mx-auto mb-4 max-w-xs text-sm text-neutral-400">Hoca eklediğinde ona bir kullanıcı adı ve şifre verirsin. Hoca girip kendi öğrencilerini yönetir.</p>
          <button className="pri px-6 py-3" onClick={() => setEdit("new")}>
            + Hoca ekle
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
        {data.coaches.map((c) => (
          <CoachCard
            key={c.ID}
            title={c.AdSoyad}
            sub={`@${c.KullaniciAdi}${c.Telefon ? " · " + c.Telefon : ""}`}
            badge={c.Aktif ? null : "Pasif"}
            students={c.students}
            open={open === c.ID}
            onToggle={() => setOpen(open === c.ID ? null : c.ID)}
            onEdit={() => setEdit(c)}
            targets={targets}
            ownerId={c.ID}
            reload={reload}
          />
        ))}
        <CoachCard
          title="Senin öğrencilerin"
          sub={`@${data.admin.AdSoyad} · yönetici`}
          badge={null}
          students={data.admin.students}
          open={open === data.admin.ID}
          onToggle={() => setOpen(open === data.admin.ID ? null : data.admin.ID)}
          targets={targets}
          ownerId={data.admin.ID}
          reload={reload}
        />
      </div>

      {edit && (
        <Sheet title={edit === "new" ? "Yeni hoca" : "Hocayı düzenle"} onClose={() => setEdit(null)}>
          <CoachForm
            initial={edit === "new" ? undefined : edit}
            studentCount={edit === "new" ? 0 : data.coaches.find((c) => c.ID === edit.ID)?.students.length ?? 0}
            onDone={() => {
              setEdit(null);
              reload(true);
            }}
          />
        </Sheet>
      )}
    </>
  );
}

function CoachCard({
  title,
  sub,
  badge,
  students,
  open,
  onToggle,
  onEdit,
  targets,
  ownerId,
  reload,
}: {
  title: string;
  sub: string;
  badge: string | null;
  students: OverviewStudent[];
  open: boolean;
  onToggle: () => void;
  onEdit?: () => void;
  targets: { ID: string; AdSoyad: string }[];
  ownerId: string;
  reload: (silent?: boolean) => void;
}) {
  return (
    <div className="card mb-0 min-w-0">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-sm font-black" style={avatarStyle(title)}>
          {initials(title)}
        </span>
        <button className="min-w-0 flex-1 text-left" onClick={onToggle}>
          <b className="flex items-center gap-2 truncate text-[16px]">
            {title}
            {badge && <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-red-400">{badge}</span>}
          </b>
          <div className="truncate text-xs text-neutral-400">{sub}</div>
        </button>
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-neutral-800 px-2.5 py-1 text-xs font-semibold text-neutral-300">
          <IUsers size={13} />
          {students.length}
        </span>
        {onEdit && (
          <button className="btn shrink-0 px-3 py-1.5 text-xs" onClick={onEdit}>
            Düzenle
          </button>
        )}
      </div>
      <button className="mt-2 flex w-full items-center justify-between rounded-xl bg-neutral-800/50 px-3 py-2 text-xs font-semibold text-neutral-400" onClick={onToggle}>
        {open ? "Öğrencileri gizle" : `Öğrencileri göster (${students.length})`}
        <IChevR size={14} className={`transition ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <ul className="mt-2 divide-y divide-white/[0.05]">
          {students.length === 0 && <Empty icon="🧑‍🎓" text="Öğrenci yok." />}
          {students.map((s) => (
            <li key={s.ID} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <b className="block truncate text-sm">{s.AdSoyad}</b>
                <div className="truncate text-[11.5px] text-neutral-500">
                  <button className="font-mono text-neutral-300 underline decoration-dotted" onClick={() => copyText(s.ErisimKodu, "Kod kopyalandı")}>
                    {s.ErisimKodu}
                  </button>{" "}
                  · {s.KalanDers}/{s.ToplamDers} ders · {ago(s.lastActivity)}
                </div>
              </div>
              <select
                className="inp w-auto max-w-[9.5rem] py-1.5 text-xs"
                value={ownerId}
                aria-label={`${s.AdSoyad} için hoca`}
                onChange={async (e) => {
                  const to = e.target.value;
                  const name = targets.find((t) => t.ID === to)?.AdSoyad;
                  if (!confirm(`${s.AdSoyad}, ${name} hocaya taşınsın mı?`)) return;
                  const r = await run(() => api("admin.moveStudent", { studentId: s.ID, coachId: to }), "Öğrenci taşındı ✓");
                  if (r) reload(true);
                }}
              >
                {targets.map((t) => (
                  <option key={t.ID} value={t.ID}>
                    {t.AdSoyad}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CoachForm({ initial, studentCount, onDone }: { initial?: CoachAccount; studentCount: number; onDone: () => void }) {
  const [f, setF] = useState({
    AdSoyad: initial?.AdSoyad ?? "",
    KullaniciAdi: initial?.KullaniciAdi ?? "",
    Telefon: initial?.Telefon ?? "",
    Sifre: "",
    Aktif: initial ? initial.Aktif : true,
  });
  const [show, setShow] = useState(!initial);
  const [saved, setSaved] = useState<{ user: string; pass: string } | null>(null);

  if (saved)
    return (
      <div className="pb-4 text-center">
        <div className="mb-2 text-4xl">✅</div>
        <b className="text-lg">Hoca kaydedildi</b>
        <p className="mt-1 text-sm text-neutral-400">Giriş bilgilerini hocaya ilet:</p>
        <div className="my-3 rounded-2xl bg-neutral-800 p-3 font-mono text-lg">
          {saved.user}
          {saved.pass ? <div className="text-g">{saved.pass}</div> : null}
        </div>
        <div className="flex gap-2">
          <button className="btn flex-1" onClick={() => copyText(`Fitiko giriş\nKullanıcı adı: ${saved.user}${saved.pass ? "\nŞifre: " + saved.pass : ""}`, "Kopyalandı")}>
            📋 Kopyala
          </button>
          <button className="pri flex-1" onClick={onDone}>
            Tamam
          </button>
        </div>
      </div>
    );

  return (
    <div>
      <Field label="Ad Soyad">
        <input className="inp" value={f.AdSoyad} onChange={(e) => setF({ ...f, AdSoyad: e.target.value })} placeholder="ör. Ali Yılmaz" />
      </Field>
      <Field label="Kullanıcı adı" hint="Harf, rakam, nokta, tire. Boşluk yok.">
        <input
          className="inp"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={f.KullaniciAdi}
          onChange={(e) => setF({ ...f, KullaniciAdi: e.target.value.replace(/\s/g, "").toLocaleLowerCase("tr") })}
          placeholder="ör. alihoca"
        />
      </Field>
      <Field label={initial ? "Yeni şifre (boş bırakırsan değişmez)" : "Şifre (en az 6 karakter)"}>
        <div className="relative">
          <input className="inp pr-16" type={show ? "text" : "password"} autoComplete="new-password" value={f.Sifre} onChange={(e) => setF({ ...f, Sifre: e.target.value })} />
          <button type="button" className="absolute inset-y-0 right-2 px-2 text-xs text-neutral-400" onClick={() => setShow(!show)}>
            {show ? "Gizle" : "Göster"}
          </button>
        </div>
      </Field>
      <Field label="Telefon (isteğe bağlı)">
        <input className="inp" inputMode="tel" value={f.Telefon} onChange={(e) => setF({ ...f, Telefon: e.target.value })} />
      </Field>
      {initial && (
        <label className="mb-4 flex items-center justify-between rounded-xl bg-neutral-800/60 px-3 py-3 text-sm">
          <span>
            Hesap aktif
            <span className="block text-xs text-neutral-500">Pasif hoca giriş yapamaz, açık oturumu kapanır.</span>
          </span>
          <input type="checkbox" className="h-5 w-5 accent-[#34d27b]" checked={f.Aktif} onChange={(e) => setF({ ...f, Aktif: e.target.checked })} />
        </label>
      )}
      <AsyncButton
        className="pri w-full py-3"
        onClick={async () => {
          const r = await run(() => api<CoachAccount>("admin.saveCoach", { coach: { ...f, ID: initial?.ID } }));
          if (r) setSaved({ user: r.KullaniciAdi, pass: f.Sifre });
        }}
      >
        {initial ? "Kaydet" : "Hocayı ekle"}
      </AsyncButton>
      {initial && (
        <AsyncButton
          className="btn mt-2 w-full py-3 text-red-400"
          onClick={async () => {
            const msg = studentCount
              ? `${initial.AdSoyad} silinsin mi? ${studentCount} öğrencisi sana (yöneticiye) geçecek.`
              : `${initial.AdSoyad} silinsin mi?`;
            if (!confirm(msg)) return;
            const r = await run(() => api("admin.deleteCoach", { id: initial.ID }), "Hoca silindi");
            if (r) onDone();
          }}
        >
          Hocayı sil
        </AsyncButton>
      )}
    </div>
  );
}
