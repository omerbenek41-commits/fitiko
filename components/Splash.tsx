"use client";
import { useEffect, useState } from "react";

const DURATION = 2600; // ms, toplam açılış süresi
const SEEN = "fitiko:intro";

/** Açılış ekranı (OKM Puzzle'daki stüdyo girişi gibi): bar ortadan açılır, plakalar sırayla takılır, Fitiko yazısı
 *  ve slogan belirir, ince yükleme çizgisi dolar; sonra giriş/ana ekrana geçer. Statik HTML'de de vardır (ekran
 *  boş/beyaz görünmez). Uygulama her açıldığında bir kez çıkar (aynı sekmede yenilemede çıkmaz), dokununca atlanır.
 *  Bu sırada uygulama arkada yüklenir ve sunucu uyanır; yani açılış süresi bekleme olarak eklenmez. */
export default function Splash() {
  const [phase, setPhase] = useState<"on" | "out" | "off">("on");

  useEffect(() => {
    let seen = false;
    try {
      seen = !!sessionStorage.getItem(SEEN);
      sessionStorage.setItem(SEEN, "1");
    } catch {
      /* gizli sekme vb. */
    }
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const total = seen ? 250 : reduce ? 900 : DURATION;
    const t1 = setTimeout(() => setPhase("out"), Math.max(0, total - 400));
    const t2 = setTimeout(() => setPhase("off"), total);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (phase === "off") return null;
  const skip = () => {
    setPhase("out");
    setTimeout(() => setPhase("off"), 380);
  };
  return (
    <div className={`splash ${phase === "out" ? "out" : ""}`} onClick={skip} role="presentation" aria-label="Fitiko">
      <div className="splash-glow" />
      <div className="splash-stack">
        <div className="splash-card">
          <svg viewBox="0 0 512 512" className="splash-icon" aria-hidden>
            <rect width="512" height="512" rx="112" fill="#0d0f0e" />
            <rect className="sp-bar" x="56" y="236" width="400" height="40" rx="20" fill="#eef2ef" />
            <g fill="#34d27b">
              <rect className="sp-p1" x="104" y="150" width="50" height="212" rx="18" />
              <rect className="sp-p1 r" x="358" y="150" width="50" height="212" rx="18" />
              <rect className="sp-p2" x="162" y="186" width="34" height="140" rx="14" />
              <rect className="sp-p2 r" x="316" y="186" width="34" height="140" rx="14" />
            </g>
            <g fill="#ff8a3d">
              <rect className="sp-c" x="204" y="222" width="18" height="68" rx="7" />
              <rect className="sp-c r" x="290" y="222" width="18" height="68" rx="7" />
            </g>
          </svg>
          <span className="splash-shine" />
        </div>
        <div className="splash-word">
          <span className="w1">Fiti</span>
          <span className="w2">ko</span>
        </div>
        <p className="splash-tag">Antrenman · Beslenme · Gelişim</p>
        <span className="splash-load">
          <i />
        </span>
      </div>
    </div>
  );
}
