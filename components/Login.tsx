"use client";
import { FormEvent, useState } from "react";
import { api, Conn, downloadCodeGs, getConn, hasEnvUrl, ping, resetDemo, setConn, setSession } from "@/lib/api";
import type { Session } from "@/lib/types";
import { Spinner, Tabs } from "./ui";

function Logo() {
  return (
    <div className="mb-8 text-center">
      <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-2xl bg-g text-3xl font-black text-black shadow-[0_0_40px_-8px] shadow-g">PT</div>
      <h1 className="text-3xl font-black tracking-tight">
        PT<span className="text-g">-Flow</span>
      </h1>
      <p className="mt-1 text-sm text-neutral-400">Antrenör & öğrenci takip sistemi</p>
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

export default function Login() {
  const [conn, setC] = useState<Conn | null>(() => getConn());
  const [role, setRole] = useState<"student" | "coach">("student");
  const [code, setCode] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function login(e: FormEvent) {
    e.preventDefault();
    setErr("");
    if (role === "student" && !/^[A-Z0-9]{6}$/.test(code)) return setErr("Erişim kodu 6 karakterdir (ör. KAYA42).");
    if (role === "coach" && (!username.trim() || !password)) return setErr("Kullanıcı adı ve şifreni gir.");
    setBusy(true);
    try {
      const s = await api<Session>("login", role === "coach" ? { role, username: username.trim(), password, pin: password } : { role, code });
      setSession(s);
    } catch (e: any) {
      setErr(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col justify-center px-5 py-10">
      <Logo />
      {!conn ? (
        <Setup onDone={() => setC(getConn())} />
      ) : (
        <>
          <Tabs<"student" | "coach">
            value={role}
            onChange={(r) => {
              setRole(r);
              setErr("");
            }}
            items={[
              ["student", "🎯 Öğrenciyim"],
              ["coach", "🧑‍🏫 Antrenörüm"],
            ]}
          />
          <form onSubmit={login} className="card">
            {role === "student" ? (
              <>
                <label className="mb-2 block text-sm text-neutral-300">Erişim kodun</label>
                <input
                  className="inp mb-1 text-center font-mono text-2xl uppercase tracking-[0.4em]"
                  maxLength={6}
                  autoCapitalize="characters"
                  autoComplete="off"
                  placeholder="KAYA42"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                />
                <p className="mb-3 text-xs text-neutral-500">Kodunu antrenörün verir. Şifre gerekmez.</p>
              </>
            ) : (
              <>
                <label className="mb-1 block text-sm text-neutral-300" htmlFor="coach-user">
                  Kullanıcı adı
                </label>
                <input
                  id="coach-user"
                  className="inp mb-3"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="kullanıcı adın"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
                <label className="mb-1 block text-sm text-neutral-300" htmlFor="coach-pass">
                  Şifre
                </label>
                <div className="relative mb-3">
                  <input
                    id="coach-pass"
                    className="inp pr-16"
                    name="password"
                    type={show ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button type="button" className="absolute inset-y-0 right-2 px-2 text-xs text-neutral-400" onClick={() => setShow(!show)}>
                    {show ? "Gizle" : "Göster"}
                  </button>
                </div>
              </>
            )}
            {err && <div className="mb-3 rounded-lg bg-red-500/10 p-2 text-sm text-red-400">{err}</div>}
            <button className="pri w-full py-3 text-lg" disabled={busy}>
              {busy ? <Spinner /> : "Giriş yap"}
            </button>
          </form>

          {conn.mode === "demo" && (
            <div className="card border-dashed text-center text-xs text-neutral-400">
              🧪 <b className="text-neutral-200">Demo modu</b> · Antrenör: <b className="font-mono text-g">admin</b> / <b className="font-mono text-g">1234</b> · Öğrenci kodları: <b className="font-mono text-g">KAYA42</b>, <b className="font-mono text-g">AYDN18</b>
              <button
                className="mt-2 block w-full underline"
                onClick={() => {
                  if (confirm("Demo verileri sıfırlansın mı?")) {
                    resetDemo();
                    location.reload();
                  }
                }}
              >
                Demo verilerini sıfırla
              </button>
            </div>
          )}
          {!hasEnvUrl() || conn.mode === "demo" ? (
            <button
              className="mt-2 text-center text-xs text-neutral-500 underline"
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
  );
}
