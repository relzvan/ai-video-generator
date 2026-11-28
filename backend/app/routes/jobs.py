"""HTTP API for video jobs, revisions and versions."""
from __future__ import annotations

import json
import shutil
import threading
import time
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app import auth
from app.auth import require_password
from app.config import APP_PASSWORD, MAX_UPLOAD_MB, MAX_VIDEO_MB, MIN_FREE_DISK_MB
from app.services import jobs, revise

AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"}
VIDEO_EXTS = {".mp4", ".mov", ".m4v", ".webm", ".mkv"}
CHUNK = 1024 * 1024


router = APIRouter(prefix="/api", dependencies=[Depends(require_password)])
# Routes that must work without being signed in.
public = APIRouter(prefix="/api")


def _disk_full(path: Path) -> bool:
    return MIN_FREE_DISK_MB > 0 and shutil.disk_usage(path).free < MIN_FREE_DISK_MB * CHUNK


async def save_upload(upload: UploadFile, dst: Path, max_mb: int = MAX_UPLOAD_MB) -> None:
    limit = max_mb * CHUNK
    size = 0
    chunks = 0
    with dst.open("wb") as f:
        while chunk := await upload.read(CHUNK):
            size += len(chunk)
            chunks += 1
            if size > limit:
                raise HTTPException(status_code=413, detail=f"{upload.filename} is larger than {max_mb} MB.")
            if chunks % 64 == 0 and _disk_full(dst.parent):  # check about every 64 MB
                raise HTTPException(status_code=507, detail="The server's disk is almost full. Delete old videos and try again.")
            f.write(chunk)
    if size == 0:
        raise HTTPException(status_code=400, detail=f"{upload.filename} is empty.")


def _job_or_404(job_id: str) -> dict:
    job = jobs.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Video not found.")
    return job


@router.get("/auth/check")
def auth_check(request: Request, response: Response):
    """Confirms the password and gives the browser a session cookie, so video players, thumbnails
    and download links (which cannot send headers) work too."""
    if APP_PASSWORD:
        value, max_age = auth.make_session()
        response.set_cookie(auth.COOKIE_NAME, value, max_age=max_age, httponly=True, samesite="lax",
                            secure=request.url.scheme == "https", path="/")
        auth.clear_failures(auth.client_ip(request))
    return {"ok": True}


