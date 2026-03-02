"""
Usage Tracker — Tracks daily API usage, context budget, and chapter consumption.

The AI can check this to know:
- How many API calls have been made today
- Remaining context budget (tokens/calls)
- How many chapters were studied today
- Whether to switch to local model to conserve quota

Storage: JSON file at ~/.eduvex/usage_tracker.json
"""

import json
import os
from datetime import datetime, date
from pathlib import Path
from threading import Lock
from typing import Optional

USAGE_FILE = Path(os.environ.get(
    "EDUVEX_USAGE_FILE",
    Path.home() / ".eduvex" / "usage_tracker.json"
))

# Daily limits (free tier Gemini — 15 RPM, 1M tokens/day, 1500 requests/day)
DEFAULT_DAILY_LIMITS = {
    "max_api_calls": 1200,        # leave buffer from 1500
    "max_tokens": 900_000,        # leave buffer from 1M
    "max_chapters": 20,           # reasonable daily study cap
    "warn_at_percent": 80,        # warn student at 80% usage
}

_lock = Lock()


def _load_data() -> dict:
    """Load usage data from disk. Creates fresh if missing or stale date."""
    try:
        if USAGE_FILE.exists():
            data = json.loads(USAGE_FILE.read_text(encoding="utf-8"))
            if data.get("date") == str(date.today()):
                return data
    except Exception:
        pass
    # Fresh day
    return _fresh_day()


def _fresh_day() -> dict:
    return {
        "date": str(date.today()),
        "api_calls": 0,
        "tokens_used": 0,
        "chapters_studied": [],
        "models_used": {},
        "endpoints_hit": {},
        "errors": 0,
        "last_updated": datetime.now().isoformat(),
    }


def _save_data(data: dict) -> None:
    USAGE_FILE.parent.mkdir(parents=True, exist_ok=True)
    data["last_updated"] = datetime.now().isoformat()
    USAGE_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")


def track_api_call(
    model: str = "unknown",
    tokens: int = 0,
    endpoint: str = "",
    error: bool = False,
) -> dict:
    """
    Record an API call. Returns current usage summary.
    Called automatically by llm_router after each completion.
    """
    with _lock:
        data = _load_data()
        data["api_calls"] += 1
        data["tokens_used"] += tokens

        # Track model usage distribution
        data["models_used"][model] = data["models_used"].get(model, 0) + 1

        # Track endpoint distribution
        if endpoint:
            data["endpoints_hit"][endpoint] = data["endpoints_hit"].get(endpoint, 0) + 1

        if error:
            data["errors"] += 1

        _save_data(data)
        return _summary(data)


def track_chapter(class_num: int, subject: str, chapter_index: int) -> None:
    """Record that a chapter was studied today."""
    with _lock:
        data = _load_data()
        chapter_key = f"class{class_num}_{subject}_{chapter_index}"
        if chapter_key not in data["chapters_studied"]:
            data["chapters_studied"].append(chapter_key)
        _save_data(data)


def get_usage_summary() -> dict:
    """Get current daily usage summary for the AI to reason about."""
    with _lock:
        data = _load_data()
        return _summary(data)


def _summary(data: dict) -> dict:
    limits = DEFAULT_DAILY_LIMITS
    api_pct = round(data["api_calls"] / limits["max_api_calls"] * 100, 1)
    token_pct = round(data["tokens_used"] / limits["max_tokens"] * 100, 1)
    chapters_today = len(data["chapters_studied"])

    return {
        "date": data["date"],
        "api_calls": data["api_calls"],
        "api_calls_limit": limits["max_api_calls"],
        "api_calls_percent": api_pct,
        "tokens_used": data["tokens_used"],
        "tokens_limit": limits["max_tokens"],
        "tokens_percent": token_pct,
        "chapters_studied_today": chapters_today,
        "chapters_limit": limits["max_chapters"],
        "chapters_list": data["chapters_studied"],
        "models_used": data["models_used"],
        "errors": data["errors"],
        "should_warn": api_pct >= limits["warn_at_percent"] or token_pct >= limits["warn_at_percent"],
        "should_use_local": api_pct >= 90 or token_pct >= 90,
        "remaining_calls": max(0, limits["max_api_calls"] - data["api_calls"]),
        "remaining_tokens": max(0, limits["max_tokens"] - data["tokens_used"]),
        "estimated_chapters_remaining": max(0, limits["max_chapters"] - chapters_today),
    }


def get_context_for_ai() -> str:
    """
    Returns a natural language summary the AI can use in conversations
    to inform the student about their daily usage.
    """
    s = get_usage_summary()

    parts = []
    parts.append(f"Today ({s['date']}): {s['api_calls']}/{s['api_calls_limit']} API calls used ({s['api_calls_percent']}%).")
    parts.append(f"Chapters studied today: {s['chapters_studied_today']}/{s['chapters_limit']}.")
    parts.append(f"Estimated chapters remaining: {s['estimated_chapters_remaining']}.")

    if s["should_warn"]:
        parts.append("WARNING: Approaching daily limit. Consider shorter sessions or local model.")
    if s["should_use_local"]:
        parts.append("CRITICAL: Near limit. Switching to local model recommended.")

    return " ".join(parts)


def reset_daily() -> None:
    """Force reset (mostly for testing)."""
    with _lock:
        _save_data(_fresh_day())
