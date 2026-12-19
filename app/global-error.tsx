"use client";
import "./globals.css";
import CrashScreen from "@/components/CrashScreen";

/** Kök yerleşimde (layout) oluşan hatalar için son güvenlik ağı */
export default function GlobalError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="tr">
      <body>
        <CrashScreen error={error} />
      </body>
    </html>
  );
}
