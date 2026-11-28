import json
import time

from app.routes import jobs as routes
from app.services import jobs
from app.services.render import build_props


def test_create_job_validates_input(signed_in):
    r = signed_in.post("/api/jobs", data={"mode": "voiceover"})
    assert r.status_code == 400
    r = signed_in.post("/api/jobs", data={"mode": "voiceover"}, files={"audio": ("a.txt", b"x")})
    assert r.status_code == 400
    r = signed_in.post("/api/jobs", data={"mode": "nope"}, files={"audio": ("a.mp3", b"x")})
    assert r.status_code == 400


def test_create_voiceover_job_is_queued(signed_in):
    r = signed_in.post("/api/jobs", data={"mode": "voiceover", "title": "Test"}, files={"audio": ("voice.mp3", b"ID3fake")})
    assert r.status_code == 201
    job = r.json()
    assert job["status"] == "queued" and job["title"] == "Test"
    assert (jobs.job_dir(job["id"]) / "input_audio.mp3").exists()
    assert signed_in.get(f"/api/jobs/{job['id']}").json()["id"] == job["id"]


def test_empty_upload_is_refused(signed_in):
    r = signed_in.post("/api/jobs", data={"mode": "voiceover"}, files={"audio": ("voice.mp3", b"")})
    assert r.status_code == 400


def test_download_works_with_cookie(signed_in):
    job_id = jobs.new_job_id()
    d = jobs.job_dir(job_id)
    d.mkdir(parents=True)
    jobs.create_job(job_id, "Clip", "modern", "", "a.mp3")
    (d / "video_v1.mp4").write_bytes(b"mp4")
    jobs._update(job_id, status="done", current_version=1)
    r = signed_in.get(f"/api/jobs/{job_id}/download")
    assert r.status_code == 200 and r.content == b"mp4"


def test_renderer_urls_carry_internal_token():
    beats = [{"start": 0.0, "end": 2.0, "text": "hello"}]
    scenes = [{"type": "kinetic", "headline": "hello"}]
    props = build_props("abc", "modern", beats, scenes, [], 2.0, "en", True)
    assert "internal=" in props["audioSrc"]


def test_proposal_survives_restart():
    job_id = jobs.new_job_id()
    jobs.job_dir(job_id).mkdir(parents=True)
    with routes._proposal_lock:
        routes._set_proposal(job_id, {"status": "ready", "instruction": "x", "scenes": []})
        routes._proposals.clear()  # simulate a restart
        assert routes._get_proposal(job_id)["status"] == "ready"
        routes._set_proposal(job_id, {"status": "thinking", "instruction": "y"})
        routes._proposals.clear()
        assert routes._get_proposal(job_id)["status"] == "failed"
        routes._set_proposal(job_id, None)
        assert routes._get_proposal(job_id) is None


def test_cleanup_deletes_only_old_finished_jobs():
    old_id, new_id, busy_id = jobs.new_job_id(), jobs.new_job_id(), jobs.new_job_id()
    for job_id in (old_id, new_id, busy_id):
        jobs.job_dir(job_id).mkdir(parents=True)
        jobs.create_job(job_id, "x", "modern", "", "a.mp3")
    jobs._update(old_id, status="done")
    jobs._update(new_id, status="done")
    jobs._update(busy_id, status="processing")
    week_ago = time.time() - 8 * 86400
    for job_id in (old_id, busy_id):
        jobs._jobs[job_id]["updated_at"] = week_ago
    assert jobs.cleanup_old_jobs(7) == [old_id]
    assert not jobs.job_dir(old_id).exists()
    assert jobs.get_job(new_id) and jobs.get_job(busy_id)
    assert jobs.cleanup_old_jobs(0) == []
    json.dumps(jobs.list_jobs())
