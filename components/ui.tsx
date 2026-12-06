"use client";
import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { cacheKey, load, peek, remember } from "@/lib/api";

export function Ring({ v, max, color, label, size = 84, stroke = 10, children }: { v: number; max: number; color: string; label?: string; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2,
    C = 2 * Math.PI * r,
    p = max > 0 ? Math.min(Math.max(v / max, 0), 1) : 0;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#232826" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${C * p} ${C}`} style={{ transition: "stroke-dasharray .4s" }} />
      </svg>
      <div className="absolute text-center leading-tight">
        {children ?? (
          <>
            <div className="font-bold">{Math.round(v)}</div>
            {label && <div className="text-[10px] text-neutral-400">{label}</div>}
          </>
        )}
      </div>
    </div>
  );
}

export function Bar({ v, max, color = "#34d27b" }: { v: number; max: number; color?: string }) {
  const p = max > 0 ? Math.min(v / max, 1) * 100 : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-800">
      <div className="h-full rounded-full transition-all" style={{ width: `${p}%`, background: color }} />
    </div>
  );
}

/** Alttan açılan panel */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/70" onClick={onClose}>
      <div className="flex max-h-[calc(100dvh-env(safe-area-inset-top)-1rem)] w-full max-w-2xl flex-col rounded-t-3xl border-t border-neutral-800 bg-neutral-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <b className="text-lg">{title}</b>
          <button className="grid h-8 w-8 place-items-center rounded-full bg-neutral-800 text-neutral-300" onClick={onClose} aria-label="Kapat">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="text-center">
      <div className="text-xs text-neutral-400">{label}</div>
      <div className="text-lg font-bold">{value}</div>
      {sub && <div className="text-xs text-neutral-500">{sub}</div>}
    </div>
  );
}

export function Empty({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="py-6 text-center text-sm text-neutral-500">
      <div className="mb-1 text-3xl">{icon}</div>
      {text}
    </div>
  );
}

