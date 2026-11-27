"""PDF → per-page scene data: title, short bullets, full text and an image."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

import pymupdf

BULLET_CHARS = "•·▪●○■-–—*►▶✓✔"
MAX_TITLE_CHARS = 90
MAX_BULLET_CHARS = 80
MAX_BULLETS = 3
TARGET_IMAGE_WIDTH = 1000


@dataclass
class PageData:
    page_number: int
    title: str
    bullets: list[str]
    text: str
    image_file: str | None = None
    image_aspect: float = 0.75
    lines: list[str] = field(default_factory=list)


def _shorten(text: str, limit: int) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0].rstrip(",;:-")
    return cut + "…"


def _clean_line(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().lstrip(BULLET_CHARS).strip()


def _extract_lines(page: pymupdf.Page) -> list[tuple[float, float, str]]:
    """Returns (font_size, y, text) for every text line in reading order."""
    lines = []
    for block in page.get_text("dict", sort=True)["blocks"]:
        if block.get("type") != 0:
            continue
        for line in block["lines"]:
            spans = [s for s in line["spans"] if s["text"].strip()]
            if not spans:
                continue
            text = "".join(s["text"] for s in spans).strip()
            size = max(s["size"] for s in spans)
            lines.append((round(size, 1), line["bbox"][1], text))
    return lines


def _has_words(text: str) -> bool:
    """False for page numbers, '01', bullets and similar decoration."""
    return sum(c.isalpha() for c in text) >= 3


def _title_and_body(lines: list[tuple[float, float, str]], page_number: int) -> tuple[str, list[str]]:
    lines = [l for l in lines if _has_words(l[2])]
    if not lines:
        return f"Halaman {page_number}", []
    sizes = sorted(s for s, _, _ in lines)
    median = sizes[len(sizes) // 2]
    biggest = max(sizes)

    if biggest >= median * 1.2:
        # The biggest text on the page is a heading: take its consecutive lines.
        title_parts, body, in_title, title_done = [], [], False, False
        for size, _, text in lines:
            if not title_done and abs(size - biggest) < 0.6:
                title_parts.append(text)
                in_title = True
            else:
                if in_title:
                    title_done = True
                body.append(text)
        title = " ".join(title_parts)
    else:
        # No distinct heading: first line becomes the title.
        title = lines[0][2]
        body = [t for _, _, t in lines[1:]]
    return _shorten(_clean_line(title), MAX_TITLE_CHARS) or f"Halaman {page_number}", body


def _bullets(body_lines: list[str]) -> list[str]:
    cleaned = [_clean_line(l) for l in body_lines if _clean_line(l)]
    if not cleaned:
        return []
    joined = " ".join(cleaned)
    sentences = [s for s in re.split(r"(?<=[.!?])\s+", joined) if len(s.split()) >= 3]
    # Short separate lines without sentence punctuation usually are bullet points already.
    if len(sentences) <= 1 and len(cleaned) > 1:
        sentences = [l for l in cleaned if len(l.split()) >= 2]
    return [_shorten(s, MAX_BULLET_CHARS) for s in sentences[:MAX_BULLETS]]


def _render_image(page: pymupdf.Page, out_path: Path) -> float:
    """Saves the main image on the page if there is a large one, otherwise the whole page. Returns aspect."""
    page_area = page.rect.width * page.rect.height
    clip = None
    try:
        infos = page.get_image_info()
        if infos:
            best = max(infos, key=lambda i: pymupdf.Rect(i["bbox"]).get_area())
            rect = pymupdf.Rect(best["bbox"]) & page.rect
            if rect.get_area() >= page_area * 0.15:
                clip = rect
    except Exception:  # noqa: BLE001 - fall back to the full page
        clip = None
    area = clip or page.rect
    zoom = TARGET_IMAGE_WIDTH / max(area.width, 1)
    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=clip, alpha=False)
    pix.save(str(out_path), jpg_quality=85)
    return pix.width / max(pix.height, 1)


def extract_pdf(pdf_path: Path, out_dir: Path, max_pages: int) -> tuple[str, list[PageData]]:
    """Returns (document title, pages)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    try:
        doc = pymupdf.open(pdf_path)
    except Exception as exc:  # noqa: BLE001
        raise RuntimeError("PDF tidak bisa dibuka. Pastikan filenya PDF yang valid.") from exc
    if doc.needs_pass:
        raise RuntimeError("PDF terkunci dengan password.")

    pages: list[PageData] = []
    with doc:
        doc_title = (doc.metadata or {}).get("title") or ""
        for i, page in enumerate(doc):
            if i >= max_pages:
                break
            lines = _extract_lines(page)
            title, body = _title_and_body(lines, i + 1)
            image_name = f"page_{i + 1:02d}.jpg"
            aspect = _render_image(page, out_dir / image_name)
            pages.append(PageData(
                page_number=i + 1,
                title=title,
                bullets=_bullets(body),
                text=" ".join(t for _, _, t in lines),
                image_file=image_name,
                image_aspect=aspect,
            ))
    if not pages:
        raise RuntimeError("PDF tidak memiliki halaman.")
    return doc_title or pages[0].title, pages
