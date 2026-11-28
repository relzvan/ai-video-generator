"""Job store and the single background worker.

A job = one narration → video project. Every render (the first one and each revision) creates a
numbered version (scenes_vN.json + video_vN.mp4), so earlier versions can be restored.
The same worker also analyses reference styles, so only one heavy task runs at a time.
"""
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

from app.config import JOB_RETENTION_DAYS, JOBS_DIR, MAX_PAGES, TEMPLATES
from app.services import cuts, depth, media, style as styles, tour
from app.services.beats import make_beats
from app.services.pdf_data import extract_data
from app.services.planner import plan_scenes, plan_talking_head
from app.services.render import build_props, build_th_props, internal_media_url, run_render, write_json
from app.services.transcribe import transcribe

log = logging.getLogger("jobs")

_lock = threading.RLock()
_jobs: dict[str, dict] = {}
_queue: "queue.Queue[tuple[str, str, dict]]" = queue.Queue()

# Progress ranges per pipeline step (first render).
STEPS = {
    "pdf": (2, 6, "Reading PDF data"),
    "audio": (6, 10, "Preparing audio"),
    "transcribe": (10, 32, "Listening to the narration"),
    "plan": (32, 45, "AI is planning scenes & charts"),
    "render": (45, 98, "Animating"),
    "finish": (98, 100, "Finishing"),
}

# Talking-head mode (speaker footage).
TH_STEPS = {
    "pdf": (1, 3, "Reading PDF data"),
    "audio": (3, 6, "Reading the video's audio"),
    "transcribe": (6, 22, "Listening to the speaker"),
    "video": (22, 34, "Preparing the footage"),
    "plan": (34, 44, "AI is planning the edit"),
    "render": (44, 98, "Editing & animating"),
    "finish": (98, 100, "Finishing"),
}
TH_BEAT_SECONDS = 4.0

