export type Template = "modern" | "bold" | "minimal";
export type JobStatus = "queued" | "processing" | "done" | "failed";

export type Job = {
  id: string;
  title: string;
  template: Template;
  status: JobStatus;
  stage: string;
  progress: number;
  created_at: number;
  pdf_name: string;
  audio_name: string;
  error: string | null;
  video_url: string | null;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  scenes: number | null;
  captions?: boolean;
};

export type Health = { status: string; password_required: boolean };

/** Empty in production (same origin); http://localhost:8000 during development. */
export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

export const mediaUrl = (path: string | null) => (path ? `${API_BASE}${path}` : null);

const PASSWORD_KEY = "aivg-password";

export const getSavedPassword = (): string => {
  try {
    return localStorage.getItem(PASSWORD_KEY) ?? "";
  } catch {
    return "";
  }
};

export const savePassword = (value: string) => {
  try {
    if (value) localStorage.setItem(PASSWORD_KEY, value);
    else localStorage.removeItem(PASSWORD_KEY);
  } catch {
    /* storage unavailable: password lives only in memory */
  }
};

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function request<T>(path: string, password: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { ...(init.headers ?? {}), "X-App-Password": password },
    });
  } catch {
    throw new ApiError("Server tidak bisa dihubungi. Mungkin sedang bangun dari mode tidur, coba lagi sebentar.", 0);
  }
  if (!res.ok) {
    let detail = `Terjadi kesalahan (${res.status}).`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* non-JSON error */
    }
    throw new ApiError(detail, res.status);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  health: () => request<Health>("/api/health", ""),
  checkPassword: (pw: string) => request<{ ok: boolean }>("/api/auth/check", pw),
  listJobs: (pw: string) => request<Job[]>("/api/jobs", pw),
  retryJob: (pw: string, id: string) => request<Job>(`/api/jobs/${id}/retry`, pw, { method: "POST" }),
  deleteJob: (pw: string, id: string) => request<void>(`/api/jobs/${id}`, pw, { method: "DELETE" }),
  downloadUrl: (id: string) => `${API_BASE}/api/jobs/${id}/download`,

  /** Uses XHR so the upload progress can be shown. */
  createJob: (pw: string, form: FormData, onProgress: (fraction: number) => void) =>
    new Promise<Job>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_BASE}/api/jobs`);
      xhr.setRequestHeader("X-App-Password", pw);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        let body: { detail?: unknown } & Partial<Job> = {};
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          /* ignore */
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(body as Job);
        else reject(new ApiError(typeof body.detail === "string" ? body.detail : `Upload gagal (${xhr.status}).`, xhr.status));
      };
      xhr.onerror = () => reject(new ApiError("Upload gagal: server tidak bisa dihubungi.", 0));
      xhr.send(form);
    }),
};
