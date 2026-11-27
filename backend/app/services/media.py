"""FFmpeg helpers: normalize audio, read duration, grab a thumbnail."""
import json
import shutil
import subprocess
from pathlib import Path


def _bin(name: str) -> str:
    path = shutil.which(name)
    if not path:
        raise RuntimeError(f"{name} tidak ditemukan. Pastikan FFmpeg terpasang dan ada di PATH.")
    return path


def _run(args: list[str]) -> subprocess.CompletedProcess:
    result = subprocess.run(args, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"{Path(args[0]).name} gagal: {result.stderr.strip()[-600:]}")
    return result


def normalize_audio(src: Path, dst: Path) -> None:
    """Converts any input audio to 44.1 kHz stereo WAV, used by both Whisper and the renderer."""
    _run([_bin("ffmpeg"), "-y", "-hide_banner", "-loglevel", "error", "-i", str(src),
          "-vn", "-ac", "2", "-ar", "44100", "-c:a", "pcm_s16le", str(dst)])


def speech_wav(src: Path, dst: Path) -> None:
    """16 kHz mono WAV, the format Whisper expects."""
    _run([_bin("ffmpeg"), "-y", "-hide_banner", "-loglevel", "error", "-i", str(src),
          "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(dst)])


def audio_duration(path: Path) -> float:
    out = _run([_bin("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)])
    duration = float(json.loads(out.stdout)["format"]["duration"])
    if duration <= 0:
        raise RuntimeError("Durasi audio tidak valid.")
    return duration


def make_thumbnail(video: Path, dst: Path, at_seconds: float = 1.5) -> None:
    _run([_bin("ffmpeg"), "-y", "-hide_banner", "-loglevel", "error", "-ss", f"{at_seconds:.2f}",
          "-i", str(video), "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", str(dst)])
