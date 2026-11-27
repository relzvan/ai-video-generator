"""Scene planner: a local LLM (Ollama) picks a motion-graphics scene for every narration beat.

Every scene is validated; numbers must come from the narration or the PDF, otherwise the scene is
downgraded. If Ollama is unavailable, a rule-based planner is used instead.
"""
from __future__ import annotations

import json
import logging
import re
import urllib.request

from app.config import OLLAMA_MODEL, OLLAMA_URL
from app.services.numbers import find_numbers, is_supported
from app.services.pdf_data import data_as_prompt, data_numbers_text

log = logging.getLogger("planner")

SCENE_TYPES = ["hook", "kinetic", "stat", "bar_chart", "line_chart", "donut", "comparison", "list", "icon", "quote", "outro"]
ICONS = ["trending_up", "trending_down", "money", "users", "globe", "clock", "target", "rocket", "lightbulb", "shield",
         "heart", "star", "check", "warning", "calendar", "building", "phone", "leaf", "cart", "gear", "chart", "bolt"]

SCHEMA = {
    "type": "object",
    "properties": {
        "scenes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "beat": {"type": "integer"},
                    "type": {"type": "string", "enum": SCENE_TYPES},
                    "headline": {"type": "string"},
                    "sub": {"type": "string"},
                    "emphasis": {"type": "string"},
                    "value": {"type": "number"},
                    "prefix": {"type": "string"},
                    "suffix": {"type": "string"},
                    "items": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {"label": {"type": "string"}, "value": {"type": "number"}},
                            "required": ["label"],
                        },
                    },
                    "icon": {"type": "string", "enum": ICONS},
                },
                "required": ["beat", "type", "headline"],
            },
        }
    },
    "required": ["scenes"],
}

PROMPT = """You are the creative director of an animated motion-graphics video (vertical 9:16, like After Effects explainer videos).
The NARRATION is the voice-over. It drives the video. Each numbered BEAT is a few seconds of narration and needs exactly one scene.
The PDF DATA is background material only: use it to find exact numbers and data series for charts. Never show PDF pages.

Scene types:
- hook: opening title. headline (max 6 words), sub (max 8 words).
- kinetic: animated key phrase. headline (max 6 words), emphasis (one word from headline to highlight).
- stat: one big animated number. value (number), prefix (e.g. "Rp", "$"), suffix (e.g. "%", " juta", "x"), headline = what it means (max 6 words).
- bar_chart: compare 2-6 categories. items [{{label, value}}], headline = chart title, suffix = unit.
- line_chart: trend over time, 3-8 points in time order. items [{{label (e.g. year), value}}], headline, suffix.
- donut: a share/percentage 0-100. value, headline.
- comparison: two values side by side (before/after, A vs B). items = exactly 2 [{{label, value}}], headline, suffix.
- list: 2-4 short points. items [{{label}}] (max 5 words each), headline.
- icon: a concept with a pictogram. icon (from the list), headline (max 6 words).
- quote: a striking sentence. headline = the sentence (max 14 words).
- outro: closing message. headline (max 6 words), sub.

Rules:
- Return one scene per beat, in order, with "beat" = the beat number.
- Each scene must visualize what is said in THAT beat. Put a number only in the scene of the beat where it is spoken (or a chart of PDF data that this beat talks about).
- Beat 1 must be "hook". The last beat must be "outro".
- Prefer data scenes (stat, bar_chart, line_chart, donut, comparison) whenever the beat mentions numbers or the PDF has matching data for what is being said. Use real numbers only; never invent numbers.
- Vary the scene types; do not use the same type more than twice in a row.
- Write all text in {language}. Keep text short and punchy, no full sentences except quote.
- Icons available: {icons}

PDF DATA:
{data}

NARRATION BEATS:
{beats}
"""

