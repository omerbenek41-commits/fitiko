"use client";
import { useEffect, useState } from "react";
import { getSession, onAuthChange } from "@/lib/api";
import type { Session } from "@/lib/types";
import Login from "@/components/Login";
import CoachApp from "@/components/coach/CoachApp";
import StudentApp from "@/components/student/StudentApp";
import { Toaster } from "@/components/ui";

export default function Home() {
  const [ready, setReady] = useState(false);
  const [session, setS] = useState<Session | null>(null);

  useEffect(() => {
    // Oturum bilgisi localStorage'da saklanır; sayfa yenilense de giriş korunur
    const sync = () => setS(getSession());
    sync();
    setReady(true);
    return onAuthChange(sync);
  }, []);

  if (!ready) return <div className="grid min-h-dvh place-items-center text-neutral-500">Yükleniyor…</div>;
  return (
    <>
      <Toaster />
      {!session ? <Login /> : session.role === "coach" ? <CoachApp key={session.token} /> : <StudentApp key={session.code} />}
    </>
  );
}
