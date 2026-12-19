"use client";
// Çökme kurtarma: ekran çizilirken hata olursa (bozuk/eski önbellek, yayın sonrası eksik dosya) uygulama
// "Application error" beyaz ekranında kalmasın; önbellek temizlenip sayfa bir kez otomatik yenilenir.

const FLAG = "ptflow:crash-reset";

/** Telefondaki yanıt önbelleğini siler (oturum kalır, kullanıcı tekrar giriş yapmaz) */
export function clearDataCache() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("ptflow:cache:"))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* yoksay */
  }
}

/** Service worker ve dosya önbelleğini kaldırır (eski sürüm dosyaları bir daha yüklenmesin) */
export async function clearAppShell() {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    await Promise.all(regs.map((r) => r.unregister()));
  } catch {
    /* yoksay */
  }
  try {
    const keys = (await caches?.keys?.()) || [];
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch {
    /* yoksay */
  }
}

const isChunkError = (e: unknown) => /ChunkLoadError|Loading (CSS )?chunk|dynamically imported module|Importing a module script failed/i.test(String((e as Error)?.name) + " " + String((e as Error)?.message));

/** Çökmede önbelleği temizleyip yeniler. Döngü olmasın diye 2 dakikada en fazla bir kez; aynı hata tekrar
 *  ederse kurtarma ekranı gösterilir. true dönerse sayfa yenileniyor demektir. */
export function autoRecover(error: unknown): boolean {
  try {
    const last = Number(localStorage.getItem(FLAG) || 0);
    if (Date.now() - last < 120000) return false;
    localStorage.setItem(FLAG, String(Date.now()));
  } catch {
    return false;
  }
  clearDataCache();
  const reload = () => location.reload();
  if (isChunkError(error)) clearAppShell().then(reload, reload);
  else reload();
  return true;
}

/** Son çare: tüm yerel veriyi (oturum dahil) ve uygulama önbelleğini sil, baştan aç */
export async function hardReset() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("ptflow:") && k !== "ptflow:conn")
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* yoksay */
  }
  await clearAppShell();
  location.replace(location.pathname);
}