# Property tour mode (listing photos).
TOUR_STEPS = {
    "photos": (2, 12, "Preparing the photos"),
    "depth": (12, 30, "AI is measuring depth in each photo"),
    "plan": (30, 34, "Planning the camera moves"),
    "render": (34, 98, "Filming the tour"),
    "finish": (98, 100, "Finishing"),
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


def _step(job_id: str, step: str, fraction: float = 0.0, steps: dict = STEPS) -> None:
    lo, hi, label = steps[step]
    _update(job_id, stage=label, progress=round(lo + (hi - lo) * max(0.0, min(1.0, fraction)), 1))


def new_job_id() -> str:
    return uuid.uuid4().hex


def valid_template(template: str) -> bool:
    if template in TEMPLATES:
        return True
    if template.startswith("style:"):
        s = styles.load(template[6:])
        return bool(s and s.get("status") == "done")
    return False


def template_names() -> list[str]:
    return list(TEMPLATES) + [f"style:{s['id']}" for s in styles.list_styles() if s.get("status") == "done"]


def _style_for(template: str) -> dict | None:
    return styles.load(template[6:]) if template.startswith("style:") else None


# ---------- public API ----------

def create_job(job_id: str, title: str, template: str, pdf_name: str, audio_name: str, captions: bool = True,
               mode: str = "voiceover", cut_silences: bool = True, sfx: bool = True, tour_input: dict | None = None) -> dict:
    """mode: "voiceover" (audio → motion graphics), "talking_head" (speaker footage + overlays) or
    "property_tour" (listing photos → cinematic tour; tour_input = {photos, shots, settings}).
    For talking-head jobs audio_name is the uploaded video's file name."""
    now = time.time()
    job = {
        "id": job_id,
        "title": title,
        "mode": mode,
        "cut_silences": cut_silences,
        "sfx": sfx,
        "seconds_removed": None,
        "template": template,
        "captions": captions,
        "status": "queued",
        "stage": "Waiting in queue",
        "progress": 0,
        "created_at": now,
        "updated_at": now,
        "pdf_name": pdf_name,
        "audio_name": audio_name,
        "error": None,
        "video_url": None,
        "thumbnail_url": None,
        "duration_seconds": None,
        "scenes": None,
        "planner": None,
        "language": None,
        "versions": [],
        "current_version": None,
        "pending_render": None,
    }
    if tour_input is not None:
        job["tour_input"] = tour_input
        job["photos"] = len(tour_input["photos"])
    with _lock:
        _jobs[job_id] = job
        _save(job)
    _queue.put(("job", job_id, {}))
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
    if job.get("pending_render"):  # a failed revision: render it again
        job = _update(job_id, status="queued", stage="Waiting in queue", progress=0, error=None)
        _queue.put(("render", job_id, job["pending_render"]))
        return job
    if job.get("versions"):  # failed revision whose request was lost: just go back to the last good version
        return _update(job_id, status="done", stage="Ready", progress=100, error=None)
    job = _update(job_id, status="queued", stage="Waiting in queue", progress=0, error=None)
    _queue.put(("job", job_id, {}))
    return job


def plan_data(job_id: str) -> dict:
    """Beats, scenes of the current version, PDF data and look; used by the revision tools."""
    job = get_job(job_id)
    d = job_dir(job_id)
    plan = json.loads((d / "plan.json").read_text(encoding="utf-8"))
    current = json.loads((d / f"scenes_v{job['current_version']}.json").read_text(encoding="utf-8"))
    return {
        "beats": plan["beats"],
        "pdf_data": plan.get("pdf_data"),
        "scenes": current["scenes"],
        "look": {"template": current["template"], "captions": current["captions"]},
        "language": job.get("language"),
        "mode": job.get("mode", "voiceover"),
    }


def tour_data(job_id: str) -> dict:
    """Photos, shots and settings of the current version of a property tour."""
    job = get_job(job_id)
    d = job_dir(job_id)
    plan = json.loads((d / "tour.json").read_text(encoding="utf-8"))
    current = json.loads((d / f"scenes_v{job['current_version']}.json").read_text(encoding="utf-8"))
    return {"photos": plan["photos"], "shots": current["shots"], "settings": current["settings"],
            "resolved": current.get("resolved") or [s["move"] for s in current["shots"]]}


def queue_tour_revision(job_id: str, shots: list[dict], settings: dict, note: str) -> dict:
    with _lock:
        job = _jobs.get(job_id)
        if not job or job["status"] in ("queued", "processing"):
            raise RuntimeError("This video is still being processed. Wait until it is finished.")
    payload = {"shots": shots, "settings": settings, "note": note[:300]}
    job = _update(job_id, status="queued", stage="Waiting in queue", progress=0, error=None, pending_render=payload)
    _queue.put(("render", job_id, payload))
    return job


def queue_revision(job_id: str, scenes: list[dict], template: str, captions: bool, note: str) -> dict:
    with _lock:
        job = _jobs.get(job_id)
        if not job or job["status"] in ("queued", "processing"):
            raise RuntimeError("This video is still being processed. Wait until it is finished.")
    payload = {"scenes": scenes, "template": template, "captions": captions, "note": note[:300]}
    job = _update(job_id, status="queued", stage="Waiting in queue", progress=0, error=None, pending_render=payload)
    _queue.put(("render", job_id, payload))
    return job


def restore_version(job_id: str, number: int) -> dict | None:
    job = get_job(job_id)
    if not job or job["status"] in ("queued", "processing"):
        return None
    v = next((v for v in job["versions"] if v["number"] == number), None)
    if not v:
        return None
    return _update(job_id, current_version=number, video_url=v["video_url"], thumbnail_url=v["thumbnail_url"],
                   template=v["template"], captions=v["captions"], scenes=v["scenes"], outputs=v.get("outputs"))


# ---------- styles ----------

def queue_style(style_id: str) -> None:
    _queue.put(("style", style_id, {}))


def _process_style(style_id: str) -> None:
    def progress(stage: str, fraction: float) -> None:
        s = styles.load(style_id)
        if s:
            s.update(status="processing", stage=stage, progress=round(fraction * 100))
            styles.save(s)
    progress("Starting", 0.01)
    styles.save(styles.analyze(style_id, progress))


# ---------- rendering ----------

def _render_version(job_id: str, scenes: list[dict], template: str, captions: bool, note: str,
                    progress=None) -> None:
    d = job_dir(job_id)
    job = get_job(job_id)
    plan = json.loads((d / "plan.json").read_text(encoding="utf-8"))
    words = json.loads((d / "transcript.json").read_text(encoding="utf-8"))
    number = max([v["number"] for v in job["versions"]], default=0) + 1
    style = _style_for(template)

    write_json({"scenes": scenes, "template": template, "captions": captions, "note": note}, d / f"scenes_v{number}.json")
    builder = build_th_props if job.get("mode") == "talking_head" else build_props
    props = builder(job_id, template, plan["beats"], scenes, words, job["duration_seconds"], job.get("language"),
                    captions, styles.render_style(style) if style else None, sfx=job.get("sfx", True))
    write_json(props, d / f"props_v{number}.json")
    out = d / f"video_v{number}.mp4"
    out.unlink(missing_ok=True)
    run_render(d / f"props_v{number}.json", out, progress or (lambda f: _update(job_id, stage="Rendering revision", progress=round(5 + 90 * f, 1))))

    thumb_url = None
    try:
        media.make_thumbnail(out, d / f"thumb_v{number}.jpg", min(1.5, job["duration_seconds"] / 2))
        thumb_url = f"/media/{job_id}/thumb_v{number}.jpg"
    except Exception:  # noqa: BLE001 - optional
        pass
    version = {"number": number, "created_at": time.time(), "note": note, "template": template, "captions": captions,
               "video_url": f"/media/{job_id}/video_v{number}.mp4", "thumbnail_url": thumb_url, "scenes": len(scenes)}
    _update(job_id, status="done", stage="Ready", progress=100, versions=job["versions"] + [version], current_version=number,
            video_url=version["video_url"], thumbnail_url=thumb_url, template=template, captions=captions,
            scenes=len(scenes), pending_render=None)


def _process_talking_head(job_id: str) -> None:
    d = job_dir(job_id)
    job = get_job(job_id)
    step = lambda name, f=0.0: _step(job_id, name, f, TH_STEPS)  # noqa: E731

    step("pdf")
    pdf_data = extract_data(d / "input.pdf", MAX_PAGES) if (d / "input.pdf").exists() else None

    step("audio")
    src = next(d.glob("input_video.*"))
    info = media.probe_video(src)
    if not info["has_audio"]:
        raise RuntimeError("The video has no sound. Talking-head mode needs the speaker's voice.")
    speech = d / "speech_16k.wav"
    media.speech_wav(src, speech)

    step("transcribe")
    words, language = transcribe(speech, info["duration"], lambda f: step("transcribe", f))
    speech.unlink(missing_ok=True)
    _update(job_id, language=language)

    step("video")
    keep = cuts.keep_intervals(words, info["duration"]) if job.get("cut_silences", True) else None
    media.make_proxy(src, d / "proxy.mp4", keep, lambda f: step("video", f))
    if keep:
        words = cuts.remap_words(words, keep)
    duration = media.audio_duration(d / "proxy.mp4")
    (d / "transcript.json").write_text(json.dumps(words, ensure_ascii=False), encoding="utf-8")
    _update(job_id, duration_seconds=round(duration, 2), seconds_removed=round(info["duration"] - duration, 1) if keep else 0)

    step("plan")
    style = _style_for(job["template"])
    target = min(style["beat_seconds"], 5.0) if style else TH_BEAT_SECONDS
    beats = make_beats(words, duration, target=target)
    scenes, planner = plan_talking_head(beats, pdf_data, language, style["hint"] if style else "")
    write_json({"planner": planner, "beats": beats, "scenes": scenes, "pdf_data": pdf_data, "cuts": keep}, d / "plan.json")
    _update(job_id, scenes=len(scenes), planner=planner)

    step("render")
    _render_version(job_id, scenes, job["template"], job.get("captions", True), "First version",
                    progress=lambda f: step("render", f))


def _render_tour_version(job_id: str, shots: list[dict], settings: dict, note: str, progress=None) -> None:
    """Renders every requested format (vertical / horizontal) as one numbered version."""
    d = job_dir(job_id)
    job = get_job(job_id)
    plan = json.loads((d / "tour.json").read_text(encoding="utf-8"))
    photos = plan["photos"]
    number = max([v["number"] for v in job["versions"]], default=0) + 1
    report = progress or (lambda f: _update(job_id, stage="Rendering revision", progress=round(5 + 90 * f, 1)))
    # "auto" moves are chosen per format; the editor also sees what the main format used.
    primary = tour.FORMATS[settings["formats"][0]]
    resolved = tour.resolve_moves(shots, photos, primary[0] / primary[1])
    settings = {**settings, "music_file": plan.get("music_file")}
    write_json({"shots": shots, "resolved": [s["move"] for s in resolved], "settings": settings, "note": note},
               d / f"scenes_v{number}.json")

    url = lambda name: internal_media_url(job_id, name)  # noqa: E731
    outputs, files = {}, {}
    formats = settings["formats"]
    duration = 0.0
    for i, fmt in enumerate(formats):
        props = tour.build_props(shots, photos, settings, fmt, url)
        duration = props["durationInFrames"] / props["fps"]
        write_json(props, d / f"props_v{number}_{fmt}.json")
        name = f"video_v{number}.mp4" if i == 0 else f"video_v{number}_{fmt}.mp4"
        out = d / name
        out.unlink(missing_ok=True)
        run_render(d / f"props_v{number}_{fmt}.json", out, lambda f, i=i: report((i + f) / len(formats)))
        outputs[fmt] = f"/media/{job_id}/{name}"
        files[fmt] = name

    thumb_url = None
    try:
        media.make_thumbnail(d / files[formats[0]], d / f"thumb_v{number}.jpg", min(1.5, duration / 2))
        thumb_url = f"/media/{job_id}/thumb_v{number}.jpg"
    except Exception:  # noqa: BLE001 - optional
        pass
    version = {"number": number, "created_at": time.time(), "note": note, "template": job["template"], "captions": False,
               "video_url": outputs[formats[0]], "thumbnail_url": thumb_url, "scenes": len(shots),
               "outputs": outputs, "files": files}
    _update(job_id, status="done", stage="Ready", progress=100, versions=job["versions"] + [version], current_version=number,
            video_url=version["video_url"], thumbnail_url=thumb_url, scenes=len(shots), outputs=outputs,
            duration_seconds=round(duration, 2), pending_render=None)


def _process_tour(job_id: str) -> None:
    d = job_dir(job_id)
    job = get_job(job_id)
    data = job["tour_input"]
    step = lambda name, f=0.0: _step(job_id, name, f, TOUR_STEPS)  # noqa: E731

    step("photos")
    photos = []
    for i, name in enumerate(data["photos"]):
        width, height = tour.prepare_photo(d / name, d / f"photo_{i}.jpg")
        photos.append({"file": f"photo_{i}.jpg", "depth": None, "width": width, "height": height, "name": name})
        step("photos", (i + 1) / len(data["photos"]))

    step("depth")
    for i, p in enumerate(photos):
        if depth.estimate(d / p["file"], d / f"depth_{i}.png"):
            p["depth"] = f"depth_{i}.png"
        step("depth", (i + 1) / len(photos))

    step("plan")
    write_json({"photos": photos, "music_file": data.get("music_file"),
                "depth_model": "midas-v2.1-small" if any(p["depth"] for p in photos) else None}, d / "tour.json")
    _update(job_id, scenes=len(data["shots"]), planner="depth" if any(p["depth"] for p in photos) else "flat")

    step("render")
    _render_tour_version(job_id, data["shots"], data["settings"], "First version", progress=lambda f: step("render", f))


def _process(job_id: str) -> None:
    d = job_dir(job_id)
    job = get_job(job_id)
    _update(job_id, status="processing", error=None)
    if job.get("mode") == "talking_head":
        _process_talking_head(job_id)
        return
    if job.get("mode") == "property_tour":
        _process_tour(job_id)
        return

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
    style = _style_for(job["template"])
    beats = make_beats(words, duration, target=style["beat_seconds"] if style else 6.5)
    scenes, planner = plan_scenes(beats, pdf_data, language, style["hint"] if style else "")
    write_json({"planner": planner, "beats": beats, "scenes": scenes, "pdf_data": pdf_data}, d / "plan.json")
    _update(job_id, scenes=len(scenes), planner=planner)

    _step(job_id, "render")
    _render_version(job_id, scenes, job["template"], job.get("captions", True), "First version",
                    progress=lambda f: _step(job_id, "render", f))


def _worker() -> None:
    while True:
        kind, item_id, payload = _queue.get()
        try:
            if kind == "style":
                _process_style(item_id)
            elif get_job(item_id):
                if kind == "job":
                    _process(item_id)
                else:
                    _update(item_id, status="processing", stage="Rendering revision", progress=2)
                    if get_job(item_id).get("mode") == "property_tour":
                        _render_tour_version(item_id, payload["shots"], payload["settings"], payload["note"])
                    else:
                        _render_version(item_id, payload["scenes"], payload["template"], payload["captions"], payload["note"])
        except Exception as exc:  # noqa: BLE001
            log.error("%s %s failed:\n%s", kind, item_id, traceback.format_exc())
            if kind == "style":
                s = styles.load(item_id)
                if s:
                    s.update(status="failed", stage="Failed", error=str(exc)[:800])
                    styles.save(s)
            elif get_job(item_id):
                _update(item_id, status="failed", stage="Failed", error=str(exc)[:1500])
        finally:
            _queue.task_done()


def cleanup_old_jobs(max_age_days: float = JOB_RETENTION_DAYS) -> list[str]:
    """Deletes finished/failed videos not updated for max_age_days (0 = keep forever). Returns their ids."""
    if max_age_days <= 0:
        return []
    cutoff = time.time() - max_age_days * 86400
    with _lock:
        old = [j["id"] for j in _jobs.values()
               if j["status"] in ("done", "failed") and j.get("updated_at", j["created_at"]) < cutoff]
    removed = [job_id for job_id in old if delete_job(job_id)]
    if removed:
        log.info("Deleted %d video(s) older than %g days", len(removed), max_age_days)
    return removed


def _janitor() -> None:
    while True:
        try:
            cleanup_old_jobs()
        except Exception:  # noqa: BLE001
            log.error("Cleanup failed:\n%s", traceback.format_exc())
        time.sleep(3600)


def start() -> None:
    """Loads saved jobs/styles and starts the worker. Work interrupted by a restart is re-queued."""
    for path in sorted(JOBS_DIR.glob("*/job.json")):
        try:
            job = json.loads(path.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            continue
        job.setdefault("versions", [])
        job.setdefault("current_version", None)
        job.setdefault("pending_render", None)
        _jobs[job["id"]] = job
        if job["status"] in ("queued", "processing"):
            job.update(status="queued", stage="Waiting in queue", progress=0)
            _save(job)
            if job.get("pending_render"):
                _queue.put(("render", job["id"], job["pending_render"]))
            else:
                _queue.put(("job", job["id"], {}))
    for s in styles.list_styles():
        if s.get("status") in ("queued", "processing"):
            s.update(status="queued", stage="Waiting in queue", progress=0)
            styles.save(s)
            _queue.put(("style", s["id"], {}))
    threading.Thread(target=_worker, name="render-worker", daemon=True).start()
    if JOB_RETENTION_DAYS > 0:
        threading.Thread(target=_janitor, name="cleanup", daemon=True).start()
