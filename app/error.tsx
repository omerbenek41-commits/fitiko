"use client";
import CrashScreen from "@/components/CrashScreen";

/** Sayfa içinde oluşan hatalar: beyaz "Application error" yerine kurtarma ekranı */
export default function ErrorPage({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  return <CrashScreen error={error} />;
}
