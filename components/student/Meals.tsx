"use client";
import { useMemo, useState } from "react";
import { api, pendingWrites } from "@/lib/api";
import { FOODS } from "@/lib/foods";
import { addDays, prettyDay, today } from "@/lib/date";
import { MEALS, type Meal } from "@/lib/types";
import { AsyncButton, Bar, Field, Sheet, run, toast } from "../ui";
import { type Ctx, waterGoal } from "./StudentApp";

const ICON: Record<string, string> = { Kahvaltı: "🍳", Öğle: "🥗", Akşam: "🍽", "Ara Öğün": "🍎" };

export default function Meals({ ctx }: { ctx: Ctx }) {
  const { data, date, setDate } = ctx;
  const s = data.student;
  const [adding, setAdding] = useState<string | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const food = data.meals.filter((m) => m.OgunTipi !== "Su");
  const kcal = food.reduce((a, m) => a + m.Kalori, 0);
  const protein = food.reduce((a, m) => a + m.Protein, 0);
  const water = Math.max(0, data.meals.reduce((a, m) => a + m.SuLitre, 0));
  const wg = waterGoal(s.GuncelKilo);
  const stale = data.date !== date;

  async function addWater(ml: number) {
    if (stale) return; // önceki günün verisi ekrandayken kayıt yanlış güne yazılmasın
    // İyimser güncelleme: sayaç hemen değişir, sunucu arkada kaydeder
    const tmp: Meal = { KayitID: "tmp" + Date.now(), Tarih: date, OgrenciID: s.ID, OgunTipi: "Su", Aciklama: "", Kalori: 0, Protein: 0, SuLitre: ml / 1000, Zaman: new Date().toISOString() };
    if (ml > 0) ctx.update((d) => ({ ...d, meals: [...d.meals, tmp] }));
    else {
      const lastW = [...data.meals].reverse().find((m) => m.OgunTipi === "Su");
      if (!lastW) return;
      ctx.update((d) => ({ ...d, meals: d.meals.filter((m) => m.KayitID !== lastW.KayitID) }));
    }
    await run(() => api("student.water", { Tarih: date, ml }));
    // Hızlı ardışık dokunuşlarda her seferinde yeniden yükleme yapma; sıra bitince bir kez tazele
    if (pendingWrites() === 0) ctx.reload();
  }

  async function del(m: Meal) {
    if (stale) return;
    if (!confirm(`"${m.Aciklama}" silinsin mi?`)) return;
    if (m.KayitID.startsWith("tmp")) return toast("Kaydediliyor, birazdan tekrar dene.");
    ctx.update((d) => ({ ...d, meals: d.meals.filter((x) => x.KayitID !== m.KayitID) }));
    await run(() => api("student.deleteMeal", { id: m.KayitID }), "Silindi");
    if (pendingWrites() === 0) ctx.reload();
  }

  const glasses = Math.round(water / 0.25);
  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <button className="btn px-3" onClick={() => setDate(addDays(date, -1))} aria-label="Önceki gün">
          ‹
        </button>
        <h1 className="text-xl font-extrabold">{prettyDay(date)}</h1>
        <button className="btn px-3" disabled={date >= today()} onClick={() => setDate(addDays(date, 1))} aria-label="Sonraki gün">
          ›
        </button>
      </div>

      <div className={`transition ${stale ? "opacity-50" : ""}`}>
        <div className="card">
          <div className="mb-1 flex justify-between text-sm">
            <b>🔥 Kalori</b>
            <span className={kcal > s.HedefKalori * 1.05 ? "text-o" : "text-neutral-300"}>
              {Math.round(kcal)} / {s.HedefKalori} kcal
            </span>
          </div>
          <Bar v={kcal} max={s.HedefKalori} color={kcal > s.HedefKalori * 1.05 ? "#ff8a3d" : "#34d27b"} />
          <div className="mb-1 mt-3 flex justify-between text-sm">
            <b>🥩 Protein</b>
            <span className="text-neutral-300">
              {Math.round(protein)} / {s.HedefProtein} g
            </span>
          </div>
          <Bar v={protein} max={s.HedefProtein} color="#f472b6" />
          <div className="mt-2 text-xs text-neutral-500">
            Hedef makrolar: K {s.HedefKarbonhidrat} g · Y {s.HedefYag} g · Kalan: {Math.max(0, s.HedefKalori - Math.round(kcal))} kcal
          </div>
        </div>

        <div className="card">
          <div className="mb-2 flex items-center justify-between">
            <b>💧 Su</b>
            <span className="text-sm">
              <b className="text-sky-300">{water.toFixed(2)} L</b> <span className="text-neutral-500">/ {wg} L</span>
            </span>
          </div>
          <div className="mb-3 flex flex-wrap gap-1">
            {Array.from({ length: Math.max(Math.round(wg / 0.25), glasses) }, (_, i) => (
              <span key={i} className={`h-6 w-4 rounded-b-md border ${i < glasses ? "border-sky-400 bg-sky-400/70" : "border-neutral-700"}`} />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button className="btn text-sm" disabled={stale || water <= 0} onClick={() => addWater(-250)}>
              − 250 ml
            </button>
            <button className="rounded-xl bg-sky-400 px-3 py-2 font-bold text-black active:scale-95 disabled:opacity-40" disabled={stale} onClick={() => addWater(250)}>
              + 250 ml
            </button>
            <button className="rounded-xl bg-sky-400/80 px-3 py-2 font-bold text-black active:scale-95 disabled:opacity-40" disabled={stale} onClick={() => addWater(500)}>
              + 500 ml
            </button>
          </div>
        </div>

        {s.OgunPlani && (
          <div className="card">
            <button className="flex w-full items-center justify-between" onClick={() => setPlanOpen(!planOpen)}>
              <b>📝 Antrenörünün öğün planı</b>
              <span className="text-neutral-400">{planOpen ? "▲" : "▼"}</span>
            </button>
            {planOpen && <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-neutral-300">{s.OgunPlani}</div>}
          </div>
        )}

        {MEALS.map((t) => {
          const list = food.filter((m) => m.OgunTipi === t);
          const sum = list.reduce((a, m) => a + m.Kalori, 0);
          return (
            <div key={t} className="card p-3">
              <div className="flex items-center justify-between">
                <b>
                  {ICON[t]} {t}
                </b>
                <span className="text-xs text-neutral-400">{sum ? `${sum} kcal` : ""}</span>
              </div>
              {list.map((m) => (
                <div key={m.KayitID} className="mt-2 flex items-center justify-between gap-2 border-t border-neutral-800 pt-2 text-sm">
                  <div className="min-w-0">
                    <div className="truncate">{m.Aciklama}</div>
                    <div className="text-xs text-neutral-500">
                      {m.Kalori} kcal · {m.Protein} g protein
                    </div>
                  </div>
                  <button className="shrink-0 px-2 text-neutral-500" onClick={() => del(m)} aria-label="Sil">
                    ✕
                  </button>
                </div>
              ))}
              <button className="mt-2 w-full rounded-lg border border-dashed border-neutral-700 py-1.5 text-sm text-g disabled:opacity-40" disabled={stale} onClick={() => setAdding(t)}>
                + Ekle
              </button>
            </div>
          );
        })}
      </div>

      {adding && (
        <Sheet title={`${ICON[adding]} ${adding} ekle`} onClose={() => setAdding(null)}>
          <AddMeal
            type={adding}
            onSave={async (m) => {
              // İyimser ekleme: öğün hemen listede görünür, sunucu arkada kaydeder
              const tmpId = "tmp" + Date.now();
              const tmp: Meal = { KayitID: tmpId, Tarih: date, OgrenciID: s.ID, OgunTipi: adding, Aciklama: m.Aciklama, Kalori: m.Kalori, Protein: m.Protein, SuLitre: 0, Zaman: new Date().toISOString() };
              ctx.update((d) => ({ ...d, meals: [...d.meals, tmp] }));
              setAdding(null);
              const r = await run(() => api<Meal>("student.addMeal", { ...m, OgunTipi: tmp.OgunTipi, Tarih: date }), "Kaydedildi ✓");
              ctx.update((d) => ({ ...d, meals: r ? d.meals.map((x) => (x.KayitID === tmpId ? r : x)) : d.meals.filter((x) => x.KayitID !== tmpId) }));
            }}
          />
        </Sheet>
      )}
    </>
  );
}

function AddMeal({ type, onSave }: { type: string; onSave: (m: { Aciklama: string; Kalori: number; Protein: number }) => Promise<void> }) {
  const [desc, setDesc] = useState("");
  const [kcal, setKcal] = useState("");
  const [prot, setProt] = useState("");
  const [items, setItems] = useState<{ n: string; k: number; p: number }[]>([]);
  const q = desc.trim().toLocaleLowerCase("tr");
  const hits = useMemo(() => (q.length < 2 ? [] : FOODS.filter((f) => f.n.toLocaleLowerCase("tr").includes(q)).slice(0, 6)), [q]);

  // Hızlı seçim: porsiyon başına kalori/protein toplanır
  const pick = (f: (typeof FOODS)[number]) => {
    const r = f.s / 100;
    const next = [...items, { n: f.n, k: Math.round(f.k * r), p: Math.round(f.p * r * 10) / 10 }];
    setItems(next);
    setDesc("");
    setKcal(String(next.reduce((a, x) => a + x.k, 0)));
    setProt(String(Math.round(next.reduce((a, x) => a + x.p, 0) * 10) / 10));
  };
  const finalDesc = [...items.map((i) => i.n), desc.trim()].filter(Boolean).join(", ");

  return (
    <div className="pb-2">
      <Field label="Ne yedin?" hint="Yazarken listeden seçersen tahmini porsiyon değerleri otomatik doldurulur.">
        <input className="inp" autoFocus placeholder={type === "Kahvaltı" ? "ör. 2 yumurta, peynir, domates" : "ör. tavuk göğsü, pilav"} value={desc} onChange={(e) => setDesc(e.target.value)} />
      </Field>
      {hits.length > 0 && (
        <div className="-mt-2 mb-3 overflow-hidden rounded-xl border border-neutral-800">
          {hits.map((f) => (
            <button key={f.n} className="flex w-full justify-between border-b border-neutral-800 px-3 py-2 text-left text-sm last:border-0 active:bg-neutral-800" onClick={() => pick(f)}>
              <span>{f.n}</span>
              <span className="text-xs text-neutral-400">
                1 porsiyon ≈ {Math.round((f.k * f.s) / 100)} kcal
              </span>
            </button>
          ))}
        </div>
      )}
      {items.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {items.map((it, i) => (
            <button
              key={i}
              className="chip chip-on text-xs"
              onClick={() => {
                const next = items.filter((_, j) => j !== i);
                setItems(next);
                setKcal(String(next.reduce((a, x) => a + x.k, 0)));
                setProt(String(Math.round(next.reduce((a, x) => a + x.p, 0) * 10) / 10));
              }}
            >
              {it.n} ✕
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Tahmini kalori (kcal)">
          <input className="inp" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value.replace(/[^\d]/g, ""))} />
        </Field>
        <Field label="Protein (g)">
          <input className="inp" inputMode="decimal" value={prot} onChange={(e) => setProt(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} />
        </Field>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {[100, 250, 400, 600].map((k) => (
          <button key={k} className="chip text-xs" onClick={() => setKcal(String(k))}>
            ~{k} kcal
          </button>
        ))}
      </div>
      <AsyncButton className="pri w-full py-3" disabled={!finalDesc} onClick={() => onSave({ Aciklama: finalDesc, Kalori: Number(kcal) || 0, Protein: Number(prot) || 0 })}>
        Kaydet
      </AsyncButton>
    </div>
  );
}
