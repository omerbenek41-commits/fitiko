"use client";
import { useEffect, useState } from "react";
import { applyDemoParam, getSession, onAuthChange } from "@/lib/api";
import type { Session } from "@/lib/types";
import dynamic from "next/dynamic";
import Splash from "@/components/Splash";
import { Toaster } from "@/components/ui";

// Rol başına ayrı paket: öğrenci, antrenör panelinin kodunu indirmez (ilk açılışta daha az JS, daha hızlı açılış).
// Oturum biliniyorsa ilgili paket sayfa açılır açılmaz (açılış animasyonu oynarken) indirilmeye başlar.
const loadLogin = () => import("@/components/Login");
const loadCoach = () => import("@/components/coach/CoachApp");
const loadStudent = () => import("@/components/student/StudentApp");
const Login = dynamic(loadLogin, { ssr: false });
const CoachApp = dynamic(loadCoach, { ssr: false });
const StudentApp = dynamic(loadStudent, { ssr: false });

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
    const sync = () => {
      const s = getSession();
      // Ekran paketini hemen istemeye başla; diğer rolün paketi boşta indirilir (çıkış/giriş anında beklemesin)
      (s ? (s.role === "coach" ? loadCoach : loadStudent) : loadLogin)().catch(() => {});
      setS(s);
    };
    sync();
    const idle = setTimeout(() => {
      loadLogin().catch(() => {});
    }, 4000);
    setReady(true);
    const off = onAuthChange(sync);
    return () => {
      clearTimeout(idle);
      off();
    };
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