STOPWORDS = set("""yang dan di ke dari untuk dengan ini itu adalah pada juga dalam tidak akan bisa kita kami
kamu anda mereka ada atau karena jadi sudah lebih para saat agar oleh sebagai the and of to in a is for that
it on with as are this be was by from at an or have has you we they their our your will can more
than all now just only very so then there here what which who about over into its it's been
sangat hanya saja masih semua sekarang lalu kemudian bahwa tersebut
million billion thousand trillion percent ribu juta miliar milyar triliun persen""".split())

KEYWORD_ICONS = [
    (r"naik|tumbuh|growth|increase|meningkat|up", "trending_up"), (r"turun|decline|decrease|drop|menurun", "trending_down"),
    (r"uang|rupiah|rp|dolar|dollar|money|revenue|pendapatan|profit|laba|biaya|harga", "money"),
    (r"orang|pengguna|user|pelanggan|customer|tim|team|karyawan|people", "users"),
    (r"dunia|global|negara|country|world|internasional", "globe"), (r"waktu|jam|menit|time|hour|minute", "clock"),
    (r"target|tujuan|goal", "target"), (r"cepat|launch|mulai|start|fast", "rocket"), (r"ide|idea|inovasi|innovation", "lightbulb"),
    (r"aman|keamanan|security|safe|risiko|risk", "shield"), (r"tahun|bulan|year|month|tanggal|date", "calendar"),
    (r"perusahaan|company|kantor|office|bisnis|business", "building"), (r"hp|ponsel|mobile|aplikasi|app|phone", "phone"),
    (r"lingkungan|hijau|green|alam|nature", "leaf"), (r"belanja|jual|sales|penjualan|shop|beli", "cart"),
    (r"sistem|proses|process|system|teknologi|technology", "gear"), (r"data|grafik|chart|statistik", "chart"),
    (r"energi|energy|listrik|power", "bolt"),
]


