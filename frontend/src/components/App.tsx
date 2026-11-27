"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError, getSavedPassword, savePassword, type Job } from "@/lib/api";
import CreateForm from "./CreateForm";
import JobList from "./JobList";
import PasswordGate from "./PasswordGate";

type AuthState = "checking" | "locked" | "ready" | "offline";

/** Works out whether the site is open, locked, or the server is unreachable. */
async function resolveAuth(): Promise<{ state: AuthState; pw: string }> {
  try {
    const health = await api.health();
    if (!health.password_required) return { state: "ready", pw: "" };
    const saved = getSavedPassword();
    if (saved) {
      try {
        await api.checkPassword(saved);
        return { state: "ready", pw: saved };
      } catch {
        savePassword("");
      }
    }
    return { state: "locked", pw: "" };
  } catch {
    return { state: "offline", pw: "" };
  }
}

export default function App() {
  const [auth, setAuth] = useState<AuthState>("checking");
  const [password, setPassword] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [listError, setListError] = useState<string | null>(null);

  const connect = useCallback(() => {
    resolveAuth().then(({ state, pw }) => {
      setPassword(pw);
      setAuth(state);
    });
  }, []);

  useEffect(connect, [connect]);

  const refresh = useCallback(() => {
    api.listJobs(password).then(
      (list) => {
        setJobs(list);
        setListError(null);
      },
      (e) => {
        if (e instanceof ApiError && e.status === 401) {
          savePassword("");
          setAuth("locked");
        } else {
          setListError(e instanceof Error ? e.message : String(e));
        }
      },
    );
  }, [password]);

  // Load jobs, then poll while any job is still working.
  const busy = jobs.some((j) => j.status === "queued" || j.status === "processing");
  useEffect(() => {
    if (auth !== "ready") return;
    refresh();
    const id = setInterval(refresh, busy ? 3000 : 15000);
    return () => clearInterval(id);
  }, [auth, refresh, busy]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-8 sm:px-6">
      <header className="mb-10 flex items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-accent to-accent-2 shadow-lg shadow-accent/30">
          <svg viewBox="0 0 24 24" className="size-5 fill-white" aria-hidden>
            <path d="M8 5.5v13a1 1 0 0 0 1.53.85l10.4-6.5a1 1 0 0 0 0-1.7L9.53 4.65A1 1 0 0 0 8 5.5Z" />
          </svg>
        </div>
        <div>
          <h1 className="text-lg font-semibold leading-tight">AI Video Generator</h1>
          <p className="text-sm text-muted">Suara ElevenLabs (+ data PDF) → video motion graphics 9:16</p>
        </div>
      </header>

      {auth === "checking" && <p className="text-muted">Menghubungkan ke server…</p>}

      {auth === "offline" && (
        <div className="rounded-2xl border border-line bg-surface p-6">
          <p className="font-medium">Server belum bisa dihubungi.</p>
          <p className="mt-1 text-sm text-muted">
            Kalau website ini baru dibuka setelah lama tidak dipakai, server gratis sedang bangun. Tunggu sekitar 1 menit.
          </p>
          <button
            onClick={() => {
              setAuth("checking");
              connect();
            }}
            className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-medium hover:brightness-110">
            Coba lagi
          </button>
        </div>
      )}

      {auth === "locked" && (
        <PasswordGate
          onUnlock={(pw) => {
            savePassword(pw);
            setPassword(pw);
            setAuth("ready");
          }}
        />
      )}

      {auth === "ready" && (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
          <CreateForm password={password} onCreated={(job) => setJobs((prev) => [job, ...prev])} />
          <JobList
            jobs={jobs}
            error={listError}
            password={password}
            onChanged={refresh}
          />
        </div>
      )}
    </div>
  );
}
