#!/usr/bin/env python3
"""
install_servam.py — P7 Servam Installation Helper
Downloads and verifies the Servam 3B model via Ollama.

Usage:
    python -m python.scripts.install_servam
    python python/scripts/install_servam.py
    python python/scripts/install_servam.py --model servam:3b-ta
"""
import subprocess
import sys
import argparse
import httpx

OLLAMA_BASE  = "http://127.0.0.1:11434"
DEFAULT_TAGS = ["servam:3b"]


def check_ollama_running() -> bool:
    """Check if Ollama is running and reachable."""
    try:
        r = httpx.get(f"{OLLAMA_BASE}/api/tags", timeout=3.0)
        return r.status_code == 200
    except Exception:
        return False


def list_installed_models() -> list[str]:
    """Return list of currently installed Ollama model tags."""
    try:
        r = httpx.get(f"{OLLAMA_BASE}/api/tags", timeout=3.0)
        data = r.json()
        return [m["name"] for m in data.get("models", [])]
    except Exception:
        return []


def pull_model(tag: str) -> bool:
    """
    Pull a model from Ollama registry.
    Streams progress to terminal so the user sees the download bar.
    Returns True on success.
    """
    print(f"\n🔽  Pulling {tag} from Ollama registry…")
    print("    (This may take 5–15 minutes depending on your connection.)\n")

    try:
        result = subprocess.run(
            ["ollama", "pull", tag],
            text=True,
        )
        return result.returncode == 0
    except FileNotFoundError:
        print(
            "\n❌  'ollama' command not found.\n"
            "    Install Ollama first:  https://ollama.com/download\n"
            "    Then re-run this script."
        )
        return False
    except KeyboardInterrupt:
        print("\n⚠️  Download interrupted by user.")
        return False


def verify_model(tag: str) -> bool:
    """Verify the model is listed in Ollama and responds to a quick ping."""
    installed = list_installed_models()
    if tag not in installed:
        print(f"❌  {tag} is not in Ollama model list after pull — something went wrong.")
        return False

    # Quick generation test
    print(f"🧪  Testing {tag} with a 1-token ping…")
    try:
        resp = httpx.post(
            f"{OLLAMA_BASE}/api/generate",
            json={"model": tag, "prompt": "Hello", "stream": False, "options": {"num_predict": 3}},
            timeout=60.0,
        )
        if resp.status_code == 200:
            print(f"✅  {tag} responds correctly.")
            return True
        else:
            print(f"⚠️  {tag} responded with status {resp.status_code}.")
            return False
    except Exception as e:
        print(f"⚠️  Could not ping model: {e}")
        return False


def main() -> None:
    parser = argparse.ArgumentParser(description="Install Servam LLM via Ollama for EduVex.")
    parser.add_argument(
        "--model",
        nargs="+",
        default=DEFAULT_TAGS,
        help=f"Model tag(s) to install. Defaults: {DEFAULT_TAGS}",
    )
    parser.add_argument(
        "--skip-verify",
        action="store_true",
        help="Skip the post-install verification step.",
    )
    args = parser.parse_args()

    print("=" * 60)
    print("  EduVex — Servam LLM Installer")
    print("=" * 60)

    # 1. Check Ollama
    print("\n1️⃣  Checking Ollama…")
    if not check_ollama_running():
        print(
            "❌  Ollama is not running on localhost:11434.\n"
            "    Start it with:  ollama serve\n"
            "    Or install from https://ollama.com/download"
        )
        sys.exit(1)
    print("   ✅  Ollama is running.")

    # 2. Show already-installed models
    installed = list_installed_models()
    if installed:
        print(f"\n2️⃣  Currently installed models: {', '.join(installed)}")
    else:
        print("\n2️⃣  No models currently installed.")

    # 3. Pull each requested model
    all_success = True
    for tag in args.model:
        if tag in installed:
            print(f"\n✅  {tag} is already installed — skipping download.")
            continue

        print(f"\n3️⃣  Installing {tag}…")
        ok = pull_model(tag)
        if not ok:
            print(f"❌  Failed to pull {tag}.")
            all_success = False
            continue

        # 4. Verify
        if not args.skip_verify:
            print(f"\n4️⃣  Verifying {tag}…")
            verify_model(tag)

    # 5. Summary
    print("\n" + "=" * 60)
    if all_success:
        print("  🎉  Done! Servam is ready for EduVex.")
        print(
            "\n  Tip: Set STUDENT_LANG=hi in EduVex Settings to activate\n"
            "  Hindi mode and use Servam for lessons."
        )
    else:
        print("  ⚠️  Some models failed — check errors above.")
    print("=" * 60 + "\n")


if __name__ == "__main__":
    main()
