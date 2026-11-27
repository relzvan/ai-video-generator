"""Builds Remotion props for the motion-graphics composition and runs the Node renderer."""
from __future__ import annotations

import json
import math
import os
import shutil
import subprocess
import threading
from pathlib import Path
from typing import Callable

from app.config import INTERNAL_BASE_URL, RENDERER_DIR, VIDEO_FPS

LOCALES = {"id": "id-ID", "en": "en-US", "ms": "ms-MY"}


def build_props(job_id: str, template: str, beats: list[dict], scenes: list[dict], words: list[dict],
                duration: float, language: str | None, show_captions: bool, style: dict | None = None) -> dict:
    fps = VIDEO_FPS
    total = max(1, math.ceil(duration * fps))
    out_scenes = []
    for beat, scene in zip(beats, scenes):
        start = round(beat["start"] * fps)
        end = min(total, round(beat["end"] * fps))
        out_scenes.append({**scene, "startFrame": start, "durationInFrames": max(1, end - start)})
    return {
        "fps": fps,
        "durationInFrames": total,
        "template": template if not template.startswith("style:") else "modern",
        "style": style,
        "locale": LOCALES.get(language or "", "en-US"),
        "audioSrc": f"{INTERNAL_BASE_URL}/media/{job_id}/audio.wav",
        "showCaptions": show_captions,
        "scenes": out_scenes,
        "words": [
            {"text": w["text"], "startFrame": round(w["start"] * fps), "endFrame": max(round(w["end"] * fps), round(w["start"] * fps) + 1)}
            for w in words
        ],
    }


def build_th_props(job_id: str, template: str, beats: list[dict], scenes: list[dict], words: list[dict],
                   duration: float, language: str | None, show_captions: bool, style: dict | None = None,
                   face_y: float = 0.36) -> dict:
    """Props for the TalkingHead composition: same scenes/words as the voice-over mode plus the
    speaker footage (the prepared working copy) and a layout per scene."""
    props = build_props(job_id, template, beats, scenes, words, duration, language, show_captions, style)
    props.pop("audioSrc", None)
    props.update({
        "composition": "TalkingHead",
        "videoSrc": f"{INTERNAL_BASE_URL}/media/{job_id}/proxy.mp4",
        "faceY": face_y,
    })
    return props


def run_render(props_path: Path, out_path: Path, on_progress: Callable[[float], None]) -> None:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node.js was not found.")
    proc = subprocess.Popen(
        [node, str(RENDERER_DIR / "render.mjs"), str(props_path), str(out_path)],
        cwd=str(RENDERER_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        env={**os.environ},
    )
    err_lines: list[str] = []
    reader = threading.Thread(target=lambda: err_lines.extend(proc.stderr), daemon=True)
    reader.start()
    for line in proc.stdout:
        line = line.strip()
        if line.startswith("PROGRESS "):
            try:
                on_progress(float(line.split()[1]))
            except ValueError:
                pass
    code = proc.wait()
    reader.join(timeout=5)
    if code != 0 or not out_path.exists():
        tail = "".join(err_lines)[-1500:].strip()
        raise RuntimeError(f"Rendering failed (code {code}). {tail}")


def write_json(data, path: Path) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
