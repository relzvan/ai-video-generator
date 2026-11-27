"use client";

import { useState } from "react";
import { api, mediaUrl, type Job } from "@/lib/api";

const STATUS: Record<Job["status"], { label: string; cls: string }> = {
  queued: { label: "Antre", cls: "bg-surface-2 text-muted" },
  processing: { label: "Diproses", cls: "bg-accent/15 text-accent" },
  done: { label: "Selesai", cls: "bg-success/15 text-success" },
  failed: { label: "Gagal", cls: "bg-danger/15 text-danger" },
};

const fmtDuration = (s: number | null) => {
  if (!s) return null;
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.round(s % 60)).padStart(2, "0")}`;
};

const fmtDate = (t: number) =>
  new Date(t * 1000).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function JobCard({ job, onOpen, password, onChanged }: { job: Job; onOpen: () => void; password: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const s = STATUS[job.status];
  const working = job.status === "queued" || job.status === "processing";
  const thumb = mediaUrl(job.thumbnail_url);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="flex gap-4 rounded-2xl border border-line bg-surface p-3">
      <button
        onClick={onOpen}
        disabled={job.status !== "done"}
        className="relative aspect-[9/16] w-24 shrink-0 overflow-hidden rounded-xl bg-surface-2 disabled:cursor-default sm:w-28"
        aria-label={job.status === "done" ? `Putar ${job.title}` : undefined}
      >
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center">
            {working ? (
              <div className="size-7 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
            ) : (
              <span className="text-xs text-muted">9:16</span>
            )}
          </div>
        )}
        {job.status === "done" && (
          <span className="absolute inset-0 grid place-items-center bg-black/20 opacity-0 transition hover:opacity-100">
            <svg viewBox="0 0 24 24" className="size-9 fill-white drop-shadow" aria-hidden>
              <path d="M8 5.5v13a1 1 0 0 0 1.53.85l10.4-6.5a1 1 0 0 0 0-1.7L9.53 4.65A1 1 0 0 0 8 5.5Z" />
            </svg>
          </span>
        )}
      </button>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 font-medium leading-snug">{job.title}</h3>
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>
        </div>
        <p className="mt-1 text-xs text-muted">
          {[fmtDate(job.created_at), job.template[0].toUpperCase() + job.template.slice(1), job.scenes && `${job.scenes} adegan`, fmtDuration(job.duration_seconds)]
            .filter(Boolean)
            .join(" · ")}
        </p>

        {working && (
          <div className="mt-3">
            <div className="flex justify-between text-xs">
              <span className="text-muted">{job.stage}</span>
              <span className="font-mono">{Math.round(job.progress)}%</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-gradient-to-r from-accent to-accent-2 transition-[width] duration-700"
                style={{ width: `${Math.max(2, job.progress)}%` }}
              />
            </div>
          </div>
        )}

        {job.status === "failed" && job.error && (
          <p className="mt-2 line-clamp-3 text-xs text-danger" title={job.error}>
            {job.error}
          </p>
        )}
        {err && <p className="mt-2 text-xs text-danger">{err}</p>}

        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          {job.status === "done" && (
            <>
              <button onClick={onOpen} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium hover:brightness-110">
                Putar
              </button>
              <a href={api.downloadUrl(job.id)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium hover:bg-surface-2">
                Download MP4
              </a>
            </>
          )}
          {job.status === "failed" && (
            <button
              disabled={busy}
              onClick={() => act(() => api.retryJob(password, job.id))}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium hover:brightness-110 disabled:opacity-50"
            >
              Coba lagi
            </button>
          )}
          {job.status !== "processing" && (
            <button
              disabled={busy}
              onClick={() => confirm(`Hapus "${job.title}"? Video dan file upload-nya akan dihapus.`) && act(() => api.deleteJob(password, job.id))}
              className="rounded-lg px-3 py-1.5 text-xs text-muted hover:bg-surface-2 hover:text-danger disabled:opacity-50"
            >
              Hapus
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function Player({ job, onClose }: { job: Job; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal
      aria-label={job.title}
    >
      <div className="flex max-h-full w-full max-w-sm flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="truncate font-medium">{job.title}</p>
          <button onClick={onClose} className="rounded-lg px-3 py-1 text-sm text-muted hover:bg-surface hover:text-foreground">
            Tutup
          </button>
        </div>
        <video
          src={mediaUrl(job.video_url) ?? undefined}
          controls
          autoPlay
          playsInline
          className="aspect-[9/16] max-h-[78vh] w-full rounded-2xl bg-black object-contain"
        />
        <a
          href={api.downloadUrl(job.id)}
          className="mt-3 rounded-xl bg-accent py-2.5 text-center text-sm font-semibold hover:brightness-110"
        >
          Download MP4
        </a>
      </div>
    </div>
  );
}

export default function JobList({
  jobs,
  error,
  password,
  onChanged,
}: {
  jobs: Job[];
  error: string | null;
  password: string;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState<Job | null>(null);

  return (
    <section>
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-base font-semibold">Video kamu</h2>
        <span className="text-xs text-muted">{jobs.length} video</span>
      </div>
      {error && <p className="mb-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      {jobs.length === 0 ? (
        <div className="grid place-items-center rounded-2xl border border-dashed border-line px-6 py-16 text-center">
          <p className="font-medium">Belum ada video</p>
          <p className="mt-1 max-w-xs text-sm text-muted">
            Upload PDF dan audio di samping. Video pertama biasanya selesai dalam beberapa menit.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} password={password} onChanged={onChanged} onOpen={() => setOpen(job)} />
          ))}
        </div>
      )}
      {open && <Player job={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
