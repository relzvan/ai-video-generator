"""Decides when each PDF page appears, by matching page text to the narration transcript."""
from __future__ import annotations

import re
from difflib import SequenceMatcher

MIN_SCENE_SECONDS = 2.0
MIN_RUN = 3  # consecutive matching words needed to trust a match


def _norm(word: str) -> str:
    return re.sub(r"[^\w]", "", word.lower())


def _tokens(text: str) -> list[str]:
    return [t for t in (_norm(w) for w in text.split()) if t]


def _proportional(weights: list[float], start: float, end: float) -> list[float]:
    total = sum(weights) or 1.0
    out, t = [], start
    for w in weights:
        out.append(t)
        t += (end - start) * w / total
    return out


def page_start_times(page_texts: list[str], words: list[dict], duration: float) -> list[float]:
    """Returns a start time (seconds) for every page; first page starts at 0."""
    n = len(page_texts)
    if n == 1:
        return [0.0]
    page_tokens = [_tokens(t) for t in page_texts]
    weights = [len(t) + 8 for t in page_tokens]

    anchors: dict[int, float] = {0: 0.0}
    if words:
        flat, owner = [], []
        for p, toks in enumerate(page_tokens):
            flat.extend(toks)
            owner.extend([p] * len(toks))
        spoken = [_norm(w["text"]) for w in words]
        matcher = SequenceMatcher(None, flat, spoken, autojunk=False)
        for block in matcher.get_matching_blocks():
            if block.size < MIN_RUN:
                continue
            for k in range(block.size):
                p = owner[block.a + k]
                t = words[block.b + k]["start"]
                if p not in anchors or t < anchors[p]:
                    anchors[p] = t

    # Keep only anchors that move forward in time.
    clean: dict[int, float] = {}
    last = -1.0
    for p in sorted(anchors):
        t = anchors[p]
        if t > last + MIN_SCENE_SECONDS * 0.5 or p == 0:
            clean[p] = t
            last = t
    clean[0] = 0.0

    # Fill pages between anchors proportionally to how much text they have.
    starts = [0.0] * n
    keys = sorted(clean) + [n]
    for a, b in zip(keys, keys[1:]):
        seg_start = clean[a]
        seg_end = clean[b] if b < n else duration
        for i, t in enumerate(_proportional(weights[a:b], seg_start, seg_end)):
            starts[a + i] = t

    # Guarantee a minimum length per scene; otherwise fall back to pure proportional timing.
    ok = all(b - a >= MIN_SCENE_SECONDS for a, b in zip(starts, starts[1:] + [duration]))
    if not ok:
        if duration / n < MIN_SCENE_SECONDS:
            return [duration * i / n for i in range(n)]
        starts = _proportional(weights, 0.0, duration)
        # Even out very short scenes.
        min_len = min(MIN_SCENE_SECONDS, duration / n)
        for i in range(1, n):
            starts[i] = max(starts[i], starts[i - 1] + min_len)
        overflow = starts[-1] - (duration - min_len)
        if overflow > 0:
            starts = [duration * i / n for i in range(n)]
    return starts
