---
title: AI Video Generator
emoji: 🎬
colorFrom: purple
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

# AI Video Generator

Upload an ElevenLabs voice-over (plus, optionally, a PDF with supporting numbers) and get back a
full motion-graphics vertical video (1080×1920 MP4): animated charts, counters and kinetic type
driven by what the narration says.

## How it works
1. **Audio** (FFmpeg + faster-whisper): transcribed with per-word timestamps, then cut into 3–9 s beats.
2. **PDF data** (PyMuPDF, optional): number facts and tables only; the PDF itself is never shown.
3. **Scene planner** (local LLM via Ollama, `qwen3:4b`): picks one scene per beat: hook, kinetic,
   stat, bar/line chart, donut, comparison, list, icon, quote, outro. Every number shown must be
   spoken in that beat or come from the PDF; otherwise the scene is downgraded. Without Ollama a
   rule-based planner is used.
4. **Animation** (Remotion): scene library in `renderer/src/motion/`, shape transitions between
   scenes, animated backdrop, audio-reactive glow and equalizer, optional word-highlighted captions.
   Templates: `modern`, `bold`, `minimal`. Preview every scene type with `npx remotion studio src/index.ts`.
5. **Output**: H.264/AAC MP4, BT.709, 30 fps. `storage/jobs/<id>/plan.json` shows the plan for each video.

## Structure
```
ai-video-generator/
├── frontend/        Next.js website (static export → frontend/out), Indonesian UI
├── backend/         FastAPI: /api (jobs), /media (job files), serves the website
│   └── app/services/  pdf.py, media.py, transcribe.py, align.py, render.py, jobs.py
├── renderer/        Remotion project (src/) + render.mjs called by the backend
├── storage/         jobs and models at runtime (not in Git)
├── Dockerfile       single container for Hugging Face Spaces
└── docs/            deploy guide (Indonesian), Base44 prompt
```

## Run locally (Windows)
> Smart App Control blocks launchers like `pip.exe` and `uvicorn.exe`; always use `python -m ...`.

First time:
```powershell
cd backend;  python -m venv .venv;  .\.venv\Scripts\python.exe -m pip install -r requirements.txt
cd ..\renderer;  npm install
cd ..\frontend;  npm install;  npm run build
```
Start (website + API on one port):
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
```
Open http://localhost:8000. For frontend development with hot reload, also run `npm run dev` in `frontend/`
(it talks to the API on port 8000) and open http://localhost:3000.

## Settings (environment variables)
| Variable | Default | Meaning |
|---|---|---|
| `APP_PASSWORD` | empty | When set, the website asks for this password |
| `WHISPER_MODEL` | `small` | `base` is faster, `medium` is more accurate |
| `WHISPER_LANGUAGE` | auto | e.g. `id` to force Indonesian |
| `MAX_UPLOAD_MB` | `50` | Per-file upload limit |
| `MAX_PAGES` | `30` | PDF pages used |
| `REMOTION_CONCURRENCY` | auto | Parallel frames while rendering |

## Online for free (from this computer)
Double-click **`Jalankan Website.bat`**. It starts the server and a free Cloudflare quick tunnel,
then shows the public `https://….trycloudflare.com` link and the password (from `backend/.env`).
The site is online while that window stays open; the link changes on every start.

## Deploy to a server
The `Dockerfile` targets Hugging Face Spaces, but Docker Spaces now need a paid HF plan
(see [docs/deploy-huggingface.md](docs/deploy-huggingface.md)). It also works on any Docker host.

Remotion is free for individuals and companies of up to 3 people; larger companies need a Remotion company license.
