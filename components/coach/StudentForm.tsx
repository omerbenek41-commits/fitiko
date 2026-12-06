"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { GOALS, Student } from "@/lib/types";
import { AsyncButton, Field, copyText, run } from "../ui";

const randCode = () => {
  const ch = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => ch[Math.floor(Math.random() * ch.length)]).join("");
};

/** Yeni öğrenci ekleme / düzenleme formu */
export default function StudentForm({ initial, onSaved }: { initial?: Student; onSaved: (s: Student) => void }) {
  const [f, setF] = useState({
    AdSoyad: initial?.AdSoyad ?? "",
    Yas: initial?.Yas ? String(initial.Yas) : "",
    Boy: initial?.Boy ? String(initial.Boy) : "",
    BaslangicKilo: initial?.BaslangicKilo ? String(initial.BaslangicKilo) : "",
    Hedef: initial?.Hedef ?? "Kilo Verme",
    KalanDers: String(initial?.KalanDers ?? 12),
    ToplamDers: String(initial?.ToplamDers ?? 12),
    ErisimKodu: initial?.ErisimKodu ?? "",
  });
  const [created, setCreated] = useState<Student | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  if (created)
    return (
      <div className="pb-4 text-center">
        <div className="mb-2 text-4xl">🎉</div>
        <b className="text-lg">{created.AdSoyad} eklendi</b>
        <p className="mt-1 text-sm text-neutral-400">Öğrencinin giriş kodu:</p>
        <div className="my-3 font-mono text-4xl font-black tracking-[0.3em] text-g">{created.ErisimKodu}</div>
        <div className="flex gap-2">
          <button className="btn flex-1" onClick={() => copyText(created.ErisimKodu, "Kod kopyalandı")}>
            📋 Kopyala
          </button>
          <button
            className="btn flex-1"
            onClick={() => {
              const text = `Merhaba ${created.AdSoyad.split(" ")[0]}! PT-Flow giriş kodun: ${created.ErisimKodu}\n${location.origin}${location.pathname}`;
              if (navigator.share) navigator.share({ text }).catch(() => {});
              else copyText(text, "Mesaj kopyalandı");
            }}
          >
            📤 Paylaş
          </button>
        </div>
        <button className="pri mt-3 w-full" onClick={() => onSaved(created)}>
          Tamam
        </button>
      </div>
    );

  async function save() {
    const s = await run(() => api<Student>("coach.saveStudent", { student: { ...f, ID: initial?.ID } }), initial ? "Kaydedildi" : undefined);
    if (!s) return;
    if (initial) onSaved(s);
    else setCreated(s);
  }

  const lessonsChanged = initial && Number(f.KalanDers) !== initial.KalanDers;

  return (
    <div className="pb-2">
      <Field label="Ad Soyad *">
        <input className="inp" value={f.AdSoyad} onChange={set("AdSoyad")} placeholder="Ayşe Kaya" autoFocus={!initial} />
      </Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Yaş">
          <input className="inp" inputMode="numeric" value={f.Yas} onChange={set("Yas")} />
        </Field>
        <Field label="Boy (cm)">
          <input className="inp" inputMode="numeric" value={f.Boy} onChange={set("Boy")} />
        </Field>
        <Field label="Başl. kilo">
          <input className="inp" inputMode="decimal" value={f.BaslangicKilo} onChange={set("BaslangicKilo")} />
        </Field>
      </div>
      <Field label="Hedef">
        <div className="flex flex-wrap gap-2">
          {GOALS.map((g) => (
            <button key={g} type="button" className={`chip ${f.Hedef === g ? "chip-on" : ""}`} onClick={() => setF({ ...f, Hedef: g })}>
              {g}
            </button>
          ))}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Kalan ders">
          <input className="inp" inputMode="numeric" value={f.KalanDers} onChange={set("KalanDers")} />
        </Field>
        <Field label="Paket (toplam ders)">
          <input className="inp" inputMode="numeric" value={f.ToplamDers} onChange={set("ToplamDers")} />
        </Field>
      </div>
      {initial && (
        <div className="-mt-1 mb-3 flex flex-wrap gap-2">
          {[8, 12, 16, 24].map((n) => (
            <button key={n} type="button" className="chip" onClick={() => setF({ ...f, KalanDers: String(n), ToplamDers: String(n) })}>
              Yeni {n}'lı paket
            </button>
          ))}
        </div>
      )}
      {lessonsChanged && <p className="-mt-2 mb-3 text-xs text-amber-300">Kalan ders elle değiştirildi.</p>}
      <Field label="Erişim kodu" hint="Boş bırakırsan soyadından otomatik üretilir (ör. KAYA42).">
        <div className="flex gap-2">
          <input
            className="inp font-mono uppercase tracking-widest"
            maxLength={6}
            placeholder="Otomatik"
            value={f.ErisimKodu}
            onChange={(e) => setF({ ...f, ErisimKodu: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })}
          />
          <button type="button" className="btn" title="Rastgele üret" onClick={() => setF({ ...f, ErisimKodu: randCode() })}>
            🎲
          </button>
        </div>
      </Field>
      <AsyncButton className="pri w-full py-3" onClick={save}>
        {initial ? "Kaydet" : "Öğrenciyi ekle"}
      </AsyncButton>
    </div>
  );
}
