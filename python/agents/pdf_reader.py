"""
PDF Reader Agent
================
Loads a PDF (local file or URL), extracts text, splits by topic headers,
and generates topic-by-topic explanations with key points.

Requirements:
  pip install PyMuPDF pdfplumber requests

Falls back gracefully:
  PyMuPDF (fitz) → pdfplumber → plain text  
"""

from __future__ import annotations

import io
import re
import os
import sys
from pathlib import Path
from typing import Optional

# ── PDF extraction ─────────────────────────────────────────────────────────────


def _load_pdf_bytes(source: str) -> bytes:
    """Load raw PDF bytes from local path or http/https URL."""
    if source.startswith("http://") or source.startswith("https://"):
        import requests
        resp = requests.get(source, timeout=30)
        resp.raise_for_status()
        return resp.content
    else:
        return Path(source).read_bytes()


def _extract_pages_fitz(pdf_bytes: bytes) -> list[dict]:
    """Extract text per page using PyMuPDF."""
    import fitz  # type: ignore
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    pages = []
    for page_num, page in enumerate(doc, start=1):
        text = page.get_text("text").strip()
        if text:
            pages.append({"page": page_num, "text": text})
    doc.close()
    return pages


def _extract_pages_pdfplumber(pdf_bytes: bytes) -> list[dict]:
    """Extract text per page using pdfplumber."""
    import pdfplumber  # type: ignore
    pages = []
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            text = (page.extract_text() or "").strip()
            if text:
                pages.append({"page": page_num, "text": text})
    return pages


def extract_pages(source: str) -> list[dict]:
    """
    Extract pages as [{page, text}] from a PDF source (path or URL).
    Tries PyMuPDF first, then pdfplumber.
    """
    pdf_bytes = _load_pdf_bytes(source)
    try:
        return _extract_pages_fitz(pdf_bytes)
    except ImportError:
        pass
    try:
        return _extract_pages_pdfplumber(pdf_bytes)
    except ImportError:
        raise RuntimeError(
            "Neither PyMuPDF nor pdfplumber is installed.\n"
            "Install one: pip install PyMuPDF  OR  pip install pdfplumber"
        )


# ── Topic splitting ───────────────────────────────────────────────────────────

_HEADING_RE = re.compile(
    r"^(?:"
    r"(?:Chapter|CHAPTER|Unit|UNIT|Section|Topic)\s+[\dIVX]+|"  # Chapter 1, Unit II, etc.
    r"[\dIVX]+[\.\)]\s+[A-Z][A-Za-z ]{3,}|"   # 1. Introduction
    r"[A-Z][A-Z ]{4,}$"                         # ALL-CAPS HEADING
    r")",
    re.MULTILINE,
)


def split_into_topics(pages: list[dict]) -> list[dict]:
    """
    Merge all page text and split into topic chunks based on heading patterns.
    Returns: [{title, pages_covered, content, page_start, page_end}]
    """
    # Build full text with page markers
    full_parts: list[tuple[int, str]] = [(p["page"], p["text"]) for p in pages]

    topics: list[dict] = []
    current_title = "Introduction"
    current_start_page = 1
    current_lines: list[str] = []
    current_page = 1

    for page_num, text in full_parts:
        lines = text.split("\n")
        for line in lines:
            stripped = line.strip()
            if not stripped:
                continue
            if _HEADING_RE.match(stripped) and len(stripped) < 120:
                # Save existing topic
                if current_lines:
                    topics.append({
                        "title": current_title,
                        "page_start": current_start_page,
                        "page_end": current_page,
                        "content": "\n".join(current_lines).strip(),
                    })
                # Start new topic
                current_title = stripped
                current_start_page = page_num
                current_lines = []
            else:
                current_lines.append(stripped)
        current_page = page_num

    # flush last topic
    if current_lines:
        topics.append({
            "title": current_title,
            "page_start": current_start_page,
            "page_end": current_page,
            "content": "\n".join(current_lines).strip(),
        })

    # If no headings detected → treat each page as a "topic"
    if len(topics) <= 1 and len(pages) > 1:
        topics = [
            {
                "title": f"Page {p['page']}",
                "page_start": p["page"],
                "page_end": p["page"],
                "content": p["text"],
            }
            for p in pages
        ]

    return topics


# ── LLM explanation generation ────────────────────────────────────────────────

_EXPLAIN_SYSTEM = """You are {professor_name}, an expert AI teacher from EduVex.
A student has shared a PDF document with you. Your job is to explain the given topic to them clearly and engagingly.

Guidelines:
- Speak directly to the student ("You will notice…", "Let's look at…")
- Break complex ideas into simple steps
- Give a real-world example if helpful
- End by calling out 2-3 KEY POINTS the student must note down
- Format: Explanation → then "📝 KEY POINTS TO NOTE:" → bullet list
- Keep it under 300 words
- Language: {language}"""

_KEY_POINTS_RE = re.compile(r"📝 KEY POINTS TO NOTE[:\s]*(.*)", re.DOTALL | re.IGNORECASE)


def explain_topic(
    topic_title: str,
    topic_content: str,
    subject: str = "General",
    language: str = "en",
    professor_name: str = "Vex",
) -> dict:
    """
    Generate an explanation for a PDF topic using the LLM.
    Returns:
      { ok, explanation, key_points: [{text,type}], raw_content }
    """
    sys.path.insert(0, str(Path(__file__).parent.parent))
    from llm_router import route_completion  # type: ignore

    system = _EXPLAIN_SYSTEM.format(professor_name=professor_name, language=language)
    user_msg = (
        f"Subject: {subject}\n"
        f"Topic: {topic_title}\n\n"
        f"Content:\n{topic_content[:3000]}\n\n"
        "Please explain this topic to the student and list the key points to note."
    )

    try:
        result = route_completion(
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user_msg},
            ],
            max_tokens=700,
            request_type="explanation",
            language=language,
        )
        raw = result["text"]

        # Split explanation from key points
        match = _KEY_POINTS_RE.search(raw)
        if match:
            explanation = raw[: match.start()].strip()
            kp_block = match.group(1).strip()
        else:
            explanation = raw.strip()
            kp_block = ""

        # Parse bullet key points
        key_points = []
        for line in kp_block.split("\n"):
            txt = re.sub(r"^[-•*\d.]+\s*", "", line).strip()
            if txt:
                # Classify point type
                lower = txt.lower()
                if re.search(r"\w\s*=\s*\w|formula", lower):
                    ktype = "formula"
                elif re.search(r"definition|is called|defined as", lower):
                    ktype = "definition"
                elif re.search(r"tip:|trick:|shortcut:", lower):
                    ktype = "tip"
                else:
                    ktype = "important"
                key_points.append({"text": txt, "type": ktype})

        return {
            "ok": True,
            "explanation": explanation,
            "key_points": key_points,
            "model_used": result.get("model_used", "unknown"),
        }

    except Exception as exc:
        return {"ok": False, "error": str(exc), "explanation": "", "key_points": []}
