"use client";

import { useState } from "react";
import { api } from "@/lib/api";

export default function PasswordGate({ onUnlock }: { onUnlock: (password: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api.checkPassword(value);
      onUnlock(value);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password salah.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto mt-16 max-w-sm rounded-2xl border border-line bg-surface p-6">
      <h2 className="text-lg font-semibold">Masuk</h2>
      <p className="mt-1 text-sm text-muted">Website ini dikunci. Masukkan password untuk melanjutkan.</p>
      <input
        type="password"
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Password"
        className="mt-5 w-full rounded-lg border border-line bg-surface-2 px-3 py-2.5 outline-none focus:border-accent"
      />
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      <button
        disabled={!value || loading}
        className="mt-4 w-full rounded-lg bg-accent py-2.5 font-medium hover:brightness-110 disabled:opacity-50"
      >
        {loading ? "Memeriksa…" : "Masuk"}
      </button>
    </form>
  );
}