@public.post("/auth/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(auth.COOKIE_NAME, path="/")


@router.get("/jobs")
def list_jobs():
    return jobs.list_jobs()


@router.post("/jobs", status_code=201)
async def create_job(
    mode: str = Form("voiceover"),
    audio: UploadFile | None = File(None),
    video: UploadFile | None = File(None),
    pdf: UploadFile | None = File(None),
    title: str = Form(""),
    template: str = Form("modern"),
    captions: bool = Form(True),
    cut_silences: bool = Form(True),
    sfx: bool = Form(True),
):
    """mode=voiceover needs `audio`; mode=talking_head needs `video` (the raw footage)."""
    if mode not in ("voiceover", "talking_head"):
        raise HTTPException(status_code=400, detail="Unknown mode.")
    if not jobs.valid_template(template):
        raise HTTPException(status_code=400, detail="Unknown style.")
    if pdf is not None and not pdf.filename:
        pdf = None
    if pdf is not None and Path(pdf.filename or "").suffix.lower() != ".pdf":
        raise HTTPException(status_code=400, detail="The data file must be a PDF.")
    main = video if mode == "talking_head" else audio
    if main is None or not main.filename:
        raise HTTPException(status_code=400, detail="Upload the talking-head video." if mode == "talking_head" else "Upload the voice-over.")
    ext = Path(main.filename).suffix.lower()
    if mode == "talking_head" and ext not in VIDEO_EXTS:
        raise HTTPException(status_code=400, detail="The video must be MP4, MOV, M4V, WEBM or MKV.")
    if mode == "voiceover" and ext not in AUDIO_EXTS:
        raise HTTPException(status_code=400, detail="Audio must be MP3, WAV, M4A, AAC, OGG or FLAC.")

    if _disk_full(jobs.JOBS_DIR):
        raise HTTPException(status_code=507, detail="The server's disk is almost full. Delete old videos and try again.")
    job_id = jobs.new_job_id()
    d = jobs.job_dir(job_id)
    d.mkdir(parents=True)
    try:
        if pdf is not None:
            await save_upload(pdf, d / "input.pdf")
        if mode == "talking_head":
            await save_upload(main, d / f"input_video{ext}", MAX_VIDEO_MB)
        else:
            await save_upload(main, d / f"input_audio{ext}")
    except HTTPException:
        shutil.rmtree(d, ignore_errors=True)
        raise
    name = title.strip()[:120] or Path(main.filename).stem
    return jobs.create_job(job_id, name, template, pdf.filename if pdf else "", main.filename, captions, mode, cut_silences, sfx)


@router.get("/jobs/{job_id}")
def get_job(job_id: str):
    return _job_or_404(job_id)


@router.post("/jobs/{job_id}/retry")
def retry_job(job_id: str):
    job = jobs.retry_job(job_id)
    if not job:
        raise HTTPException(status_code=409, detail="Only failed videos can be retried.")
    return job


@router.delete("/jobs/{job_id}", status_code=204)
def delete_job(job_id: str):
    if not jobs.delete_job(job_id):
        raise HTTPException(status_code=409, detail="Video not found or still processing.")


@router.get("/jobs/{job_id}/download")
def download(job_id: str):
    job = _job_or_404(job_id)
    path = jobs.job_dir(job_id) / f"video_v{job.get('current_version')}.mp4"
    if job["status"] != "done" or not path.exists():
        raise HTTPException(status_code=404, detail="The video is not ready yet.")
    safe = "".join(c for c in job["title"] if c.isalnum() or c in " -_").strip() or "video"
    return FileResponse(path, media_type="video/mp4", filename=f"{safe} v{job['current_version']}.mp4")


# ---------- scenes & revisions ----------

@router.get("/jobs/{job_id}/plan")
def get_plan(job_id: str):
    job = _job_or_404(job_id)
    if not job.get("current_version"):
        raise HTTPException(status_code=409, detail="The first version is not finished yet.")
    data = jobs.plan_data(job_id)
    return {
        "beats": [{"start": round(b["start"], 2), "end": round(b["end"], 2), "text": b["text"]} for b in data["beats"]],
        "scenes": data["scenes"],
        "look": data["look"],
        "templates": jobs.template_names(),
        "mode": data["mode"],
    }


# Prepared "Ask AI" revisions, one per job. Kept in memory and in proposal.json so a restart
# does not lose a revision that is ready to apply.
_proposals: dict[str, dict] = {}
_proposal_lock = threading.Lock()


def _proposal_file(job_id: str) -> Path:
    return jobs.job_dir(job_id) / "proposal.json"


def _get_proposal(job_id: str) -> dict | None:
    """Call with _proposal_lock held."""
    if job_id in _proposals:
        return _proposals[job_id]
    path = _proposal_file(job_id)
    if not path.exists():
        return None
    try:
        state = json.loads(path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return None
    if state.get("status") == "thinking":  # the server restarted while the AI was working
        state = {"status": "failed", "error": "The server restarted. Send the request again.",
                 "instruction": state.get("instruction", "")}
    _proposals[job_id] = state
    return state


def _set_proposal(job_id: str, state: dict | None) -> None:
    """Call with _proposal_lock held. None removes it."""
    path = _proposal_file(job_id)
    if state is None:
        _proposals.pop(job_id, None)
        path.unlink(missing_ok=True)
        return
    _proposals[job_id] = state
    if path.parent.exists():
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
        tmp.replace(path)


class ReviseRequest(BaseModel):
    instruction: str


def _run_proposal(job_id: str, instruction: str) -> None:
    try:
        data = jobs.plan_data(job_id)
        result = revise.propose(instruction, data["beats"], data["scenes"], data["look"], data["pdf_data"],
                                data["language"], jobs.template_names(), data["mode"])
        state = {"status": "ready", **result}
    except Exception as exc:  # noqa: BLE001
        state = {"status": "failed", "error": str(exc)[:500], "instruction": instruction}
    state["finished_at"] = time.time()
    with _proposal_lock:
        _set_proposal(job_id, state)


@router.post("/jobs/{job_id}/revise", status_code=202)
def start_revision(job_id: str, body: ReviseRequest):
    job = _job_or_404(job_id)
    if job["status"] != "done":
        raise HTTPException(status_code=409, detail="Wait until the video is finished before revising it.")
    instruction = body.instruction.strip()
    if len(instruction) < 3:
        raise HTTPException(status_code=400, detail="Describe what should change.")
    with _proposal_lock:
        if (_get_proposal(job_id) or {}).get("status") == "thinking":
            raise HTTPException(status_code=409, detail="A revision is already being prepared.")
        state = {"status": "thinking", "instruction": instruction[:1000], "started_at": time.time()}
        _set_proposal(job_id, state)
    threading.Thread(target=_run_proposal, args=(job_id, instruction[:1000]), daemon=True).start()
    return state


@router.get("/jobs/{job_id}/revise")
def get_revision(job_id: str):
    _job_or_404(job_id)
    with _proposal_lock:
        return _get_proposal(job_id) or {"status": "none"}


@router.delete("/jobs/{job_id}/revise", status_code=204)
def discard_revision(job_id: str):
    _job_or_404(job_id)
    with _proposal_lock:
        _set_proposal(job_id, None)


class VersionRequest(BaseModel):
    from_proposal: bool = False
    scenes: list[dict] | None = None
    template: str | None = None
    captions: bool | None = None
    note: str = ""


@router.post("/jobs/{job_id}/versions", status_code=202)
def create_version(job_id: str, body: VersionRequest):
    _job_or_404(job_id)
    data = jobs.plan_data(job_id)
    if body.from_proposal:
        with _proposal_lock:
            prop = _get_proposal(job_id)
        if not prop or prop.get("status") != "ready":
            raise HTTPException(status_code=409, detail="There is no prepared revision to apply.")
        scenes, template, captions, note = prop["scenes"], prop["template"], prop["captions"], prop["instruction"]
    else:
        if body.scenes is None or len(body.scenes) != len(data["beats"]):
            raise HTTPException(status_code=400, detail="The scene list does not match this video.")
        scenes = revise.clean_scenes(body.scenes, data["beats"], [], data["mode"], original=data["scenes"])
        template = body.template or data["look"]["template"]
        captions = data["look"]["captions"] if body.captions is None else body.captions
        note = body.note or "Manual edit"
    if not jobs.valid_template(template):
        raise HTTPException(status_code=400, detail="Unknown style.")
    try:
        job = jobs.queue_revision(job_id, scenes, template, captions, note)
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    with _proposal_lock:
        _set_proposal(job_id, None)
    return job


@router.post("/jobs/{job_id}/versions/{number}/restore")
def restore(job_id: str, number: int):
    job = jobs.restore_version(job_id, number)
    if not job:
        raise HTTPException(status_code=409, detail="That version cannot be restored right now.")
    return job