def call_ollama(prompt: str, schema: dict, model: str = OLLAMA_MODEL, images: list[str] | None = None,
                temperature: float = 0.5, timeout: int = 900) -> dict:
    """Chat call with a JSON-schema constrained answer. images: base64 strings (vision models)."""
    message: dict = {"role": "user", "content": prompt}
    if images:
        message["images"] = images
    body = json.dumps({
        "model": model,
        "stream": False,
        "think": False,
        "format": schema,
        "messages": [message],
        "options": {"temperature": temperature, "num_ctx": 8192},
    }).encode()
    req = urllib.request.Request(f"{OLLAMA_URL}/api/chat", data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(json.loads(resp.read())["message"]["content"])


def ollama_models() -> list[str]:
    try:
        with urllib.request.urlopen(f"{OLLAMA_URL}/api/tags", timeout=3) as resp:
            return [m["name"] for m in json.loads(resp.read()).get("models", [])]
    except Exception:  # noqa: BLE001
        return []


def ollama_available(model: str = OLLAMA_MODEL) -> bool:
    return any(n == model or n.startswith(model + ":") for n in ollama_models())


def _short(text: str, words: int) -> str:
    parts = re.sub(r"\s+", " ", text or "").strip().split(" ")
    out = " ".join(parts[:words]).strip(" ,;:")
    return out + ("…" if len(parts) > words else "")


def _keywords(text: str, n: int = 4) -> str:
    words = [w.strip(".,!?;:\"'()$€£%") for w in text.split()]
    picked = [w for w in words if w and w.lower() not in STOPWORDS and not w.isdigit()]
    return " ".join(picked[:n]) or _short(text, n)


def _icon_for(text: str) -> str:
    low = text.lower()
    for pattern, icon in KEYWORD_ICONS:
        if re.search(rf"\b({pattern})\b", low):
            return icon
    return "lightbulb"


def _is_year(v: float, unit: str = "") -> bool:
    return not unit and float(v).is_integer() and 1900 <= v <= 2100


def _first_number_scene(text: str) -> dict | None:
    m = None
    for cand in re.finditer(r"(\d+(?:[.,]\d+)*)\s*(%|persen|percent|ribu|juta|miliar|triliun|thousand|million|billion)?", text, re.I):
        nums = find_numbers(cand.group(0))
        if nums and not _is_year(nums[0], cand.group(2) or ""):  # years are labels, not statistics
            m = cand
            break
    if not m:
        return None
    nums = find_numbers(m.group(0))
    if not nums:
        return None
    unit = (m.group(2) or "").lower()
    suffix = "%" if unit in ("%", "persen", "percent") else (f" {unit}" if unit else "")
    prefix = "Rp" if re.search(r"\brp\b|rupiah", text, re.I) else ("$" if re.search(r"\$|dollar|dolar", text, re.I) else "")
    # Headline: the words that describe the number, i.e. the rest of its clause.
    after = re.split(r"[.!?;]", text[m.end():])[0]
    before = re.split(r"[.!?;]", text[:m.start()])[-1]
    headline = _keywords(after, 5) if len(_keywords(after, 5).split()) >= 2 else _keywords(before, 5)
    return {"type": "stat", "value": nums[0], "suffix": suffix, "prefix": prefix, "headline": headline}


def _rule_scene(i: int, n: int, beat: dict) -> dict:
    text = beat["text"]
    if i == 0:
        return {"type": "hook", "headline": _keywords(text, 5), "sub": ""}
    if i == n - 1:
        return {"type": "outro", "headline": _keywords(text, 5), "sub": ""}
    num = _first_number_scene(text)
    if num:
        return num
    if i % 3 == 2:
        return {"type": "icon", "icon": _icon_for(text), "headline": _keywords(text, 5)}
    kw = _keywords(text, 5)
    return {"type": "kinetic", "headline": kw, "emphasis": max(kw.split(), key=len) if kw else ""}


def _validate(raw: dict, beat: dict, known: list[float], i: int, n: int, other_beats: list[float], strict: bool = True) -> dict:
    """Cleans one scene. Downgrades it when data is missing or numbers are not backed by the sources.

    other_beats: numbers spoken in the other beats. A number that is spoken elsewhere but not in
    this beat belongs to another scene, so it is not shown here.
    strict=False is used for user revisions: the user's choices are respected (no automatic
    type changes), only broken data is cleaned up.
    """
    here = find_numbers(beat["text"])
    t = raw.get("type") if raw.get("type") in SCENE_TYPES else "kinetic"
    if strict and t in ("stat", "donut") and isinstance(raw.get("value"), (int, float)):
        v = float(raw["value"])
        if not is_supported(v, here) and is_supported(v, other_beats):
            raw = _rule_scene(i, n, beat)  # misplaced number: rebuild this scene from its own narration
            t = raw["type"]
    # The narration mentions a number but the scene ignores it: show the number.
    if strict and t in ("kinetic", "icon", "quote") and here and 0 < i < n - 1:
        upgraded = _first_number_scene(beat["text"])
        if upgraded:
            raw, t = upgraded, "stat"
    headline = _short(raw.get("headline") or _keywords(beat["text"], 5), 14 if t == "quote" else 8)
    scene = {
        "type": t,
        "headline": headline,
        "sub": _short(raw.get("sub") or "", 10),
        "emphasis": (raw.get("emphasis") or "").strip(),
        "value": None,
        "prefix": (raw.get("prefix") or "")[:6],
        "suffix": (raw.get("suffix") or "")[:12],
        "items": [],
        "icon": raw.get("icon") if raw.get("icon") in ICONS else _icon_for(beat["text"] + " " + headline),
    }
    items = [it for it in (raw.get("items") or []) if isinstance(it, dict) and str(it.get("label", "")).strip()]
    numeric = [{"label": _short(str(it["label"]), 4), "value": float(it["value"])}
               for it in items if isinstance(it.get("value"), (int, float))]
    value = raw.get("value")

    def backed(v: float) -> bool:
        return is_supported(v, known)

    if t in ("bar_chart", "line_chart"):
        good = [it for it in numeric if backed(it["value"])]
        if t == "line_chart" and len(good) == 2:
            scene.update(type="comparison", items=good)  # a 2-point "trend" reads better as before/after
        elif len(good) >= 2 and len(good) >= len(numeric) * 0.6:
            scene["items"] = good[:6 if t == "bar_chart" else 8]
        elif isinstance(value, (int, float)) and backed(value):
            scene.update(type="stat", value=float(value))
        else:
            scene["type"] = "kinetic"
    elif t == "comparison":
        good = [it for it in numeric if backed(it["value"])]
        if len(good) >= 2:
            scene["items"] = good[:2]
        else:
            scene["type"] = "kinetic"
    elif t in ("stat", "donut"):
        if isinstance(value, (int, float)) and _is_year(value, scene["suffix"].strip()) and strict:
            value = None  # a year is not a statistic
        if isinstance(value, (int, float)) and backed(value):
            scene["value"] = float(value)
            if t == "donut" and not 0 <= value <= 100:
                scene["type"] = "stat"
            if t == "donut":
                scene["suffix"] = "%"
        else:
            fallback = _first_number_scene(beat["text"])
            if fallback:
                scene.update({k: fallback[k] for k in ("type", "value", "suffix", "prefix")})
                # Keep the AI's wording unless it quotes a (now wrong) number or is too thin.
                ai_headline = raw.get("headline") or ""
                if re.search(r"\d", ai_headline) or len(ai_headline.split()) < 2:
                    scene["headline"] = fallback["headline"]
            else:
                scene["type"] = "kinetic"
    elif t == "list":
        labels = [_short(str(it["label"]), 6) for it in items][:4]
        if len(labels) >= 2:
            scene["items"] = [{"label": l, "value": None} for l in labels]
        else:
            scene["type"] = "kinetic"

    if scene["type"] == "kinetic":
        words = scene["headline"].split()
        if scene["emphasis"] not in words:
            scene["emphasis"] = max(words, key=len) if words else ""
    if not strict:
        return scene
    # Opening and closing scenes.
    if i == 0 and scene["type"] in ("kinetic", "icon", "quote", "list"):
        scene["type"] = "hook"
    if i == n - 1 and n > 1 and scene["type"] in ("kinetic", "icon", "quote", "list", "hook"):
        scene["type"] = "outro"
    return scene


def language_name(language: str | None) -> str:
    return {"id": "Indonesian", "en": "English", "ms": "Malay"}.get(language or "", "the same language as the narration")


def plan_scenes(beats: list[dict], pdf_data: dict | None, language: str | None, style_hint: str = "") -> tuple[list[dict], str]:
    """Returns (scenes aligned 1:1 with beats, planner name)."""
    n = len(beats)
    known = find_numbers(" ".join(b["text"] for b in beats) + " " + data_numbers_text(pdf_data))
    lang = language_name(language)

    raw_scenes: dict[int, dict] = {}
    planner = "rules"
    if ollama_available():
        prompt = PROMPT.format(
            language=lang,
            icons=", ".join(ICONS),
            data=data_as_prompt(pdf_data),
            beats="\n".join(f"{i + 1}. ({b['end'] - b['start']:.1f}s) {b['text'] or '(music)'}" for i, b in enumerate(beats)),
        )
        if style_hint:
            prompt += f"\nVISUAL STYLE PREFERENCE (from a reference video): {style_hint}\n"
        try:
            result = call_ollama(prompt, SCHEMA)
            for s in result.get("scenes", []):
                idx = int(s.get("beat", 0)) - 1
                if 0 <= idx < n and idx not in raw_scenes:
                    raw_scenes[idx] = s
            planner = f"ollama:{OLLAMA_MODEL}"
        except Exception:  # noqa: BLE001
            log.exception("Ollama planning failed, using rules")

    scenes = []
    for i, beat in enumerate(beats):
        raw = raw_scenes.get(i) or _rule_scene(i, n, beat)
        others = find_numbers(" ".join(b["text"] for j, b in enumerate(beats) if j != i))
        scenes.append(_validate(dict(raw), beat, known, i, n, others))
    return scenes, planner
