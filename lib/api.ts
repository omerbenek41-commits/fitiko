"use client";
// Ön yüz <-> Google Apps Script Web App iletişimi.
// İstekler CORS ön kontrolüne (preflight) takılmamak için text/plain gövdeli POST olarak gönderilir.
import { nowHm, today } from "./date";
import type { Session } from "./types";

export type Conn = { mode: "remote"; url: string } | { mode: "demo" };

const CONN_KEY = "ptflow:conn";
const SES_KEY = "ptflow:session";
const DEMO_KEY = "ptflow:demo";
/** Canlı sitede sunum için: adrese ?demo eklenince örnek verili demo modu açılır (gerçek veriye dokunmaz) */
const DEMO_FLAG = "ptflow:demo-on";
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

/** Adres derlemeye gömülüyse (canlı site) her zaman o kullanılır; cihazda başka bir ayar seçilemez.
 *  Tek istisna: adrese ?demo eklenerek açılan sunum/demo modu. */
export function getConn(): Conn | null {
  if (ENV_URL) return read<boolean>(DEMO_FLAG) ? { mode: "demo" } : { mode: "remote", url: ENV_URL };
  return read<Conn>(CONN_KEY);
}
/** ?demo ile açıldıysa demo modunu aç (sayfa açılışında bir kez çağrılır) */
export function applyDemoParam() {
  try {
    const q = new URLSearchParams(location.search);
    if (!q.has("demo") || !ENV_URL || read<boolean>(DEMO_FLAG)) return;
    write(DEMO_FLAG, true);
    write(SES_KEY, null);
    history.replaceState(null, "", location.pathname);
  } catch {
    /* yoksay */
  }
}
export const demoOverride = () => !!ENV_URL && !!read<boolean>(DEMO_FLAG);
export function exitDemo() {
  write(DEMO_FLAG, null);
  setSession(null);
}
export function setConn(c: Conn | null) {
  write(CONN_KEY, c);
  write(SES_KEY, null);
  emit();
}
export const hasEnvUrl = () => !!ENV_URL;

