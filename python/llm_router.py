"""
LLM Router — Three-tier routing strategy (Phases 7–8, LLM Strategy doc v1.0)

Routing priority:
  1. Code requests          → Llama 3.2 3B (always, regardless of internet)
  2. Internet + API key     → Cloud LLM (Gemini/Claude — best quality)
  3. Hindi/regional + Servam installed → Servam 3B (native Indian-language model)
  4. Math/STEM explanations → Phi-3 Mini 4B (strong reasoning)
  5. Fallback               → Phi-3 Mini 4B

Language codes supported: en, hi, ta, te, kn, mr, bn
Servam availability is checked once at startup and cached.
"""

import os
import httpx
from functools import lru_cache
from typing import Optional

# ── Environment config ────────────────────────────────────────────────────────
OLLAMA_BASE        = os.environ.get("OLLAMA_BASE_URL",  "http://127.0.0.1:11434")
DEFAULT_LOCAL_MODEL = os.environ.get("LOCAL_MODEL",     "granite3.2-vision:2b")
CODE_MODEL         = os.environ.get("CODE_MODEL",       "qwen2.5-coder:3b")
SERVAM_MODEL       = os.environ.get("SERVAM_MODEL",     "servam:3b")
OLLAMA_GENERATE_URL = f"{OLLAMA_BASE}/api/chat"

# Languages that should route to Servam if it's installed
# "or" (Odia) is included but Servam has best-effort support — quality may vary
SERVAM_LANGUAGES = {"hi", "ta", "te", "kn", "mr", "bn", "or"}

# Request types that always use the code model
CODE_REQUEST_TYPES = {"code", "shell", "debug", "programming"}

# Request types that prefer the reasoning model (llama3.2:3b has best quality for these)
MATH_REQUEST_TYPES = {"math", "calculus", "algebra", "physics_problem", "chemistry_equation"}
MATH_MODEL = os.environ.get("MATH_MODEL", "llama3.2:3b")


# ── Model availability detection ─────────────────────────────────────────────

@lru_cache(maxsize=1)
def _installed_ollama_models() -> set[str]:
    """
    Returns the set of model names currently installed in Ollama.
    Cached at import time; call clear_model_cache() to refresh.
    """
    try:
        resp = httpx.get(f"{OLLAMA_BASE}/api/tags", timeout=3.0)
        if resp.status_code == 200:
            models = resp.json().get("models", [])
            return {m["name"].split(":")[0] for m in models} | {m["name"] for m in models}
    except Exception:
        pass
    return set()


def clear_model_cache() -> None:
    """Call this if Ollama models change at runtime (e.g. after install_servam.py)."""
    _installed_ollama_models.cache_clear()


def is_servam_available() -> bool:
    """Returns True if servam:3b (or the SERVAM_MODEL) is installed in Ollama."""
    model_base = SERVAM_MODEL.split(":")[0]
    installed  = _installed_ollama_models()
    return SERVAM_MODEL in installed or model_base in installed


def check_llm_reachable() -> bool:
    """Returns True if the local Ollama server is reachable."""
    try:
        r = httpx.get(f"{OLLAMA_BASE}/api/tags", timeout=2.0)
        return r.status_code == 200
    except Exception:
        return False


# ── Cloud key detection ───────────────────────────────────────────────────────

def _has_cloud_key() -> Optional[str]:
    """Returns the provider name if a cloud key is set, else None.
    Priority: Gemini (free tier) > Anthropic > OpenAI."""
    if os.environ.get("GEMINI_API_KEY"):
        return "gemini"
    if os.environ.get("ANTHROPIC_API_KEY"):
        return "anthropic"
    if os.environ.get("OPENAI_API_KEY"):
        return "openai"
    return None


_network_check_cache = {"available": False, "checked_at": 0.0}

def _network_available() -> bool:
    """Cached network check — re-checks every 60 seconds, not every call."""
    import time
    now = time.time()
    if now - _network_check_cache["checked_at"] < 60:
        return _network_check_cache["available"]
    try:
        httpx.get("https://dns.google", timeout=2.0)
        _network_check_cache.update(available=True, checked_at=now)
        return True
    except Exception:
        _network_check_cache.update(available=False, checked_at=now)
        return False


# ── Main routing function ─────────────────────────────────────────────────────

def route_completion(
    messages:     list[dict],
    model:        Optional[str] = None,
    max_tokens:   int = 1024,
    force_cloud:  bool = False,
    request_type: str = "general",
    language:     Optional[str] = None,
) -> dict:
    """
    Routes an LLM completion to the best available backend.

    Args:
        messages:     Chat history in OpenAI format.
        model:        Override model name (bypasses routing logic when set).
        max_tokens:   Token limit for the response.
        force_cloud:  Bypass Ollama; go straight to cloud (online doubt escalation).
        request_type: Hint for the router — 'code', 'math', 'explanation', 'doubt', etc.
        language:     Student language code ('en', 'hi', 'ta', 'te', …).

    Returns:
        {"text": str, "model_used": str, "tokens_used": Optional[int]}
    """
    # Caller-supplied model overrides all routing
    if model:
        if model.startswith("ollama/"):
            return _ollama_completion(messages, model[7:], max_tokens)
        return _ollama_completion(messages, model, max_tokens)

    provider = _has_cloud_key()

    # ── Rule 0: Force cloud ───────────────────────────────────────────────────
    if force_cloud and provider:
        return _cloud_completion(provider, messages, None, max_tokens, request_type)

    # ── Rule 1: Code/programming → Llama 3.2 3B (always best for code) ───────
    if request_type in CODE_REQUEST_TYPES:
        return _ollama_completion(messages, CODE_MODEL, max_tokens)

    # ── Rule 2: Internet + cloud key → best cloud model ────────────────────
    # Skip cloud if: quota running low, or in backoff period after 429
    if provider and _network_available() and not _should_conserve_quota() and _cloud_available():
        return _cloud_completion(provider, messages, None, max_tokens, request_type)

    # ── Rule 3: Regional Indian language + Servam installed → Servam ─────────
    lang = (language or os.environ.get("STUDENT_LANG", "en")).lower()[:2]
    if lang in SERVAM_LANGUAGES and is_servam_available():
        return _ollama_completion(messages, SERVAM_MODEL, max_tokens)

    # ── Rule 4: Math / STEM → llama3.2:3b (best quality for reasoning) ───────
    if request_type in MATH_REQUEST_TYPES:
        return _ollama_completion(messages, MATH_MODEL, max_tokens)

    # ── Rule 5: Fallback → Phi-3 Mini 4B ─────────────────────────────────────
    return _ollama_completion(messages, DEFAULT_LOCAL_MODEL, max_tokens)


