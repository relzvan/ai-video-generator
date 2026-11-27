"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, type Job, type Template } from "@/lib/api";

const TEMPLATES: { id: Template; name: string; desc: string; swatch: string }[] = [
  { id: "modern", name: "Modern", desc: "Gelap, ungu & cyan, grid bergerak", swatch: "from-[#1B1240] via-[#8B5CF6] to-[#22D3EE]" },
  { id: "bold", name: "Bold", desc: "Hitam-kuning, teks besar kapital", swatch: "from-black via-[#1A1A1A] to-[#FACC15]" },
  { id: "minimal", name: "Minimal", desc: "Terang, elegan, aksen oranye", swatch: "from-[#F4F1EA] via-[#E8E2D5] to-[#FF5A36]" },
];

const MAX_MB = 50;

function DropZone({
  label,
  hint,
  accept,
  file,
  onFile,
  icon,
}: {
  label: string;
  hint: string;
  accept: string;
  file: File | null;
  onFile: (f: File | null) => void;
  icon: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      className={`flex cursor-pointer items-center gap-4 rounded-xl border border-dashed p-4 transition ${
        over ? "border-accent bg-accent/10" : file ? "border-accent/60 bg-surface-2" : "border-line hover:border-muted"
      }`}
    >
      <div className={`grid size-11 shrink-0 place-items-center rounded-lg ${file ? "bg-accent/20 text-accent" : "bg-surface-2 text-muted"}`}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{label}</p>
        <p className="truncate text-xs text-muted">
          {file ? `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB` : hint}
        </p>
      </div>
      {file && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onFile(null);
            if (input.current) input.current.value = "";
          }}
          className="rounded-md px-2 py-1 text-xs text-muted hover:bg-surface hover:text-foreground"
        >
          Ganti
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
    </div>
  );
}

export default function CreateForm({ password, onCreated }: { password: string; onCreated: (job: Job) => void }) {
  const [title, setTitle] = useState("");
  const [pdf, setPdf] = useState<File | null>(null);
  const [audio, setAudio] = useState<File | null>(null);
  const [template, setTemplate] = useState<Template>("modern");
  const [upload, setUpload] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const audioUrl = useMemo(() => (audio ? URL.createObjectURL(audio) : null), [audio]);
  useEffect(() => () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
  }, [audioUrl]);

  const pick = (kind: "pdf" | "audio") => (f: File | null) => {
    setError(null);
    if (f && f.size > MAX_MB * 1024 * 1024) {
      setError(`${f.name} lebih dari ${MAX_MB} MB.`);
      return;
    }
    if (kind === "pdf") {
      if (f && !f.name.toLowerCase().endsWith(".pdf")) return setError("File dokumen harus PDF.");
      setPdf(f);
      if (f && !title) setTitle(f.name.replace(/\.pdf$/i, ""));
    } else {
      setAudio(f);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdf || !audio) return;
    setError(null);
    setUpload(0);
    const form = new FormData();
    form.append("title", title);
    form.append("template", template);
    form.append("pdf", pdf);
    form.append("audio", audio);
    try {
      const job = await api.createJob(password, form, setUpload);
      onCreated(job);
      setTitle("");
      setPdf(null);
      setAudio(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUpload(null);
    }
  };

  const uploading = upload !== null;

  return (
    <form onSubmit={submit} className="h-fit rounded-2xl border border-line bg-surface p-5 sm:p-6 lg:sticky lg:top-6">
      <h2 className="text-base font-semibold">Buat video baru</h2>
      <p className="mt-1 text-sm text-muted">Upload PDF dan audio narasi. Sistem akan membuat animasinya otomatis.</p>

      <label className="mt-5 block text-xs font-medium uppercase tracking-wide text-muted">Judul</label>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Contoh: 5 Kebiasaan Kreator Produktif"
        maxLength={120}
        className="mt-1.5 w-full rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-sm outline-none focus:border-accent"
      />

      <div className="mt-4 space-y-3">
        <DropZone
          label="File PDF"
          hint="Klik atau seret PDF ke sini (maks. 50 MB)"
          accept=".pdf,application/pdf"
          file={pdf}
          onFile={pick("pdf")}
          icon={
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
              <path d="M14 3v5h5M9 13h6M9 17h4" />
            </svg>
          }
        />
        <DropZone
          label="Audio ElevenLabs"
          hint="MP3, WAV atau M4A (maks. 50 MB)"
          accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*"
          file={audio}
          onFile={pick("audio")}
          icon={
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M9 18V6l10-2v12" />
              <circle cx="6.5" cy="18" r="2.5" />
              <circle cx="16.5" cy="16" r="2.5" />
            </svg>
          }
        />
        {audioUrl && <audio controls src={audioUrl} className="h-10 w-full" />}
      </div>

      <p className="mt-5 text-xs font-medium uppercase tracking-wide text-muted">Template animasi</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTemplate(t.id)}
            aria-pressed={template === t.id}
            className={`rounded-xl border p-2 text-left transition ${
              template === t.id ? "border-accent bg-accent/10 ring-1 ring-accent" : "border-line hover:border-muted"
            }`}
          >
            <div className={`aspect-[9/12] w-full rounded-lg bg-gradient-to-b ${t.swatch}`} />
            <p className="mt-2 text-sm font-medium">{t.name}</p>
            <p className="text-[11px] leading-tight text-muted">{t.desc}</p>
          </button>
        ))}
      </div>

      {error && <p className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      <button
        disabled={!pdf || !audio || uploading}
        className="mt-5 w-full rounded-xl bg-gradient-to-r from-accent to-[#6d5cf6] py-3 font-semibold shadow-lg shadow-accent/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {uploading ? `Mengupload… ${Math.round((upload ?? 0) * 100)}%` : "Generate Video"}
      </button>
      {!uploading && (!pdf || !audio) && (
        <p className="mt-2 text-center text-xs text-muted">Pilih PDF dan audio dulu.</p>
      )}
    </form>
  );
}
