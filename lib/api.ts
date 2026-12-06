"use client";
// Ön yüz <-> Google Apps Script Web App iletişimi.
// İstekler CORS ön kontrolüne (preflight) takılmamak için text/plain gövdeli POST olarak gönderilir.
import { nowHm, today } from "./date";
import type { Session } from "./types";

export type Conn = { mode: "remote"; url: string } | { mode: "demo" };

const CONN_KEY = "ptflow:conn";
const SES_KEY = "ptflow:session";
const DEMO_KEY = "ptflow:demo";
const ENV_URL = process.env.NEXT_PUBLIC_API_URL || "";

const read = <T,>(k: string): T | null => {
  try {
    const s = localStorage.getItem(k);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
};
const write = (k: string, v: unknown) => (v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)));

/** Adres derlemeye gömülüyse (canlı site) her zaman o kullanılır; cihazda başka bir ayar seçilemez. */
export function getConn(): Conn | null {
  if (ENV_URL) return { mode: "remote", url: ENV_URL };
  return read<Conn>(CONN_KEY);
}
export function setConn(c: Conn | null) {
  write(CONN_KEY, c);
  write(SES_KEY, null);
  emit();
}
export const hasEnvUrl = () => !!ENV_URL;

export const getSession = () => read<Session>(SES_KEY);
export function setSession(s: Session | null) {
  if (!s) clearCache();
  write(SES_KEY, s);
  emit();
}

// ---------- Yanıt önbelleği: ekranlar son bilinen veriyle anında açılır, arkada tazelenir ----------
const CACHE_PREFIX = "ptflow:cache:";
const mem = new Map<string, unknown>();
const who = () => {
  const s = getSession();
  return s ? (s.role === "coach" ? "c:" + s.token.slice(-10) : "s:" + s.code) : "anon";
};
export const cacheKey = (action: string, data: Record<string, unknown> = {}) => `${who()}|${action}|${JSON.stringify(data)}`;
export function peek<T>(key: string): T | null {
  if (mem.has(key)) return mem.get(key) as T;
  const v = read<T>(CACHE_PREFIX + key);
  if (v) mem.set(key, v);
  return v;
}
export function remember(key: string, v: unknown) {
  mem.set(key, v);
  try {
    write(CACHE_PREFIX + key, v);
  } catch {
    /* depolama dolu: yalnızca bellekte kalsın */
  }
}
function clearCache() {
  mem.clear();
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(CACHE_PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* yoksay */
  }
}

// ---------- Yazma sırası ----------
// Yazma istekleri sırayla gönderilir (ör. hızlı +250 / −250 dokunuşları karışmasın).
// writeSeq: bir okuma isteği sürerken yazma başladıysa, o okumanın (artık eski) sonucu ekrana basılmaz.
let chain: Promise<unknown> = Promise.resolve();
let seq = 0;
let pending = 0;
export const writeSeq = () => seq;
export const pendingWrites = () => pending;
const READS = new Set(["ping", "login", "coach.dashboard", "coach.studentDetail", "student.dashboard"]);

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export function onAuthChange(cb: () => void) {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

// ---------- Demo modu: Code.gs tarayıcıda, taklit Apps Script ortamında çalışır ----------
type Runtime = { call: (req: any) => any; setup: () => string };
let demoRt: Promise<Runtime> | null = null;

function demoRuntime() {
  if (!demoRt) {
    demoRt = (async () => {
      const [{ createGasRuntime }, { seedDemo }, src] = await Promise.all([
        import("./gasMock.mjs"),
        import("./demoSeed.mjs"),
        import("../apps-script/Code.gs").then((m) => m.default as string),
      ]);
      const fresh = !localStorage.getItem(DEMO_KEY);
      const rt: Runtime = createGasRuntime(src, {
        load: () => read(DEMO_KEY),
        save: (st: unknown) => {
          try {
            write(DEMO_KEY, st);
          } catch {
            /* depolama dolu: demo verisi kalıcı olmaz */
          }
        },
      });
      if (fresh) {
        rt.setup();
        seedDemo(rt.call);
      }
      return rt;
    })();
  }
  return demoRt;
}

export function resetDemo() {
  localStorage.removeItem(DEMO_KEY);
  demoRt = null;
}

// ---------- Ana çağrı ----------
export function api<T = any>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  if (READS.has(action)) return send<T>(action, data);
  seq++;
  pending++;
  const p = chain.then(
    () => send<T>(action, data),
    () => send<T>(action, data)
  );
  chain = p.catch(() => undefined).finally(() => pending--);
  return p;
}

/** Okuma: sonuç önbelleğe yazılır. Yazma sürerken başlamış okumaların sonucu "stale" olarak işaretlenir. */
export async function load<T>(action: string, data: Record<string, unknown> = {}): Promise<{ data: T; stale: boolean }> {
  const s0 = seq;
  const key = cacheKey(action, data);
  const r = await send<T>(action, data);
  const stale = s0 !== seq || pending > 0;
  if (!stale) remember(key, r);
  return { data: r, stale };
}

async function send<T>(action: string, data: Record<string, unknown>): Promise<T> {
  const conn = getConn();
  if (!conn) throw new Error("Uygulama henüz kurulmamış.");
  const s = getSession();
  const req = {
    action,
    data,
    today: today(),
    now: nowHm(),
    token: s?.role === "coach" ? s.token : undefined,
    code: s?.role === "student" ? s.code : undefined,
  };

  let res: { ok: boolean; data?: T; error?: string };
  if (conn.mode === "demo") {
    const rt = await demoRuntime();
    await new Promise((r) => setTimeout(r, 120)); // gerçek ağ gecikmesini hafifçe taklit et
    res = rt.call(req);
  } else {
    let r: Response;
    try {
      r = await fetch(conn.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(req), redirect: "follow" });
    } catch {
      throw new Error("Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.");
    }
    try {
      res = await r.json();
    } catch {
      console.error("PT-Flow: geçersiz yanıt (Apps Script dağıtımı ve 'Herkes' erişimini kontrol et)", r.status);
      throw new Error("Şu an bağlanılamıyor. Biraz sonra tekrar dene.");
    }
  }
  if (!res.ok) {
    const msg = res.error || "Bilinmeyen hata";
    if (msg.startsWith("AUTH:")) setSession(null);
    // Teknik sunucu hatalarını kullanıcıya sade bir mesajla göster, ayrıntı konsolda kalsın
    if (/^(Sunucu hatası|Bilinmeyen işlem)/.test(msg)) {
      console.error("PT-Flow:", msg);
      throw new Error("Bir sorun oluştu. Lütfen tekrar dene.");
    }
    throw new Error(msg.replace(/^AUTH:\s*/, ""));
  }
  return res.data as T;
}

/** Bağlantı testi (Ayarlar / ilk kurulum) */
export async function ping(url: string) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action: "ping" }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error);
  return j.data;
}

/** Code.gs dosyasını indir (kurulum kolaylığı) */
export async function downloadCodeGs() {
  const src = (await import("../apps-script/Code.gs")).default as string;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([src], { type: "text/plain" }));
  a.download = "Code.gs";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