# ── Internal LLM call helpers ─────────────────────────────────────────────────

# Circuit breaker: after a cloud 429/failure, skip cloud for this many seconds
import time as _time
_cloud_backoff_until = 0.0   # epoch timestamp — skip cloud calls until this time
_CLOUD_BACKOFF_SECS  = 300   # 5 minutes cooldown after rate limit / failure


def _track(model: str, tokens: int = 0, endpoint: str = "", error: bool = False):
    """Track API usage (non-blocking, never raises)."""
    try:
        from engine.usage_tracker import track_api_call
        track_api_call(model=model, tokens=tokens, endpoint=endpoint, error=error)
    except Exception:
        pass  # tracking must never break normal flow


def _should_conserve_quota() -> bool:
    """Returns True if daily cloud quota is running low → prefer local model."""
    try:
        from engine.usage_tracker import get_usage_summary
        s = get_usage_summary()
        return s.get("should_use_local", False)
    except Exception:
        return False


def _cloud_available() -> bool:
    """Returns False if we're in a backoff period after a cloud failure."""
    return _time.time() >= _cloud_backoff_until


def _ollama_completion(messages: list[dict], model: str, max_tokens: int) -> dict:
    """Calls Ollama chat API (/api/chat) in non-streaming mode.
    Falls back to DEFAULT_LOCAL_MODEL if the requested model returns 404."""
    payload = {
        "model": model,
        "messages": messages,
        "stream": False,
        "options": {"num_predict": max_tokens},
    }
    try:
        resp = httpx.post(OLLAMA_GENERATE_URL, json=payload, timeout=60.0)
        # If model not found (404), fall back to the default local model
        if resp.status_code == 404 and model != DEFAULT_LOCAL_MODEL:
            print(f"[llm_router] Model '{model}' not found in Ollama. Falling back to {DEFAULT_LOCAL_MODEL}.", flush=True)
            payload["model"] = DEFAULT_LOCAL_MODEL
            resp = httpx.post(OLLAMA_GENERATE_URL, json=payload, timeout=60.0)
        resp.raise_for_status()
        data = resp.json()
        actual_model = payload["model"]
        text   = data.get("message", {}).get("content", "")
        tokens = data.get("eval_count") or 0
        _track(f"ollama/{actual_model}", tokens)
        return {"text": text, "model_used": f"ollama/{actual_model}", "tokens_used": tokens}
    except httpx.HTTPError as e:
        _track(model, error=True)
        raise RuntimeError(f"Ollama request failed ({model}): {e}") from e


def _cloud_completion(
    provider:     str,
    messages:     list[dict],
    model:        Optional[str],
    max_tokens:   int,
    request_type: str = "general",
) -> dict:
    """Uses LiteLLM to call cloud providers (Gemini / OpenAI / Anthropic).
    On failure (429/timeout/no-credits), activates circuit breaker and falls back to local."""
    global _cloud_backoff_until
    chosen = None
    try:
        import litellm  # lazy import — not required for offline use
        litellm.request_timeout = 10  # 10s max — fail FAST, don't hang
        litellm.suppress_debug_info = True  # suppress verbose debug prints

        # Model selection per request type
        if provider == "gemini":
            chosen = model or ("gemini/gemini-2.5-flash" if request_type == "doubt" else "gemini/gemini-2.0-flash-lite")
        elif provider == "openai":
            chosen = model or ("gpt-4o" if request_type == "doubt" else "gpt-4o-mini")
        elif provider == "anthropic":
            chosen = model or ("anthropic/claude-sonnet-4-20250514" if request_type == "doubt" else "anthropic/claude-3-5-haiku-20241022")
        else:
            chosen = model or "anthropic/claude-3-5-haiku-20241022"

        resp   = litellm.completion(model=chosen, messages=messages, max_tokens=max_tokens)
        text   = resp.choices[0].message.content or ""
        tokens = resp.usage.total_tokens if resp.usage else 0
        # Success! Reset backoff
        _cloud_backoff_until = 0.0
        _track(chosen, tokens or 0)
        return {"text": text, "model_used": chosen, "tokens_used": tokens}
    except Exception as e:
        # Activate circuit breaker — skip cloud for 5 minutes
        _cloud_backoff_until = _time.time() + _CLOUD_BACKOFF_SECS
        err_str = str(e)[:120]
        print(f"[llm_router] Cloud failed ({provider}): {err_str}. Backoff {_CLOUD_BACKOFF_SECS}s -> local.", flush=True)
        _track(chosen or provider, error=True)
        return _ollama_completion(messages, DEFAULT_LOCAL_MODEL, max_tokens)

