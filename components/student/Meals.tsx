"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, getConn, pendingWrites } from "@/lib/api";
import { FOODS } from "@/lib/foods";
import { addDays, dayName, prettyDay, SHORT, today } from "@/lib/date";
import { MEALS, type Meal } from "@/lib/types";
import { AsyncButton, Bar, Field, PhotoViewer, Sheet, compressImage, run, thumb, toast } from "../ui";
import { ICamera, IChevR, IDrop, IImage, IMinus, IPlus, ITrash, IX } from "../icons";
import { type Ctx, waterGoal } from "./StudentApp";

const ICON: Record<string, string> = { Kahvaltı: "🍳", Öğle: "🥗", Akşam: "🍽", "Ara Öğün": "🍎" };
const RECENT_KEY = "fitiko:recentFoods";
type Draft = { Aciklama: string; Kalori: number; Protein: number; Foto?: string };

export default function Meals({ ctx }: { ctx: Ctx }) {
  const { data, date, setDate } = ctx;
  const s = data.student;
  const [adding, setAdding] = useState<string | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [photo, setPhoto] = useState<Meal | null>(null);
  const food = data.meals.filter((m) => m.OgunTipi !== "Su");
  const kcal = food.reduce((a, m) => a + m.Kalori, 0);
  const protein = food.reduce((a, m) => a + m.Protein, 0);
  const water = Math.max(0, data.meals.reduce((a, m) => a + m.SuLitre, 0));
  const wg = waterGoal(s.GuncelKilo);
  const stale = data.date !== date;
  const over = kcal > s.HedefKalori * 1.05;
  const left = s.HedefKalori - Math.round(kcal);

  async function addWater(ml: number) {
    if (stale) return; // önceki günün verisi ekrandayken kayıt yanlış güne yazılmasın
    const tmp: Meal = { KayitID: "tmp" + Date.now() + Math.random(), Tarih: date, OgrenciID: s.ID, OgunTipi: "Su", Aciklama: "", Kalori: 0, Protein: 0, SuLitre: ml / 1000, Zaman: new Date().toISOString() };
    if (ml > 0) ctx.update((d) => ({ ...d, meals: [...d.meals, tmp] }));
    else {
      if (!data.meals.some((m) => m.OgunTipi === "Su")) return;
      // Sunucu suyu günde tek satırda toplar: geri almada satırın tamamı değil, yalnızca bu miktar düşer
      ctx.update((d) => {
        const lastW = [...d.meals].reverse().find((m) => m.OgunTipi === "Su");
        if (!lastW) return d;
        const left = Math.round((lastW.SuLitre + ml / 1000) * 1000) / 1000;
        return { ...d, meals: left > 0.0005 ? d.meals.map((m) => (m.KayitID === lastW.KayitID ? { ...m, SuLitre: left } : m)) : d.meals.filter((m) => m.KayitID !== lastW.KayitID) };
      });
    }
    navigator.vibrate?.(10);
    await run(() => api("student.water", { Tarih: date, ml }));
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

  async function save(type: string, m: Draft) {
    const tmpId = "tmp" + Date.now();
    const tmp: Meal = { KayitID: tmpId, Tarih: date, OgrenciID: s.ID, OgunTipi: type, Aciklama: m.Aciklama || "Fotoğraflı öğün", Kalori: m.Kalori, Protein: m.Protein, SuLitre: 0, Zaman: new Date().toISOString(), Foto: m.Foto };
    ctx.update((d) => ({ ...d, meals: [...d.meals, tmp] }));
    setAdding(null);
    if (m.Aciklama) rememberFood(m);
    const r = await run(() => api<Meal>("student.addMeal", { ...m, OgunTipi: type, Tarih: date }), m.Foto ? "Fotoğraflı öğün kaydedildi ✓" : "Kaydedildi ✓");
    ctx.update((d) => ({ ...d, meals: r ? d.meals.map((x) => (x.KayitID === tmpId ? r : x)) : d.meals.filter((x) => x.KayitID !== tmpId) }));
  }

  const glasses = Math.round(water / 0.25);
  const goalGlasses = Math.round(wg / 0.25);

  return (
    <>
      <h1 className="h-title mb-2">Beslenme</h1>
      <DayStrip date={date} setDate={setDate} recent={data.recent} />

      <div className={`transition ${stale ? "pointer-events-none opacity-50" : ""}`}>
        <div className="card">
          <div className="flex items-center justify-between">
            <div className="w-20 text-center">
              <div className="text-xl font-black tabular-nums">{Math.round(kcal)}</div>
              <div className="text-[11px] text-neutral-500">yenen</div>
            </div>
            <Gauge v={kcal} max={s.HedefKalori} over={over}>
              <div className={`text-[34px] font-black leading-none tabular-nums ${over ? "text-o" : ""}`}>{Math.abs(left)}</div>
              <div className="mt-1 text-xs text-neutral-400">{left >= 0 ? "kcal kaldı" : "kcal fazla"}</div>
            </Gauge>
            <div className="w-20 text-center">
              <div className="text-xl font-black tabular-nums">{s.HedefKalori}</div>
              <div className="text-[11px] text-neutral-500">hedef</div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3 border-t border-neutral-800 pt-3">
            <Macro label="Protein" v={protein} max={s.HedefProtein} color="#f472b6" />
            <Macro label="Karb." v={null} max={s.HedefKarbonhidrat} color="#fbbf24" />
            <Macro label="Yağ" v={null} max={s.HedefYag} color="#a78bfa" />
          </div>
        </div>

        <div className="card">
          <div className="mb-3 flex items-center justify-between">
            <b className="flex items-center gap-2">
              <IDrop size={18} className="text-sky-400" /> Su
            </b>
            <span className="tabular-nums">
              <b className="text-lg text-sky-300">{water.toFixed(2).replace(/0$/, "")}</b> <span className="text-xs text-neutral-500">/ {wg} L</span>
            </span>
          </div>
          <div className="mb-3 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(12, Math.max(goalGlasses, glasses + 1))}, minmax(0, 1fr))` }}>
            {Array.from({ length: Math.max(goalGlasses, glasses + (glasses >= goalGlasses ? 1 : 0)) }, (_, i) => {
              const full = i < glasses;
              const nextOne = i === glasses;
              return (
                <button
                  key={i}
                  disabled={stale || (!full && !nextOne)}
                  onClick={() => addWater(full && i === glasses - 1 ? -250 : 250)}
                  aria-label={full ? "Son bardağı geri al" : "Bir bardak ekle"}
                  className={`relative h-9 w-full overflow-hidden rounded-b-lg rounded-t-sm border-2 transition active:scale-90 ${full ? "border-sky-400" : nextOne ? "border-dashed border-sky-400/60" : "border-neutral-700"}`}
                >
                  <span className={`absolute inset-x-0 bottom-0 bg-sky-400 transition-all duration-300 ${full ? "h-full" : "h-0"}`} />
                  {nextOne && <IPlus size={12} className="relative mx-auto text-sky-300" />}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-[auto_1fr_1fr] gap-2">
            <button className="btn grid w-12 place-items-center" disabled={stale || water <= 0} onClick={() => addWater(-250)} aria-label="250 ml geri al">
              <IMinus size={18} />
            </button>
            <button className="rounded-xl bg-sky-400 py-2.5 font-bold text-black active:scale-95 disabled:opacity-40" disabled={stale} onClick={() => addWater(250)}>
              + 1 bardak
            </button>
            <button className="rounded-xl bg-sky-400/20 py-2.5 font-bold text-sky-300 active:scale-95 disabled:opacity-40" disabled={stale} onClick={() => addWater(500)}>
              + 500 ml
            </button>
          </div>
        </div>

        {s.OgunPlani && (
          <button className="card block w-full text-left" onClick={() => setPlanOpen(!planOpen)}>
            <div className="flex items-center justify-between">
              <b>📝 Antrenörünün öğün planı</b>
              <IChevR size={18} className={`text-neutral-500 transition ${planOpen ? "rotate-90" : ""}`} />
            </div>
            {planOpen && <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-neutral-300">{s.OgunPlani}</div>}
          </button>
        )}

        {MEALS.map((t) => {
          const list = food.filter((m) => m.OgunTipi === t);
          const sum = list.reduce((a, m) => a + m.Kalori, 0);
          return (
            <div key={t} className="card p-0">
              <div className="flex items-center gap-3 p-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-neutral-800 text-xl">{ICON[t]}</span>
                <div className="flex-1">
                  <b className="block">{t}</b>
                  <span className="text-xs text-neutral-500">{list.length ? `${sum} kcal · ${list.length} kayıt` : "Henüz eklenmedi"}</span>
                </div>
                <button className="grid h-9 w-9 place-items-center rounded-full bg-g text-black active:scale-90 disabled:opacity-40" disabled={stale} onClick={() => setAdding(t)} aria-label={`${t} ekle`}>
                  <IPlus size={20} />
                </button>
              </div>
              {list.map((m) => (
                <div key={m.KayitID} className="flex items-center gap-3 border-t border-neutral-800 px-3 py-2.5">
                  {m.Foto ? (
                    <button className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-neutral-800" onClick={() => setPhoto(m)} aria-label="Fotoğrafı büyüt">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={thumb(m.Foto)} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                    </button>
                  ) : (
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-neutral-800/60 text-neutral-500">
                      <IImage size={18} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{m.Aciklama}</div>
                    <div className="text-xs tabular-nums text-neutral-500">
                      {m.Kalori} kcal · {m.Protein} g protein{m.KayitID.startsWith("tmp") ? " · kaydediliyor…" : ""}
                    </div>
                  </div>
                  <button className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-neutral-500 active:bg-neutral-800" onClick={() => del(m)} aria-label="Sil">
                    <ITrash size={16} />
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {adding && (
        <Sheet title={`${ICON[adding]} ${adding}`} onClose={() => setAdding(null)}>
          <AddMeal type={adding} onSave={(m) => save(adding, m)} />
        </Sheet>
      )}
      {photo?.Foto && <PhotoViewer src={photo.Foto} caption={`${photo.OgunTipi} · ${photo.Aciklama} · ${photo.Kalori} kcal`} onClose={() => setPhoto(null)} />}
    </>
  );
}

/** Son 14 günün yatay şeridi (öğün girilen günler noktalı) */
function DayStrip({ date, setDate, recent }: { date: string; setDate: (d: string) => void; recent?: Record<string, { meals: number }> }) {
  const t = today();
  const days = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [date]);
  return (
    <div ref={ref} className="no-scrollbar -mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 py-1">
      {days.map((d) => {
        const sel = d === date;
        return (
          <button key={d} aria-pressed={sel} onClick={() => setDate(d)} className={`flex w-11 shrink-0 flex-col items-center rounded-2xl py-2 transition ${sel ? "bg-g text-black" : "bg-neutral-900 text-neutral-300"}`}>
            <span className={`text-[10px] font-semibold ${sel ? "text-black/70" : "text-neutral-500"}`}>{d === t ? "Bugün" : SHORT[dayName(d)]}</span>
            <span className="text-base font-bold">{Number(d.slice(8))}</span>
            <span className={`mt-0.5 h-1 w-1 rounded-full ${recent?.[d]?.meals ? (sel ? "bg-black" : "bg-o") : "bg-transparent"}`} />
          </button>
        );
      })}
    </div>
  );
}

/** Yarım daire kalori göstergesi */
function Gauge({ v, max, over, children }: { v: number; max: number; over: boolean; children: React.ReactNode }) {
  const W = 170, R = 72, S = 12;
  const len = Math.PI * R;
  const p = max > 0 ? Math.min(v / max, 1) : 0;
  const d = `M ${W / 2 - R} ${R + S / 2} A ${R} ${R} 0 0 1 ${W / 2 + R} ${R + S / 2}`;
  return (
    <div className="relative" style={{ width: W, height: R + S + 4 }}>
      <svg width={W} height={R + S + 4}>
        <path d={d} fill="none" stroke="#232826" strokeWidth={S} strokeLinecap="round" />
        <path d={d} fill="none" stroke={over ? "#ff8a3d" : "#34d27b"} strokeWidth={S} strokeLinecap="round" strokeDasharray={`${len * p} ${len}`} style={{ transition: "stroke-dasharray .5s" }} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">{children}</div>
    </div>
  );
}

function Macro({ label, v, max, color }: { label: string; v: number | null; max: number; color: string }) {
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold text-neutral-400">{label}</div>
      <Bar v={v ?? 0} max={max} color={color} h="h-1.5" />
      <div className="mt-1 text-xs tabular-nums text-neutral-500">{v === null ? `hedef ${max} g` : `${Math.round(v)} / ${max} g`}</div>
    </div>
  );
}

function recentFoods(): Draft[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
  } catch {
    return [];
  }
}
function rememberFood(m: Draft) {
  try {
    const list = [{ Aciklama: m.Aciklama, Kalori: m.Kalori, Protein: m.Protein }, ...recentFoods().filter((x) => x.Aciklama !== m.Aciklama)].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* yoksay */
  }
}

function AddMeal({ type, onSave }: { type: string; onSave: (m: Draft) => Promise<void> }) {
  const [desc, setDesc] = useState("");
  const [kcal, setKcal] = useState("");
  const [prot, setProt] = useState("");
  const [foto, setFoto] = useState("");
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<{ n: string; k: number; p: number }[]>([]);
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const recent = useMemo(recentFoods, []);
  const q = desc.trim().toLocaleLowerCase("tr");
  const hits = useMemo(() => (q.length < 2 ? [] : FOODS.filter((f) => f.n.toLocaleLowerCase("tr").includes(q)).slice(0, 6)), [q]);

  const totals = (next: typeof items) => {
    setKcal(String(next.reduce((a, x) => a + x.k, 0)));
    setProt(String(Math.round(next.reduce((a, x) => a + x.p, 0) * 10) / 10));
  };
  const pick = (f: (typeof FOODS)[number]) => {
    const r = f.s / 100;
    const next = [...items, { n: f.n, k: Math.round(f.k * r), p: Math.round(f.p * r * 10) / 10 }];
    setItems(next);
    setDesc("");
    totals(next);
  };
  const finalDesc = [...items.map((i) => i.n), desc.trim()].filter(Boolean).join(", ");

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setBusy(true);
    try {
      // Demo modunda fotoğraf tarayıcıda saklanır: daha küçük tut
      setFoto(getConn()?.mode === "demo" ? await compressImage(f, 560, 0.6) : await compressImage(f));
    } catch (err: any) {
      toast(err?.message || "Fotoğraf eklenemedi", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pb-2">
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
      <input ref={gal} type="file" accept="image/*" className="hidden" onChange={onFile} />
      {foto ? (
        <div className="relative mb-3 overflow-hidden rounded-2xl bg-neutral-800">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={foto} alt="Öğün fotoğrafı" className="max-h-56 w-full object-cover" decoding="async" />
          <button className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white" onClick={() => setFoto("")} aria-label="Fotoğrafı kaldır">
            <IX size={16} />
          </button>
          <div className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2.5 py-1 text-[11px] text-white">Antrenörün bu fotoğrafı görecek</div>
        </div>
      ) : (
        <div className="mb-3 grid grid-cols-2 gap-2">
          <button className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-neutral-700 py-4 text-sm font-semibold text-neutral-200 active:bg-neutral-800" onClick={() => cam.current?.click()} disabled={busy}>
            <ICamera size={20} className="text-g" /> {busy ? "Hazırlanıyor…" : "Fotoğraf çek"}
          </button>
          <button className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-neutral-700 py-4 text-sm font-semibold text-neutral-200 active:bg-neutral-800" onClick={() => gal.current?.click()} disabled={busy}>
            <IImage size={20} className="text-g" /> Galeriden seç
          </button>
        </div>
      )}

      <Field label={foto ? "Ne yedin? (isteğe bağlı)" : "Ne yedin?"}>
        <input className="inp" placeholder={type === "Kahvaltı" ? "ör. 2 yumurta, peynir, domates" : "ör. tavuk göğsü, pilav"} value={desc} onChange={(e) => setDesc(e.target.value)} />
      </Field>
      {hits.length > 0 && (
        <div className="-mt-2 mb-3 overflow-hidden rounded-xl border border-neutral-800">
          {hits.map((f) => (
            <button key={f.n} className="flex w-full items-center justify-between border-b border-neutral-800 px-3 py-2.5 text-left text-sm last:border-0 active:bg-neutral-800" onClick={() => pick(f)}>
              <span>{f.n}</span>
              <span className="flex items-center gap-2 text-xs text-neutral-400">
                ≈ {Math.round((f.k * f.s) / 100)} kcal <IPlus size={16} className="text-g" />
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
              className="chip chip-on flex items-center gap-1 text-xs"
              onClick={() => {
                const next = items.filter((_, j) => j !== i);
                setItems(next);
                totals(next);
              }}
            >
              {it.n} <IX size={12} />
            </button>
          ))}
        </div>
      )}
      {!q && items.length === 0 && recent.length > 0 && (
        <div className="mb-3">
          <div className="mb-1.5 text-xs text-neutral-400">Son yediklerin</div>
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            {recent.map((r) => (
              <button
                key={r.Aciklama}
                className="chip shrink-0 text-xs"
                onClick={() => {
                  setDesc(r.Aciklama);
                  setKcal(String(r.Kalori));
                  setProt(String(r.Protein));
                }}
              >
                {r.Aciklama.length > 28 ? r.Aciklama.slice(0, 27) + "…" : r.Aciklama} · {r.Kalori}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Kalori (kcal)">
          <input className="inp text-lg font-bold tabular-nums" inputMode="numeric" placeholder="0" value={kcal} onChange={(e) => setKcal(e.target.value.replace(/[^\d]/g, ""))} />
        </Field>
        <Field label="Protein (g)">
          <input className="inp text-lg font-bold tabular-nums" inputMode="decimal" placeholder="0" value={prot} onChange={(e) => setProt(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} />
        </Field>
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        <span className="self-center text-xs text-neutral-500">Tahmin:</span>
        {[150, 300, 500, 700].map((k) => (
          <button key={k} className={`chip text-xs ${kcal === String(k) ? "chip-on" : ""}`} onClick={() => setKcal(String(k))}>
            ~{k}
          </button>
        ))}
      </div>
      <AsyncButton className="pri w-full rounded-2xl py-3.5" disabled={(!finalDesc && !foto) || busy} onClick={() => onSave({ Aciklama: finalDesc, Kalori: Number(kcal) || 0, Protein: Number(prot) || 0, Foto: foto || undefined })}>
        {foto ? "Fotoğrafla kaydet" : "Kaydet"}
      </AsyncButton>
    </div>
  );
}
