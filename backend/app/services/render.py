"""Builds Remotion props and runs the Node renderer."""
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
from app.services.pdf import PageData


def build_props(job_id: str, template: str, doc_title: str, pages: list[PageData],
                starts: list[float], words: list[dict], duration: float) -> dict:
    fps = VIDEO_FPS
    total = max(1, math.ceil(duration * fps))
    media = f"{INTERNAL_BASE_URL}/media/{job_id}"
    scenes = []
    for i, page in enumerate(pages):
        start = round(starts[i] * fps)
        end = round(starts[i + 1] * fps) if i + 1 < len(pages) else total
        scenes.append({
            "startFrame": start,
            "durationInFrames": max(1, end - start),
            "title": page.title,
            "bullets": page.bullets,
            "image": f"{media}/pages/{page.image_file}" if page.image_file else None,
            "imageAspect": page.image_aspect,
            "pageNumber": page.page_number,
        })
    return {
        "fps": fps,
        "durationInFrames": total,
        "template": template,
        "audioSrc": f"{media}/audio.wav",
        "docTitle": doc_title,
        "scenes": scenes,
        "words": [
            {"text": w["text"], "startFrame": round(w["start"] * fps), "endFrame": max(round(w["end"] * fps), round(w["start"] * fps) + 1)}
            for w in words
        ],
    }


def run_render(props_path: Path, out_path: Path, on_progress: Callable[[float], None],
               on_stage: Callable[[str], None] | None = None) -> None:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node.js tidak ditemukan.")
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
        elif line.startswith("STAGE ") and on_stage:
            on_stage(line.split(maxsplit=1)[1])
    code = proc.wait()
    reader.join(timeout=5)
    if code != 0 or not out_path.exists():
        tail = "".join(err_lines)[-1500:].strip()
        raise RuntimeError(f"Render gagal (kode {code}). {tail}")


def write_props(props: dict, path: Path) -> None:
    path.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")
