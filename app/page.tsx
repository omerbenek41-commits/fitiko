"use client";
import { useEffect, useState } from "react";
import { applyDemoParam, getSession, onAuthChange } from "@/lib/api";
import type { Session } from "@/lib/types";
import Login from "@/components/Login";
import CoachApp from "@/components/coach/CoachApp";
import StudentApp from "@/components/student/StudentApp";
import Splash from "@/components/Splash";
import { Toaster } from "@/components/ui";

/** İnternet kesilince üstte ince bir uyarı (istekler sessizce başarısız olmasın, kullanıcı nedenini görsün) */
function OfflineBar() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const f = () => setOff(!navigator.onLine);
    f();
    window.addEventListener("online", f);
    window.addEventListener("offline", f);
    return () => {
      window.removeEventListener("online", f);
      window.removeEventListener("offline", f);
    };
  }, []);
  if (!off) return null;
  return (
    <div style={{ top: "env(safe-area-inset-top)" }} className="fixed inset-x-0 z-50 bg-amber-500 py-1 text-center text-xs font-semibold text-black">
      İnternet bağlantısı yok · Son kaydedilen veriler gösteriliyor
    </div>
  );
}

export default function Home() {
  const [ready, setReady] = useState(false);
  const [session, setS] = useState<Session | null>(null);

  useEffect(() => {
    applyDemoParam();
    // Oturum bilgisi localStorage'da saklanır; sayfa yenilense de giriş korunur
    const sync = () => setS(getSession());
    sync();
    setReady(true);
    return onAuthChange(sync);
  }, []);

  return (
    <>
      {/* Açılış ekranı uygulamanın üstünde oynar; uygulama bu sırada arkada yüklenir */}
      <Splash />
      {ready && (
        <>
          <Toaster />
          <OfflineBar />
          {!session ? (
            <Login />
          ) : session.role === "coach" ? (
            <CoachApp key={session.token} />
          ) : (
            <div className="mx-auto max-w-2xl">
              <StudentApp key={session.code} />
            </div>
          )}
        </>
      )}
    </>
  );
}
