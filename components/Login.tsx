"use client";
import { FormEvent, ReactNode, useEffect, useState } from "react";
import { api, Conn, demoOverride, downloadCodeGs, exitDemo, getConn, hasEnvUrl, ping, resetDemo, setConn, setSession, warmUp } from "@/lib/api";
import { today } from "@/lib/date";
import type { Session } from "@/lib/types";
import { Spinner } from "./ui";
import { ICalendar, IDumbbell, IFood, ILock, ITrend, IUser, IUsers } from "./icons";

const FEATURES: [ReactNode, string, string][] = [
  [<IDumbbell key="d" size={18} />, "Haftalık program", "Set, tekrar, dinlenme ve set bazlı ağırlık takibi"],
  [<IFood key="f" size={18} />, "Beslenme", "Kalori/makro hedefi, fotoğraflı öğün ve su takibi"],
  [<ICalendar key="c" size={18} />, "Randevu", "Müsaitlik, talep onayı, paketten otomatik ders düşme"],
  [<ITrend key="t" size={18} />, "Gelişim", "Kilo, ölçü ve haftalık check-in grafikleri"],
];

function Logo({ big }: { big?: boolean }) {
  return (
    <div className={big ? "mb-8" : "mb-7 text-center"}>
      <img
        src="./icon.svg"
        alt=""
        width={72}
        height={72}
        className={`${big ? "mb-6" : "mx-auto mb-3"} h-[72px] w-[72px] rounded-[22%] shadow-[0_0_48px_-6px] shadow-g/70 ring-1 ring-white/10`}
      />
      <h1 className={`${big ? "text-5xl" : "text-[34px]"} font-black tracking-tight`}>
        Fiti<span className="text-g">ko</span>
      </h1>
      <p className="mt-1 text-[15px] text-neutral-400">Antrenör & öğrenci takip sistemi</p>
    </div>
  );
}

