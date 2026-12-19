"use client";
import { useEffect, useState } from "react";
import { autoRecover, clearAppShell, clearDataCache, hardReset } from "@/lib/recover";

/** Ekran çizilirken oluşan hata için kurtarma ekranı (beyaz "Application error" sayfası yerine) */
export default function CrashScreen({ error }: { error: Error & { digest?: string } }) {
  const [recovering, setRecovering] = useState(true);

  useEffect(() => {
    console.error("Fitiko çöktü:", error);
    if (!autoRecover(error)) setRecovering(false);
  }, [error]);

  const retry = async () => {
    setRecovering(true);
    clearDataCache();
    await clearAppShell();
    location.reload();
  };

  const detail = `${error?.name || "Error"}: ${error?.message || String(error)}${error?.digest ? ` (#${error.digest})` : ""}`;

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#0d0f0e] p-6 text-white">
      <div className="w-full max-w-sm text-center">
        {recovering ? (
          <p className="text-sm text-neutral-400">Uygulama yenileniyor…</p>
        ) : (
          <>
            <div className="mb-3 text-4xl">⚠️</div>
            <h1 className="mb-2 text-xl font-extrabold">Bir şeyler ters gitti</h1>
            <p className="mb-5 text-sm text-neutral-400">Verilerin güvende. Önce &quot;Tekrar dene&quot;ye bas; düzelmezse &quot;Sıfırla&quot; ile yeniden giriş yap.</p>
            <button className="mb-2 w-full rounded-2xl bg-[#34d27b] py-3 font-bold text-black" onClick={retry}>
              Tekrar dene
            </button>
            <button className="mb-5 w-full rounded-2xl bg-neutral-800 py-3 font-semibold text-neutral-200" onClick={() => hardReset()}>
              Sıfırla ve yeniden giriş yap
            </button>
            <p className="break-words rounded-xl bg-neutral-900 p-3 text-left font-mono text-[11px] leading-relaxed text-neutral-500">{detail}</p>
          </>
        )}
      </div>
    </div>
  );
}
