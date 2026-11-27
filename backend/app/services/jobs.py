"""Job store (one JSON file per job) and a single background worker that runs the pipeline."""
from __future__ import annotations

import json
import logging
import queue
import shutil
import threading
import time
import traceback
import uuid
from pathlib import Path

from app.config import JOBS_DIR, MAX_PAGES
from app.services import media
from app.services.beats import make_beats
from app.services.pdf_data import extract_data
from app.services.planner import plan_scenes
from app.services.render import build_props, run_render, write_json
from app.services.transcribe import transcribe

log = logging.getLogger("jobs")

_lock = threading.RLock()
_jobs: dict[str, dict] = {}
_queue: "queue.Queue[str]" = queue.Queue()

# Progress ranges per pipeline step.
STEPS = {
    "pdf": (2, 6, "Membaca data PDF"),
    "audio": (6, 10, "Menyiapkan audio"),
    "transcribe": (10, 32, "Mendengarkan narasi (speech-to-text)"),
    "plan": (32, 45, "AI menyusun adegan & grafik"),
    "render": (45, 98, "Membuat animasi motion graphics"),
    "finish": (98, 100, "Menyelesaikan"),
}


def job_dir(job_id: str) -> Path:
    return JOBS_DIR / job_id


def _save(job: dict) -> None:
    path = job_dir(job["id"]) / "job.json"
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(job, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def _update(job_id: str, **fields) -> dict:
    with _lock:
        job = _jobs[job_id]
        job.update(fields)
        job["updated_at"] = time.time()
        _save(job)
        return dict(job)


def _step(job_id: str, step: str, fraction: float = 0.0) -> None:
    lo, hi, label = STEPS[step]
    _update(job_id, stage=label, progress=round(lo + (hi - lo) * max(0.0, min(1.0, fraction)), 1))


def new_job_id() -> str:
    return uuid.uuid4().hex


def create_job(job_id: str, title: str, template: str, pdf_name: str, audio_name: str, captions: bool = True) -> dict:
    now = time.time()
    job = {
        "id": job_id,
        "title": title,
        "template": template,
        "captions": captions,
        "scenes": None,
        "planner": None,
        "status": "queued",
        "stage": "Menunggu antrean",
        "progress": 0,
        "created_at": now,
        "updated_at": now,
        "pdf_name": pdf_name,
        "audio_name": audio_name,
        "error": None,
        "video_url": None,
        "thumbnail_url": None,
        "duration_seconds": None,
        "pages": None,
        "language": None,
    }
    with _lock:
        _jobs[job_id] = job
        _save(job)
    _queue.put(job_id)
    return dict(job)


def list_jobs() -> list[dict]:
    with _lock:
        return sorted((dict(j) for j in _jobs.values()), key=lambda j: j["created_at"], reverse=True)


def get_job(job_id: str) -> dict | None:
    with _lock:
        job = _jobs.get(job_id)
        return dict(job) if job else None


def delete_job(job_id: str) -> bool:
    with _lock:
        job = _jobs.get(job_id)
        if not job or job["status"] == "processing":
            return False
        _jobs.pop(job_id)
    shutil.rmtree(job_dir(job_id), ignore_errors=True)
    return True


def retry_job(job_id: str) -> dict | None:
    with _lock:
        job = _jobs.get(job_id)
        if not job or job["status"] != "failed":
            return None
    job = _update(job_id, status="queued", stage="Menunggu antrean", progress=0, error=None)
    _queue.put(job_id)
    return job


def _process(job_id: str) -> None:
    d = job_dir(job_id)
    job = get_job(job_id)
    _update(job_id, status="processing", error=None)

    _step(job_id, "pdf")
    pdf_data = extract_data(d / "input.pdf", MAX_PAGES) if (d / "input.pdf").exists() else None

    _step(job_id, "audio")
    audio_src = next(d.glob("input_audio.*"))
    wav = d / "audio.wav"
    media.normalize_audio(audio_src, wav)
    speech = d / "speech_16k.wav"
    media.speech_wav(wav, speech)
    duration = media.audio_duration(wav)
    _update(job_id, duration_seconds=round(duration, 2))

    _step(job_id, "transcribe")
    words, language = transcribe(speech, duration, lambda f: _step(job_id, "transcribe", f))
    speech.unlink(missing_ok=True)
    (d / "transcript.json").write_text(json.dumps(words, ensure_ascii=False), encoding="utf-8")
    _update(job_id, language=language)

    _step(job_id, "plan")
    beats = make_beats(words, duration)
    scenes, planner = plan_scenes(beats, pdf_data, language)
    write_json({"planner": planner, "beats": beats, "scenes": scenes, "pdf_data": pdf_data}, d / "plan.json")
    _update(job_id, scenes=len(scenes), planner=planner)

    _step(job_id, "render")
    props = build_props(job_id, job["template"], beats, scenes, words, duration, language, job.get("captions", True))
    write_json(props, d / "props.json")
    out = d / "video.mp4"
    out.unlink(missing_ok=True)
    run_render(d / "props.json", out, lambda f: _step(job_id, "render", f))

    _step(job_id, "finish")
    try:
        media.make_thumbnail(out, d / "thumb.jpg", min(1.5, duration / 2))
        thumb = f"/media/{job_id}/thumb.jpg"
    except Exception:  # noqa: BLE001 - a thumbnail is optional
        thumb = None
    _update(job_id, status="done", stage="Selesai", progress=100,
            video_url=f"/media/{job_id}/video.mp4", thumbnail_url=thumb)


def _worker() -> None:
    while True:
        job_id = _queue.get()
        try:
            if get_job(job_id):
                _process(job_id)
        except Exception as exc:  # noqa: BLE001
            log.error("Job %s failed:\n%s", job_id, traceback.format_exc())
            if get_job(job_id):
                _update(job_id, status="failed", stage="Gagal", error=str(exc)[:1500])
        finally:
            _queue.task_done()


def start() -> None:
    """Loads saved jobs and starts the worker thread. Jobs interrupted by a restart are re-queued."""
    for path in sorted(JOBS_DIR.glob("*/job.json")):
        try:
            job = json.loads(path.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            continue
        _jobs[job["id"]] = job
        if job["status"] in ("queued", "processing"):
            job.update(status="queued", stage="Menunggu antrean", progress=0)
            _save(job)
            _queue.put(job["id"])
    threading.Thread(target=_worker, name="render-worker", daemon=True).start()