/** Masaüstünde sol tanıtım paneli (sunum/ilk izlenim için) */
function Hero() {
  return (
    <div className="hidden max-w-md lg:block">
      <Logo big />
      <h2 className="mb-3 text-[34px] font-extrabold leading-[1.15] tracking-tight">
        Öğrencilerini <span className="text-g">tek ekrandan</span> yönet.
      </h2>
      <p className="mb-8 text-neutral-400">Program, beslenme, randevu ve gelişim takibi; antrenör ve öğrenci için tek uygulamada. Telefona uygulama gibi eklenir.</p>
      <ul className="space-y-4">
        {FEATURES.map(([ic, t, d]) => (
          <li key={t} className="flex gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-g/10 text-g ring-1 ring-g/20">{ic}</span>
            <div>
              <b className="block text-[15px]">{t}</b>
              <span className="text-sm text-neutral-400">{d}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** İlk kurulum: Apps Script Web App adresi veya demo modu */
function Setup({ onDone }: { onDone: () => void }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault();
    const u = url.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(u)) return setErr("Adres https://script.google.com/macros/s/…/exec biçiminde olmalı.");
    setBusy(true);
    setErr("");
    try {
      await ping(u);
      setConn({ mode: "remote", url: u });
      onDone();
    } catch (e: any) {
      setErr("Bağlanılamadı: " + (e?.message || e) + ". Dağıtımda erişimin 'Herkes' olduğundan emin ol.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <form onSubmit={save} className="card">
        <b className="mb-1 block">Sunucu bağlantısı</b>
        <p className="mb-3 text-xs text-neutral-400">Google Sheets + Apps Script ile dağıttığın Web App adresini yapıştır. Bu ayar yalnızca bu cihazda saklanır.</p>
        <input className="inp mb-2 font-mono text-xs" placeholder="https://script.google.com/macros/s/…/exec" value={url} onChange={(e) => setUrl(e.target.value)} />
        {err && <div className="mb-2 text-xs text-red-400">{err}</div>}
        <button className="pri w-full" disabled={busy}>
          {busy ? <Spinner /> : "Bağlan"}
        </button>
        <button type="button" className="mt-3 w-full text-xs text-neutral-400 underline" onClick={downloadCodeGs}>
          Code.gs dosyasını indir (kurulum için)
        </button>
      </form>
      <div className="my-4 text-center text-xs text-neutral-500">— veya —</div>
      <button
        className="btn w-full py-3"
        onClick={() => {
          setConn({ mode: "demo" });
          onDone();
        }}
      >
        🧪 Demo modunda dene
      </button>
      <p className="mt-2 text-center text-[11px] text-neutral-500">Demo, örnek verilerle tamamen bu tarayıcıda çalışır.</p>
    </div>
  );
}

type Role = "student" | "coach";

export default function Login() {
  const [conn, setC] = useState<Conn | null>(() => getConn());
  const [role, setRole] = useState<Role>("student");
  const [code, setCode] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Kullanıcı kodunu/şifresini yazarken sunucuyu uyandır: giriş isteği soğuk başlangıç beklemesin
  useEffect(() => warmUp(), [conn]);

  async function login(e: FormEvent) {
    e.preventDefault();
    setErr("");
    if (role === "student" && !/^[A-Z0-9]{6}$/.test(code)) return setErr("Erişim kodu 6 karakterdir (ör. KAYA42).");
    if (role === "coach" && (!username.trim() || !password)) return setErr("Kullanıcı adı ve şifreni gir.");
    setBusy(true);
    try {
      const r = await api<Session & { dashboard?: unknown; mustChange?: boolean }>(
        "login",
        role === "coach" ? { role, username: username.trim(), password, pin: password } : { role, code }
      );
      // Yeni Code.gs girişte ilk ekranın verisini de döner: panel ikinci bir istek beklemeden açılır
      const { dashboard, mustChange, ...s } = r;
      void mustChange;
      setSession(
        s as Session,
        s.role === "coach" ? { action: "coach.dashboard", params: {}, value: dashboard } : { action: "student.dashboard", params: { date: today() }, value: dashboard }
      );
    } catch (e: any) {
      setErr(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  const demo = conn?.mode === "demo";

  return (
    <div className="min-h-dvh">
      <div className="hero-glow pointer-events-none fixed inset-0 -z-10" aria-hidden />
      <div className="mx-auto flex min-h-dvh max-w-6xl items-center justify-center gap-16 px-5 py-10 lg:justify-between lg:px-12">
        <Hero />
        <div className="w-full max-w-md">
          <div className="lg:hidden">
            <Logo />
          </div>
          {!conn ? (
            <Setup onDone={() => setC(getConn())} />
          ) : (
            <>
              <div className="card mb-3 p-5 shadow-[0_20px_60px_-30px_rgba(0,0,0,.8)] lg:p-7">
                <h2 className="mb-1 hidden text-2xl font-extrabold tracking-tight lg:block">Giriş yap</h2>
                <p className="mb-4 hidden text-sm text-neutral-400 lg:block">Öğrenci kodunla ya da antrenör hesabınla devam et.</p>
                <div role="tablist" className="mb-5 grid grid-cols-2 gap-1 rounded-[14px] bg-neutral-800/70 p-1">
                  {(
                    [
                      ["student", <IUser key="u" size={17} />, "Öğrenciyim"],
                      ["coach", <IUsers key="c" size={17} />, "Antrenörüm"],
                    ] as [Role, ReactNode, string][]
                  ).map(([id, ic, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={role === id}
                      onClick={() => {
                        setRole(id);
                        setErr("");
                      }}
                      className={`flex items-center justify-center gap-2 rounded-[11px] py-2.5 text-sm font-semibold transition ${role === id ? "bg-neutral-600 text-white shadow" : "text-neutral-400"}`}
                    >
                      {ic}
                      {label}
                    </button>
                  ))}
                </div>
                <form onSubmit={login}>
                  {role === "student" ? (
                    <>
                      <label className="mb-2 block text-sm font-medium text-neutral-300" htmlFor="stu-code">
                        Erişim kodun
                      </label>
                      <input
                        id="stu-code"
                        className="inp mb-2 py-3.5 text-center font-mono text-2xl uppercase tracking-[0.4em]"
                        maxLength={6}
                        autoCapitalize="characters"
                        autoComplete="off"
                        placeholder="KAYA42"
                        value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                      />
                      <p className="mb-4 text-xs text-neutral-500">6 haneli kodunu antrenörün verir. Şifre gerekmez.</p>
                    </>
                  ) : (
                    <>
                      <label className="mb-1.5 block text-sm font-medium text-neutral-300" htmlFor="coach-user">
                        Kullanıcı adı
                      </label>
                      <input
                        id="coach-user"
                        className="inp mb-3 py-3"
                        name="username"
                        autoComplete="username"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="admin"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                      />
                      <label className="mb-1.5 block text-sm font-medium text-neutral-300" htmlFor="coach-pass">
                        Şifre
                      </label>
                      <div className="relative mb-4">
                        <input
                          id="coach-pass"
                          className="inp py-3 pr-16"
                          name="password"
                          type={show ? "text" : "password"}
                          autoComplete="current-password"
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                        />
                        <button type="button" className="absolute inset-y-0 right-2 px-2 text-xs font-medium text-neutral-400" onClick={() => setShow(!show)}>
                          {show ? "Gizle" : "Göster"}
                        </button>
                      </div>
                    </>
                  )}
                  {err && <div className="mb-3 rounded-xl bg-red-500/10 p-2.5 text-sm text-red-400">{err}</div>}
                  <button className="pri flex w-full items-center justify-center gap-2 py-3.5 text-[17px]" disabled={busy}>
                    {busy ? (
                      <>
                        <Spinner /> Giriş yapılıyor…
                      </>
                    ) : (
                      "Giriş yap"
                    )}
                  </button>
                </form>
              </div>

              {demo && (
                <div className="card border-dashed text-center text-xs text-neutral-400">
                  🧪 <b className="text-neutral-200">Demo modu</b> · Antrenör: <b className="font-mono text-g">admin</b> / <b className="font-mono text-g">admin123</b> · Öğrenci kodları:{" "}
                  <b className="font-mono text-g">KAYA42</b>, <b className="font-mono text-g">AYDN18</b>, <b className="font-mono text-g">DEMR35</b>
                  <div className="mt-2 flex justify-center gap-4">
                    <button
                      className="underline"
                      onClick={() => {
                        if (confirm("Demo verileri sıfırlansın mı?")) {
                          resetDemo();
                          location.reload();
                        }
                      }}
                    >
                      Demo verilerini sıfırla
                    </button>
                    {demoOverride() && (
                      <button
                        className="underline"
                        onClick={() => {
                          exitDemo();
                          setC(getConn());
                        }}
                      >
                        Demodan çık
                      </button>
                    )}
                  </div>
                </div>
              )}
              {!demo && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-neutral-500">
                  <ILock size={12} /> Bağlantı şifreli · Veriler antrenörün Google hesabında
                </div>
              )}
              {!hasEnvUrl() ? (
                <button
                  className="mx-auto mt-3 block text-center text-xs text-neutral-500 underline"
                  onClick={() => {
                    setConn(null);
                    setC(getConn());
                  }}
                >
                  Sunucu bağlantısını değiştir
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
