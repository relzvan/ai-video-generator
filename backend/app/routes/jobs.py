"""HTTP API for video jobs."""
from __future__ import annotations

import hmac
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse

from app.config import APP_PASSWORD, MAX_UPLOAD_MB, TEMPLATES
from app.services import jobs

AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"}
CHUNK = 1024 * 1024


def require_password(x_app_password: str = Header(default="")) -> None:
    if APP_PASSWORD and not hmac.compare_digest(x_app_password.encode(), APP_PASSWORD.encode()):
        raise HTTPException(status_code=401, detail="Password salah.")


router = APIRouter(prefix="/api", dependencies=[Depends(require_password)])


async def _save_upload(upload: UploadFile, dst: Path) -> None:
    limit = MAX_UPLOAD_MB * CHUNK
    size = 0
    with dst.open("wb") as f:
        while chunk := await upload.read(CHUNK):
            size += len(chunk)
            if size > limit:
                raise HTTPException(status_code=413, detail=f"File {upload.filename} lebih dari {MAX_UPLOAD_MB} MB.")
            f.write(chunk)
    if size == 0:
        raise HTTPException(status_code=400, detail=f"File {upload.filename} kosong.")


@router.get("/auth/check")
def auth_check():
    return {"ok": True}


@router.get("/jobs")
def list_jobs():
    return jobs.list_jobs()


@router.post("/jobs", status_code=201)
async def create_job(
    audio: UploadFile = File(...),
    pdf: UploadFile | None = File(None),
    title: str = Form(""),
    template: str = Form("modern"),
    captions: bool = Form(True),
):
    if template not in TEMPLATES:
        raise HTTPException(status_code=400, detail="Template tidak dikenal.")
    if pdf is not None and not pdf.filename:
        pdf = None
    if pdf is not None and Path(pdf.filename or "").suffix.lower() != ".pdf":
        raise HTTPException(status_code=400, detail="File data harus PDF.")
    audio_ext = Path(audio.filename or "").suffix.lower()
    if audio_ext not in AUDIO_EXTS:
        raise HTTPException(status_code=400, detail="Format audio harus MP3, WAV, M4A, AAC, OGG atau FLAC.")

    job_id = jobs.new_job_id()
    d = jobs.job_dir(job_id)
    d.mkdir(parents=True)
    try:
        if pdf is not None:
            await _save_upload(pdf, d / "input.pdf")
        await _save_upload(audio, d / f"input_audio{audio_ext}")
    except HTTPException:
        import shutil

        shutil.rmtree(d, ignore_errors=True)
        raise
    name = title.strip()[:120] or Path(audio.filename or "Video").stem
    return jobs.create_job(job_id, name, template, pdf.filename if pdf else "", audio.filename or "", captions)


@router.get("/jobs/{job_id}")
def get_job(job_id: str):
    job = jobs.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Video tidak ditemukan.")
    return job


@router.post("/jobs/{job_id}/retry")
def retry_job(job_id: str):
    job = jobs.retry_job(job_id)
    if not job:
        raise HTTPException(status_code=409, detail="Hanya video yang gagal yang bisa dicoba lagi.")
    return job


@router.delete("/jobs/{job_id}", status_code=204)
def delete_job(job_id: str):
    if not jobs.delete_job(job_id):
        raise HTTPException(status_code=409, detail="Video tidak ditemukan atau sedang diproses.")


@router.get("/jobs/{job_id}/download")
def download(job_id: str):
    job = jobs.get_job(job_id)
    path = jobs.job_dir(job_id) / "video.mp4"
    if not job or job["status"] != "done" or not path.exists():
        raise HTTPException(status_code=404, detail="Video belum siap.")
    safe = "".join(c for c in job["title"] if c.isalnum() or c in " -_").strip() or "video"
    return FileResponse(path, media_type="video/mp4", filename=f"{safe}.mp4")