export const getSession = () => read<Session>(SES_KEY);
/** seed: girişte sunucunun döndürdüğü ilk ekran verisi önbelleğe yazılır; panel ikinci istek beklemeden açılır */
export function setSession(s: Session | null, seed?: { action: string; params?: Record<string, unknown>; value: unknown }) {
  if (!s) clearCache();
  write(SES_KEY, s);
  if (s && seed?.value) remember(cacheKey(seed.action, seed.params), seed.value);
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
const READS = new Set(["ping", "login", "coach.dashboard", "coach.studentDetail", "coach.details", "student.dashboard", "admin.overview"]);

// ---------- Açık ekranlar ve yazma sonrası "taze veri" ----------
// Yazma isteği, o an açık olan ekranın verisini de ister; sunucu aynı yanıtta güncel veriyi döner. Ekran ikinci bir
// istek beklemeden güncellenir (Apps Script'te her istek 1-3 sn sürdüğü için bu, kaydetme sonrası beklemeyi yarıya indirir).
type View = { action: string; params: Record<string, unknown> };
const views: View[] = [];
export function registerView(action: string, params: Record<string, unknown>) {
  const v = { action, params };
  views.push(v);
  return () => {
    const i = views.indexOf(v);
    if (i > -1) views.splice(i, 1);
  };
}
const freshAt = new Map<string, number>();
/** Bu anahtarın verisi az önce bir yazma yanıtıyla geldiyse tekrar sunucuya sormaya gerek yok */
export const justRefreshed = (key: string) => Date.now() - (freshAt.get(key) ?? 0) < 4000;
const dataListeners = new Set<(key: string) => void>();
export function onData(cb: (key: string) => void) {
  dataListeners.add(cb);
  return () => void dataListeners.delete(cb);
}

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
        // Gerçek kurulumda yönetici şifresini kullanıcı Code.gs'ye kendisi yazar; demo için örnek şifre
        import("../apps-script/Code.gs").then((m) => (m.default as string) + "\n;CONFIG.YONETICI_SIFRE = CONFIG.YONETICI_SIFRE || 'admin123';"),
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
  const mine = ++seq;
  pending++;
  const p = chain.then(
    () => send<T>(action, data, mine),
    () => send<T>(action, data, mine)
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

/** wseq: yazmanın sıra numarası. Ekranın taze verisi yalnızca son yazma için istenir ve uygulanır: hızlı art arda
 *  dokunuşlarda (ör. 3 bardak su) aradaki yanıtlar ekrandaki iyimser değeri geriye almaz (sayaç zıplamaz) ve
 *  sunucu her dokunuşta tüm paneli yeniden hesaplamaz. */
async function send<T>(action: string, data: Record<string, unknown>, wseq = 0): Promise<T> {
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
    refresh: undefined as { action: string; data: Record<string, unknown> } | undefined,
  };
  if (!READS.has(action) && wseq === seq) {
    const prefix = action.split(".")[0];
    for (let i = views.length - 1; i >= 0; i--) {
      if (views[i].action.split(".")[0] === prefix) {
        req.refresh = { action: views[i].action, data: views[i].params };
        break;
      }
    }
  }

  let res: { ok: boolean; data?: T; error?: string; fresh?: { action: string; data: unknown } };
  if (conn.mode === "demo") {
    const rt = await demoRuntime();
    await new Promise((r) => setTimeout(r, 120)); // gerçek ağ gecikmesini hafifçe taklit et
    res = rt.call(req);
  } else {
    // Okumalar güvenle tekrarlanabilir: ağ hatası, zaman aşımı veya bozuk yanıtta bir kez otomatik yeniden denenir.
    // Yazmalar tekrarlanmaz (aynı kayıt iki kez eklenmesin).
    const tries = READS.has(action) ? 2 : 1;
    for (let i = 0; ; i++) {
      try {
        res = await post(conn.url, req, READS.has(action) ? 25000 : 0); // yazmada zaman aşımı yok: sunucuda tamamlanmış bir kayıt "hata" görünmesin
        break;
      } catch (e: any) {
        if (i + 1 >= tries) throw e;
        await new Promise((r) => setTimeout(r, 700));
      }
    }
  }
  if (!res.ok) {
    const msg = res.error || "Bilinmeyen hata";
    if (msg.startsWith("AUTH:")) setSession(null);
    // Teknik sunucu hatalarını kullanıcıya sade bir mesajla göster, ayrıntı konsolda kalsın
    if (/^(Sunucu hatası|Bilinmeyen işlem)/.test(msg)) {
      console.error("Fitiko:", msg);
      throw new Error("Bir sorun oluştu. Lütfen tekrar dene.");
    }
    throw new Error(msg.replace(/^AUTH:\s*/, ""));
  }
  if (res.fresh && req.refresh && wseq === seq) {
    const key = cacheKey(res.fresh.action, req.refresh.data || {});
    remember(key, res.fresh.data);
    freshAt.set(key, Date.now());
    dataListeners.forEach((l) => l(key));
  }
  return res.data as T;
}

/** Antrenör panelinde öğrenci detaylarını tek istekte arka planda önceden yükler: öğrenci kartına dokununca
 *  ekran beklemeden açılır. Eski Code.gs sürümünde bu işlem yoksa sessizce vazgeçer. */
let batchUnsupported = false;
export async function prefetchDetails(ids: string[]) {
  if (batchUnsupported || !ids.length || pending > 0) return;
  const s0 = seq;
  let r: Record<string, unknown>;
  try {
    r = await send<Record<string, unknown>>("coach.details", { ids: ids.slice(0, 30) });
  } catch {
    batchUnsupported = true;
    return;
  }
  if (s0 !== seq || pending > 0 || !r) return; // bu arada yazma oldu: eski veriyi önbelleğe koyma
  Object.keys(r).forEach((id) => remember(cacheKey("coach.studentDetail", { id }), r[id]));
}

/** Apps Script'i uyandırır (ilk istek "soğuk başlangıç" yüzünden yavaştır). Giriş ekranı açılınca, kullanıcı
 *  kodunu/şifresini yazarken arka planda çalışır; giriş isteği sıcak sunucuya düşer. */
export function warmUp() {
  const c = getConn();
  if (c?.mode !== "remote") return;
  fetch(c.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action: "ping" }), keepalive: true }).catch(() => {});
}

async function post(url: string, req: unknown, timeoutMs: number): Promise<{ ok: boolean; data?: any; error?: string }> {
  const ctl = timeoutMs && typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  let r: Response;
  try {
    r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(req), redirect: "follow", signal: ctl?.signal });
  } catch (e: any) {
    if (timer) clearTimeout(timer);
    throw new Error(e?.name === "AbortError" ? "Sunucu yanıt vermedi. Tekrar dene." : "Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.");
  }
  try {
    return await r.json();
  } catch {
    console.error("Fitiko: geçersiz yanıt (Apps Script dağıtımı ve 'Herkes' erişimini kontrol et)", r.status);
    throw new Error("Şu an bağlanılamıyor. Biraz sonra tekrar dene.");
  } finally {
    if (timer) clearTimeout(timer);
  }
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
