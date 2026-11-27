"""Cuts the narration into short beats (one scene each), on sentence boundaries where possible."""
from __future__ import annotations

MIN_LEN = 2.8
TARGET_MAX = 6.5
HARD_MAX = 9.0


def make_beats(words: list[dict], duration: float) -> list[dict]:
    """Returns [{start, end, text}] covering 0..duration."""
    if not words:
        n = max(1, round(duration / 5))
        return [{"start": duration * i / n, "end": duration * (i + 1) / n, "text": ""} for i in range(n)]

    groups: list[list[dict]] = []
    cur: list[dict] = []
    for w in words:
        cur.append(w)
        length = cur[-1]["end"] - cur[0]["start"]
        t = w["text"]
        if (length >= MIN_LEN and t.endswith((".", "!", "?"))) \
                or (length >= TARGET_MAX and t.endswith((",", ";", ":"))) \
                or length >= HARD_MAX:
            groups.append(cur)
            cur = []
    if cur:
        groups.append(cur)
    # Fold a too-short tail into the previous beat.
    if len(groups) > 1 and groups[-1][-1]["end"] - groups[-1][0]["start"] < MIN_LEN:
        tail = groups.pop()
        groups[-1].extend(tail)

    beats = []
    for i, g in enumerate(groups):
        start = 0.0 if i == 0 else g[0]["start"]
        beats.append({"start": start, "text": " ".join(w["text"] for w in g)})
    for i, b in enumerate(beats):
        b["end"] = beats[i + 1]["start"] if i + 1 < len(beats) else duration
    return beats
