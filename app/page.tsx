"use client";
import { useEffect, useState } from "react";
import { applyDemoParam, getSession, onAuthChange } from "@/lib/api";
import type { Session } from "@/lib/types";
import Login from "@/components/Login";
import CoachApp from "@/components/coach/CoachApp";
import StudentApp from "@/components/student/StudentApp";
import { Toaster } from "@/components/ui";

/** Açılış ekranı: statik HTML'de de görünür, JS yüklenene kadar boş/düz yazı yerine marka görünür */
function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="text-center">
        <img src="./icon.svg" alt="" width={64} height={64} className="mx-auto mb-3 h-16 w-16 animate-pulse rounded-[22%] ring-1 ring-white/10" />
        <div className="text-2xl font-black tracking-tight">
          Fiti<span className="text-g">ko</span>
        </div>
      </div>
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

  if (!ready) return <Splash />;
  return (
    <>
      <Toaster />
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
  );
}