/** Basit çizgi grafik; target verilirse kesikli hedef çizgisi çizer */
export function LineChart({ points, target, color = "#34d27b", unit = "", avg }: { points: { x: string; y: number }[]; target?: number; color?: string; unit?: string; avg?: number[] }) {
  if (points.length < 2) return <Empty icon="📈" text="Grafik için en az 2 kayıt gerekli" />;
  const W = 320, H = 150, P = 24;
  const ys = points.map((p) => p.y).concat(target && target > 0 ? [target] : []);
  const mn = Math.min(...ys) - 1, mx = Math.max(...ys) + 1;
  const X = (i: number) => P + ((W - P - 8) * i) / (points.length - 1);
  const Y = (v: number) => 8 + (H - 30) * (1 - (v - mn) / (mx - mn));
  const line = points.map((p, i) => `${X(i)},${Y(p.y)}`).join(" ");
  const area = `${X(0)},${H - 22} ${line} ${X(points.length - 1)},${H - 22}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img">
      <defs>
        <linearGradient id="lg" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".35" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[mn + 1, (mn + mx) / 2, mx - 1].map((v, i) => (
        <g key={i}>
          <line x1={P} x2={W - 8} y1={Y(v)} y2={Y(v)} stroke="#232826" />
          <text x={0} y={Y(v) + 3} fontSize="9" fill="#737373">
            {v.toFixed(mx - mn < 8 ? 1 : 0)}
          </text>
        </g>
      ))}
      {target && target > 0 ? (
        <>
          <line x1={P} x2={W - 8} y1={Y(target)} y2={Y(target)} stroke="#ff8a3d" strokeDasharray="4 4" />
          <text x={W - 10} y={Y(target) - 4} fontSize="9" fill="#ff8a3d" textAnchor="end">
            hedef {target}
            {unit}
          </text>
        </>
      ) : null}
      <polygon points={area} fill="url(#lg)" />
      {avg && avg.length === points.length && <polyline fill="none" stroke="#a3a3a3" strokeWidth="1.5" strokeDasharray="3 3" points={avg.map((v, i) => `${X(i)},${Y(v)}`).join(" ")} />}
      <polyline fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" points={line} />
      {points.map((p, i) => (
        <circle key={i} cx={X(i)} cy={Y(p.y)} r={points.length > 30 ? 0 : 3} fill={color} />
      ))}
      <text x={P} y={H - 6} fontSize="9" fill="#737373">
        {points[0].x}
      </text>
      <text x={W - 8} y={H - 6} fontSize="9" fill="#737373" textAnchor="end">
        {points[points.length - 1].x}
      </text>
    </svg>
  );
}

/** Sütun grafik; target üstündeki sütunlar turuncu */
export function BarChart({ bars, target, color = "#34d27b" }: { bars: { x: string; y: number }[]; target?: number; color?: string }) {
  const W = 320, H = 140, P = 4;
  const mx = Math.max(1, target ?? 0, ...bars.map((b) => b.y)) * 1.1;
  const bw = (W - P * 2) / bars.length;
  const Y = (v: number) => H - 18 - (H - 26) * (v / mx);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img">
      {bars.map((b, i) => (
        <g key={i}>
          <rect x={P + i * bw + bw * 0.18} y={Y(b.y)} width={bw * 0.64} height={Math.max(H - 18 - Y(b.y), 0)} rx="4" fill={target && b.y > target * 1.05 ? "#ff8a3d" : color} opacity={b.y ? 1 : 0.25} />
          <text x={P + i * bw + bw / 2} y={H - 4} fontSize="9" fill="#737373" textAnchor="middle">
            {b.x}
          </text>
        </g>
      ))}
      {target ? <line x1={0} x2={W} y1={Y(target)} y2={Y(target)} stroke="#a3a3a3" strokeDasharray="4 4" /> : null}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Bildirim (toast)
// ---------------------------------------------------------------------------
type ToastMsg = { id: number; text: string; err?: boolean };
let toasts: ToastMsg[] = [];
const toastSubs = new Set<(t: ToastMsg[]) => void>();
export function toast(text: string, err = false) {
  const t = { id: Date.now() + Math.random(), text, err };
  toasts = [...toasts, t];
  toastSubs.forEach((f) => f(toasts));
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    toastSubs.forEach((f) => f(toasts));
  }, err ? 4500 : 2200);
}
export function Toaster() {
  const [list, setList] = useState<ToastMsg[]>([]);
  useEffect(() => {
    toastSubs.add(setList);
    return () => void toastSubs.delete(setList);
  }, []);
  return (
    <div style={{ top: "calc(env(safe-area-inset-top) + 0.75rem)" }} className="pointer-events-none fixed inset-x-0 z-50 mx-auto flex max-w-md flex-col items-center gap-2 px-4">
      {list.map((t) => (
        <div key={t.id} className={`rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg ${t.err ? "bg-red-500 text-white" : "bg-g text-black"}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

/** Bir işlemi çalıştırır; hata olursa bildirim gösterir. Başarılıysa sonucu döner. */
export async function run<T>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> {
  try {
    const r = await fn();
    if (ok) toast(ok);
    return r;
  } catch (e: any) {
    toast(e?.message || String(e), true);
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Veri yükleme kancası: önce önbellekteki son veri anında gösterilir, sonra sunucudan tazelenir
// ---------------------------------------------------------------------------
export function useCached<T>(action: string, params: Record<string, unknown> = {}, keepPrevious = false) {
  const key = cacheKey(action, params);
  const [data, setData] = useState<T | null>(() => peek<T>(key));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(() => !peek(key));
  const ref = useRef({ action, params, key });
  ref.current = { action, params, key };
  const hasData = useRef(!!data);
  hasData.current = !!data;

  const reload = useCallback(async (silent = true) => {
    const { action, params, key } = ref.current;
    if (!silent) setLoading(true);
    try {
      const r = await load<T>(action, params);
      if (ref.current.key !== key) return; // bu arada başka ekrana geçildi
      if (!r.stale || !hasData.current) setData(r.data);
      setError("");
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = peek<T>(key);
    if (cached || !keepPrevious) setData(cached);
    setLoading(!cached && !(keepPrevious && hasData.current));
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reload]);

  // Ekrandaki yerel değişiklikler (ör. kaydedilen program) önbelleğe de yazılır
  const set = useCallback((d: T) => {
    setData(d);
    remember(ref.current.key, d);
  }, []);

  return { data, setData: set, error, loading, reload };
}

export function Loading({ text = "Yükleniyor…" }: { text?: string }) {
  return (
    <div className="grid place-items-center py-16 text-sm text-neutral-500">
      <div className="mb-3 h-8 w-8 animate-spin rounded-full border-2 border-neutral-700 border-t-g" />
      {text}
    </div>
  );
}

export function ErrorBox({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <div className="card border-red-500/40 text-sm">
      <div className="mb-2 text-red-400">⚠️ {text}</div>
      {retry && (
        <button className="btn text-sm" onClick={retry}>
          Tekrar dene
        </button>
      )}
    </div>
  );
}

export function Spinner() {
  return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent align-[-2px]" />;
}

/** Yükleniyor durumlu buton */
export function AsyncButton({ onClick, children, className = "pri", disabled }: { onClick: () => Promise<unknown>; children: ReactNode; className?: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={className}
      disabled={busy || disabled}
      onClick={async () => {
        setBusy(true);
        try {
          await onClick();
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <Spinner /> : children}
    </button>
  );
}

export function Stars({ value, onChange, size = "text-2xl" }: { value: number; onChange?: (v: number) => void; size?: string }) {
  return (
    <div className={`flex gap-1 ${size}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" disabled={!onChange} onClick={() => onChange?.(i)} className={i <= value ? "text-amber-400" : "text-neutral-700"} aria-label={`${i} yıldız`}>
          ★
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, ReactNode][] }) {
  return (
    <div className="mb-3 flex gap-1 overflow-x-auto rounded-xl bg-neutral-900 p-1">
      {items.map(([id, label]) => (
        <button key={id} onClick={() => onChange(id)} className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${value === id ? "bg-neutral-700 text-white" : "text-neutral-400"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 block text-xs text-neutral-400">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-neutral-500">{hint}</span>}
    </label>
  );
}

/** Ekran klavyesi açık mı (yazı alanına odaklanıldı mı)? Açıkken alt menü gizlenir; aksi halde
 *  Android'de klavyenin üstüne çıkıp yazı alanını ve "Gönder" düğmelerini kapatıyordu. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const isField = (el: Element | null) =>
      !!el && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|range|color|file)$/i.test((el as HTMLInputElement).type)));
    const sync = () => setOpen(isField(document.activeElement));
    const onOut = () => setTimeout(sync, 50); // bir alandan diğerine geçerken titremesin
    document.addEventListener("focusin", sync);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", sync);
      document.removeEventListener("focusout", onOut);
    };
  }, []);
  return open;
}

export function BottomNav<T extends string>({ items, value, onChange }: { items: [T, string, string, number?][]; value: T; onChange: (v: T) => void }) {
  const kb = useKeyboardOpen();
  if (kb) return null;
  return (
    <nav
      className="bottom-nav fixed bottom-0 left-0 right-0 z-20 mx-auto max-w-2xl border-t border-neutral-800 bg-neutral-950 pb-[env(safe-area-inset-bottom)]"
      // minmax(0,1fr): sütunlar etiket uzunluğundan bağımsız olarak her zaman eşit genişlikte kalır
      style={{ display: "grid", gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map(([id, ic, l, badge]) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          aria-current={value === id ? "page" : undefined}
          className={`flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] leading-none ${value === id ? "text-g" : "text-neutral-400"}`}
        >
          <span className="relative block h-6 text-xl leading-6">
            <span className={`block transition-opacity ${value === id ? "" : "opacity-60 grayscale"}`}>{ic}</span>
            {!!badge && <span className="absolute -right-3 -top-1 min-w-[18px] rounded-full bg-o px-1 text-center text-[10px] font-bold leading-4 text-black">{badge}</span>}
          </span>
          <span className="block w-full truncate text-center">{l}</span>
        </button>
      ))}
    </nav>
  );
}

export async function copyText(text: string, msg = "Kopyalandı") {
  try {
    await navigator.clipboard.writeText(text);
    toast(msg);
  } catch {
    prompt("Kopyala:", text);
  }
}
