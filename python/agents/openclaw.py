"""
OpenClaw Agent — Phase 4 code execution + visualization generation.

Architecture: Proper AutoGen AssistantAgent with FunctionTool wrappers.
  - All 8 tools are async functions with full type annotations
  - AssistantAgent uses OpenAIChatCompletionClient → Ollama /v1 endpoint (tool-calling)
  - Framework handles tool-call loop automatically (up to 5 iterations)
  - Legacy run(payload) kept for backward-compat with /openclaw/run endpoint
  - New: async run_agent(task, subject, context) for full agentic mode → /openclaw/agent

IPC endpoints:
  POST /openclaw/run    — legacy action-dispatch (backward compat)
  POST /openclaw/agent  — agentic mode (LLM picks tools automatically)
"""

import ast
import asyncio
import base64
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Annotated, Optional

sys.path.insert(0, str(Path(__file__).parent.parent))

# ── Safety: allowed built-ins for sandboxed exec ──────────────────────────────
BLOCKED_MODULES = {"os", "sys", "subprocess", "shutil", "pathlib", "socket",
                   "urllib", "http", "requests", "ftplib", "smtplib", "pickle",
                   "__import__", "open", "eval", "exec", "compile"}

# ── Ollama OpenAI-compatible endpoint (used by AutoGen AssistantAgent) ─────────
OLLAMA_V1_BASE = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434") + "/v1"
# llama3.2:3b is the best local model for tool-calling / code tasks
# Falls back to phi3:mini if the preferred model is not installed
_preferred_code_model = os.environ.get("CODE_MODEL", "qwen2.5-coder:3b")

def _resolve_openclaw_llm():
    """Return the best available code model, falling back to phi3:mini."""
    try:
        import httpx
        ollama_base = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
        resp = httpx.get(f"{ollama_base}/api/tags", timeout=3.0)
        if resp.status_code == 200:
            names = set()
            for m in resp.json().get("models", []):
                names.add(m["name"])
                names.add(m["name"].split(":")[0])
            preferred_base = _preferred_code_model.split(":")[0]
            if _preferred_code_model in names or preferred_base in names:
                return _preferred_code_model
    except Exception:
        pass
    return os.environ.get("LOCAL_MODEL", "phi3:mini")

OPENCLAW_LLM = _resolve_openclaw_llm()

P5_SYSTEM_PROMPT = """You are an expert p5.js programmer.
Generate a self-contained p5.js sketch that visualizes the given concept.
Rules:
- Return ONLY valid p5.js code (no HTML wrapper, just JS)
- Use setup() and draw() functions
- Canvas size: 480 x 320
- Call background(15, 15, 25) at the START of draw() to clear each frame
- Colors MUST be quoted strings: fill('#6C63FF'), stroke('#00D9FF'), fill('#FFFFFF')
  Or use RGB numbers: fill(108, 99, 255), stroke(0, 217, 255), fill(255)
  NEVER write bare hex like fill(#6C63FF) — that is a syntax error!
- Include clear labels using text() with textSize(14) or larger
- Animate smoothly using sin(frameCount * 0.02), noise(), or lerp()
- Create something visually interesting: moving shapes, particles, flowing text, illustrated scenes
- Max 60 lines
- NO external libraries. Pure p5.js only.

Example pattern:
function setup() { createCanvas(480, 320); }
function draw() {
  background(15, 15, 25);
  fill('#6C63FF');
  ellipse(240 + sin(frameCount*0.03)*80, 160, 40, 40);
  fill('#00D9FF');
  textSize(16);
  text('Hello', 20, 30);
}
"""

MATPLOTLIB_SYSTEM = """You are a Python data visualization expert.
Generate matplotlib code that creates a clear, educational chart/plot.
Rules:
- Return ONLY the Python code block (no explanation)
- Use: import matplotlib.pyplot as plt; import numpy as np
- Figure size: (8, 5)
- Dark theme: plt.style.use('dark_background')
- Colors: '#6C63FF' for main, '#00D9FF' for secondary
- Add clear title, axis labels
- End with: plt.tight_layout(); plt.savefig(OUTPUT_PATH, dpi=100, bbox_inches='tight')
- Use variable OUTPUT_PATH (will be substituted)
"""


# ── p5.js code sanitizer ──────────────────────────────────────────────────────

def _sanitize_p5_code(code: str) -> str:
    """Fix common LLM mistakes in generated p5.js code.

    - Bare hex colours  fill(#6C63FF) → fill('#6C63FF')
    - Missing background() call in draw() → inject one
    - windowResized with full-window resize on fixed canvas → remove
    """
    import re as _re

    # 1. Fix bare hex colours: fill(#ABC123) → fill('#ABC123')
    #    Matches any function call argument that is a bare hex colour
    code = _re.sub(
        r'(\b(?:fill|stroke|background|color)\s*\(\s*)#([0-9A-Fa-f]{3,8})',
        r"\1'#\2'",
        code,
    )
    # Also fix inside secondary args: e.g.  fill(#ABC, 200) already caught above,
    # but handle   color(#ABC, #DEF)  style patterns
    code = _re.sub(
        r',\s*#([0-9A-Fa-f]{3,8})\s*([,)])',
        r", '#\\1'\\2",
        code,
    )

    # 2. Ensure draw() clears background each frame (prevents paint smearing)
    #    If draw() exists but doesn't contain background(, inject it
    draw_match = _re.search(r'function\s+draw\s*\(\s*\)\s*\{', code)
    if draw_match:
        # Check if background() is already called inside draw
        draw_start = draw_match.end()
        # Simple heuristic: check the first 300 chars after draw() {
        draw_body_peek = code[draw_start:draw_start + 300]
        if 'background(' not in draw_body_peek:
            code = code[:draw_start] + '\n  background(15, 15, 25);\n' + code[draw_start:]

    # 3. Remove windowResized that resizes to full window (breaks fixed canvas)
    code = _re.sub(
        r'function\s+windowResized\s*\(\s*\)\s*\{[^}]*resizeCanvas\s*\(\s*windowWidth[^}]*\}',
        '',
        code,
    )

    # 4. Inject a star() polyfill if code uses star() (not a built-in p5 function)
    if 'star(' in code and 'function star' not in code:
        star_polyfill = (
            "\n// star() polyfill — not built-in to p5.js\n"
            "function star(x, y, radius1, radius2, npoints) {\n"
            "  if (npoints === undefined) { npoints = radius2; radius2 = radius1 * 0.4; }\n"
            "  let angle = TWO_PI / npoints;\n"
            "  let halfAngle = angle / 2.0;\n"
            "  beginShape();\n"
            "  for (let a = -HALF_PI; a < TWO_PI - HALF_PI; a += angle) {\n"
            "    let sx = x + cos(a) * radius1;\n"
            "    let sy = y + sin(a) * radius1;\n"
            "    vertex(sx, sy);\n"
            "    sx = x + cos(a + halfAngle) * radius2;\n"
            "    sy = y + sin(a + halfAngle) * radius2;\n"
            "    vertex(sx, sy);\n"
            "  }\n"
            "  endShape(CLOSE);\n"
            "}\n"
        )
        code = star_polyfill + code

    return code


# ── p5.js code generation ─────────────────────────────────────────────────────

def generate_p5_sketch(concept: str, subject: str, context: str = "") -> dict:
    """
    Ask LLM to generate a p5.js sketch for a given concept.
    Returns { ok, code, error }
    """
    from llm_router import route_completion

    user_prompt = (
        f"Subject: {subject}\n"
        f"Concept to visualize: {concept}\n"
    )
    if context:
        user_prompt += f"Context: {context[:500]}\n"
    user_prompt += "\nGenerate the p5.js sketch code:"

    messages = [
        {"role": "system", "content": P5_SYSTEM_PROMPT},
        {"role": "user",   "content": user_prompt},
    ]

    try:
        result = route_completion(messages, max_tokens=900, request_type="code")
        code   = result.get("text", "").strip()
        # Strip markdown code fences if present
        code = code.replace("```javascript", "").replace("```js", "").replace("```", "").strip()
        if not code:
            return {"ok": False, "error": "LLM returned empty code"}
        # Strip trailing LLM explanation text after the last closing brace
        # Find the last } that closes a function definition
        last_brace = code.rfind('}')
        if last_brace != -1 and last_brace < len(code) - 1:
            trailing = code[last_brace + 1:].strip()
            # If trailing text doesn't look like code (no function/var/let/const/if),
            # it's LLM explanation — remove it
            if trailing and not any(trailing.startswith(k) for k in
                                     ('function', 'var ', 'let ', 'const ', 'if ', '//', 'class ')):
                code = code[:last_brace + 1]
        code = _sanitize_p5_code(code)
        return {"ok": True, "code": code}
    except Exception as e:
        return {"ok": False, "error": str(e)}


# ── Matplotlib plot generation ────────────────────────────────────────────────

def generate_plot(concept: str, subject: str, context: str = "") -> dict:
    """
    Ask LLM to generate matplotlib code, then execute it.
    Returns { ok, plot_b64, error }
    """
    from llm_router import route_completion

    user_prompt = (
        f"Subject: {subject}\n"
        f"Concept: {concept}\n"
    )
    if context:
        user_prompt += f"Context: {context[:500]}\n"
    user_prompt += "\nGenerate the matplotlib Python code:"

    messages = [
        {"role": "system", "content": MATPLOTLIB_SYSTEM},
        {"role": "user",   "content": user_prompt},
    ]

    try:
        result = route_completion(messages, max_tokens=600, request_type="code")
        code   = result.get("text", "").strip()
        code   = code.replace("```python", "").replace("```", "").strip()
        # Strip any non-code lines the LLM may include (timestamps, comments before imports)
        lines = code.split("\n")
        code_start = 0
        for i, line in enumerate(lines):
            stripped = line.strip()
            if stripped.startswith("import ") or stripped.startswith("from ") or stripped.startswith("#"):
                code_start = i
                break
        code = "\n".join(lines[code_start:])
        if not code or "plt" not in code:
            return {"ok": False, "error": "LLM returned empty or invalid code"}
    except Exception as e:
        return {"ok": False, "error": f"LLM error: {e}"}

    # Execute the generated code in a temp file
    return _run_matplotlib_code(code)


def _run_matplotlib_code(code: str) -> dict:
    """Execute matplotlib code and return base64-encoded PNG."""
    # Validate syntax before executing
    try:
        compile(code.replace("OUTPUT_PATH", '"placeholder"'), "<plot>", "exec")
    except SyntaxError as e:
        return {"ok": False, "error": f"Generated code has syntax error: {e}"}
    
    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            output_path = os.path.join(tmpdir, "plot.png")
            # Inject OUTPUT_PATH as a variable at the top of the script
            # (more robust than string substitution which breaks with quoted paths)
            preamble = f"OUTPUT_PATH = r\"{output_path}\"\n"
            # Remove any LLM-added quotes around OUTPUT_PATH
            code_clean = code.replace('"OUTPUT_PATH"', 'OUTPUT_PATH').replace("'OUTPUT_PATH'", 'OUTPUT_PATH')
            code_final = preamble + code_clean
            script_path = os.path.join(tmpdir, "plot_script.py")
            Path(script_path).write_text(code_final, encoding="utf-8")

            proc = subprocess.run(
                [sys.executable, script_path],
                capture_output=True, text=True, timeout=60,
                cwd=tmpdir,
            )
            if proc.returncode != 0:
                return {"ok": False, "error": proc.stderr[:400]}
            if not os.path.exists(output_path):
                return {"ok": False, "error": "Plot file not created"}

            with open(output_path, "rb") as f:
                b64 = base64.b64encode(f.read()).decode()
            return {"ok": True, "plot_b64": b64}
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "Plot generation timed out (>60s)"}
    except Exception as e:
        return {"ok": False, "error": str(e)}


# ── Safe Python code execution ────────────────────────────────────────────────

def run_python_safe(code: str, timeout: int = 10) -> dict:
    """
    Run student-submitted Python code in a subprocess sandbox.
    Returns { ok, output, error }
    """
    # Basic AST safety check
    try:
        tree = ast.parse(code)
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    if alias.name.split(".")[0] in BLOCKED_MODULES:
                        return {"ok": False, "error": f"Module '{alias.name}' is not allowed in sandbox"}
            if isinstance(node, ast.ImportFrom):
                if (node.module or "").split(".")[0] in BLOCKED_MODULES:
                    return {"ok": False, "error": f"Module '{node.module}' is not allowed in sandbox"}
    except SyntaxError as e:
        return {"ok": False, "error": f"Syntax error: {e}"}

    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            script = os.path.join(tmpdir, "student.py")
            Path(script).write_text(code, encoding="utf-8")
            proc = subprocess.run(
                [sys.executable, "-u", script],
                capture_output=True, text=True, timeout=timeout,
                cwd=tmpdir,
            )
            output = proc.stdout[:2000]
            err    = proc.stderr[:500] if proc.returncode != 0 else ""
            return {"ok": proc.returncode == 0, "output": output, "error": err}
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"Code timed out after {timeout}s"}
    except Exception as e:
        return {"ok": False, "error": str(e)}


# ── AutoGen async tool wrappers ───────────────────────────────────────────────
# Each function has full type annotations so FunctionTool auto-generates JSON schema.
# Return value is always a JSON string the LLM can read and reason about.

async def tool_generate_p5_sketch(
    concept: Annotated[str, "The concept or phenomenon to visualize (e.g. 'Newton's 2nd Law')"],
    subject: Annotated[str, "NCERT subject (e.g. 'Physics', 'Mathematics')"],
    context: Annotated[str, "Optional NCERT chapter context for richer sketch"] = "",
) -> str:
    """Generate a p5.js canvas sketch that visually animates the given concept."""
    result = await asyncio.to_thread(generate_p5_sketch, concept, subject, context)
    return json.dumps(result)


async def tool_generate_plot(
    concept: Annotated[str, "Concept or data to plot (e.g. 'projectile trajectory')"],
    subject: Annotated[str, "NCERT subject (e.g. 'Physics', 'Mathematics')"],
    context: Annotated[str, "Optional extra context"] = "",
) -> str:
    """Generate a matplotlib chart, execute it, and return a base64 PNG image."""
    result = await asyncio.to_thread(generate_plot, concept, subject, context)
    return json.dumps(result)


async def tool_run_python_code(
    code: Annotated[str, "Python code to execute in a sandboxed subprocess"],
    timeout: Annotated[int, "Maximum seconds to allow (default 10, max 30)"] = 10,
) -> str:
    """Run Python code safely in a subprocess sandbox. Returns stdout/stderr."""
    result = await asyncio.to_thread(run_python_safe, code, min(timeout, 30))
    return json.dumps(result)


async def tool_run_shell_command(
    command: Annotated[str, "Shell command to run (allowlisted: python, pip, echo, git, node, npm, etc.)"],
) -> str:
    """Run an allowlisted shell command and return stdout/stderr."""
    result = await asyncio.to_thread(run_shell, command)
    return json.dumps(result)


async def tool_write_temp_file(
    filename: Annotated[str, "Filename (basename only, no path traversal) to write"],
    content: Annotated[str, "Text content to write into the file"],
) -> str:
    """Write content to a sandboxed temp file. Returns the safe file path."""
    result = await asyncio.to_thread(write_file, filename, content)
    return json.dumps(result)


async def tool_search_github(
    query: Annotated[str, "Search query for GitHub repositories"],
    subject: Annotated[str, "NCERT subject for relevance boost (optional)"] = "",
) -> str:
    """Search GitHub for relevant open-source educational repos/simulations."""
    result = await asyncio.to_thread(search_github, query, subject)
    return json.dumps(result)


async def tool_spawn_skill_agent(
    skill: Annotated[str, "Skill domain: chemistry|biology|physics|math|history|geography|economics|mnemonics"],
    task: Annotated[str, "Specific task or question for the specialist agent"],
    context: Annotated[str, "Optional NCERT content context"] = "",
) -> str:
    """Spawn a specialist NCERT skill agent for a specific domain task."""
    result = await asyncio.to_thread(spawn_skill_agent, skill, task, "", context)
    return json.dumps(result)


async def tool_generate_diagram(
    concept: Annotated[str, "Concept to diagram (e.g. 'photosynthesis', 'water cycle')"],
    subject: Annotated[str, "NCERT subject"],
) -> str:
    """Generate an SVG diagram for a biological/scientific process or concept."""
    from agents.diagram_agent import generate_diagram
    result = await asyncio.to_thread(generate_diagram, concept, subject, "")
    return json.dumps(result)


async def tool_generate_manim_animation(
    concept: Annotated[str, "Math or physics concept to animate with Manim"],
    subject: Annotated[str, "NCERT subject (Mathematics or Physics)"],
) -> str:
    """Generate a Manim mathematical animation video (MP4/GIF) for the concept."""
    from engine.manim_worker import render_animation
    result = await asyncio.to_thread(render_animation, concept, subject, "", quality="l")
    return json.dumps(result)


# ── OpenClawAutoGenAgent — proper AutoGen AssistantAgent integration ───────────

class OpenClawAutoGenAgent:
    """
    Wraps all OpenClaw tools as AutoGen FunctionTools and creates a proper
    autogen_agentchat AssistantAgent backed by Ollama's OpenAI-compatible API.

    Architecture (from microsoft/autogen 0.7.x source):
      - OpenAIChatCompletionClient → Ollama /v1/chat/completions (supports tool calling)
      - FunctionTool wraps each async tool fn → auto-generates JSON schema from type hints
      - AssistantAgent handles the tool-call loop (up to max_tool_iterations=5)
      - reflect_on_tool_use=True: after tool execution, LLM generates a final summary

    Usage:
        agent = OpenClawAutoGenAgent()
        result = await agent.run("Create a p5.js animation of projectile motion", subject="Physics")
    """

    _SYSTEM_PROMPT = """You are OpenClaw, an intelligent NCERT teaching assistant with access to powerful tools.
Your job: help explain and visualize NCERT curriculum concepts for Indian students (Class 1–12).

Available tools:
- generate_p5_sketch: Interactive canvas animations (physics, math, chemistry)
- generate_plot: Matplotlib charts and graphs
- run_python_code: Execute Python code in a safe sandbox
- run_shell_command: Run safe shell commands
- write_temp_file: Write files to a sandboxed temp directory
- search_github: Find relevant open-source educational projects
- spawn_skill_agent: Delegate to specialist NCERT agents (chemistry, physics, math, etc.)
- generate_diagram: SVG diagrams for biological/scientific processes
- generate_manim_animation: Manim mathematical animations

Rules:
1. Always prefer visual tools (p5.js, plot, diagram) for explaining concepts
2. Use spawn_skill_agent for deep subject-specific questions
3. Keep explanations focused on NCERT syllabus
4. Return clear, educational responses
"""

    def __init__(self) -> None:
        self._agent = None  # lazy-initialised on first run()

    def _build_agent(self):
        """Build the AutoGen AssistantAgent (called lazily on first use)."""
        from autogen_agentchat.agents import AssistantAgent
        from autogen_ext.models.openai import OpenAIChatCompletionClient

        model_client = OpenAIChatCompletionClient(
            model=OPENCLAW_LLM,
            base_url=OLLAMA_V1_BASE,
            api_key="ollama",  # Ollama doesn't need a real key
            model_capabilities={
                "vision": False,
                "function_calling": True,
                "json_output": False,
            },
        )

        tools = [
            tool_generate_p5_sketch,
            tool_generate_plot,
            tool_run_python_code,
            tool_run_shell_command,
            tool_write_temp_file,
            tool_search_github,
            tool_spawn_skill_agent,
            tool_generate_diagram,
            tool_generate_manim_animation,
        ]

        self._agent = AssistantAgent(
            name="OpenClaw",
            model_client=model_client,
            tools=tools,
            system_message=self._SYSTEM_PROMPT,
            reflect_on_tool_use=True,   # LLM summarises tool results into a final answer
            max_tool_iterations=5,       # allow chained tool calls (e.g. search → run)
            description="EduVex OpenClaw: visualization + code execution agent for NCERT",
        )
        return self._agent

    async def run(self, task: str, subject: str = "", context: str = "") -> dict:
        """
        Run the AutoGen agent on a task. The LLM decides which tools to call.

        Returns:
            {"ok": bool, "response": str, "tool_calls": list[str], "model_used": str}
        """
        if self._agent is None:
            self._build_agent()

        full_task = task
        if subject:
            full_task = f"Subject: {subject}\nTask: {task}"
        if context:
            full_task += f"\nContext: {context[:600]}"

        tool_calls_made: list[str] = []

        try:
            result = await self._agent.run(task=full_task)
            # Extract final text response and list of tool names used
            final_text = ""
            for msg in result.messages:
                # ToolCallRequestEvent has tool_calls; last TextMessage/ToolCallSummary is final
                if hasattr(msg, "content") and isinstance(msg.content, str):
                    final_text = msg.content
                if hasattr(msg, "tool_calls"):
                    for tc in msg.tool_calls:
                        tool_calls_made.append(getattr(tc, "name", str(tc)))
            return {
                "ok":         True,
                "response":   final_text,
                "tool_calls": tool_calls_made,
                "model_used": OPENCLAW_LLM,
            }
        except Exception as e:
            return {"ok": False, "error": str(e), "tool_calls": tool_calls_made}


# Module-level singleton — created once, reused across requests
_openclaw_agent: Optional[OpenClawAutoGenAgent] = None


def get_openclaw_agent() -> OpenClawAutoGenAgent:
    """Return (or lazily create) the module-level OpenClawAutoGenAgent singleton."""
    global _openclaw_agent
    if _openclaw_agent is None:
        _openclaw_agent = OpenClawAutoGenAgent()
    return _openclaw_agent


async def run_agent(task: str, subject: str = "", context: str = "") -> dict:
    """
    Convenience async function: run OpenClaw agentic mode with the module singleton.
    Used by the /openclaw/agent FastAPI endpoint.
    """
    return await get_openclaw_agent().run(task, subject, context)


# ── Main dispatch ─────────────────────────────────────────────────────────────

def run(payload: dict) -> dict:
    """
    Main OpenClaw entry point.

    payload keys:
        action:  "p5" | "plot" | "run_python"
        concept: str  (for p5/plot)
        subject: str
        context: str  (optional RAG context)
        code:    str  (for run_python)
    """
    action  = payload.get("action", "")
    concept = payload.get("concept", "")
    subject = payload.get("subject", "")
    context = payload.get("context", "")
    code    = payload.get("code", "")

    if action == "p5":
        return generate_p5_sketch(concept, subject, context)
    elif action == "plot":
        return generate_plot(concept, subject, context)
    elif action == "run_python":
        return run_python_safe(code)
    elif action == "run_shell":
        return run_shell(payload.get("command", ""))
    elif action == "write_file":
        return write_file(payload.get("path", ""), payload.get("content", ""))
    elif action == "search_github":
        return search_github(concept or payload.get("query", ""), subject)
    elif action == "spawn_skill_agent":
        return spawn_skill_agent(
            skill=payload.get("skill", ""),
            task=payload.get("task", ""),
            subject=subject,
            context=context,
        )
    elif action == "generate_diagram":
        from agents.diagram_agent import generate_diagram
        return generate_diagram(concept, subject, context)
    elif action == "manim":
        from engine.manim_worker import render_animation
        quality = payload.get("quality", "l")
        return render_animation(concept, subject, context, quality=quality)
    else:
        return {"ok": False, "error": f"Unknown action: {action}"}


# ── Additional AutoGen Tools ─────────────────────────────────────────────────

# Shell commands are intentionally restricted to safe operations ONLY
ALLOWED_SHELL_COMMANDS = frozenset({
    "python", "pip", "echo", "dir", "ls", "cat", "type", "where", "which",
    "node", "npm", "git",
})


def run_shell(command: str, timeout: int = 15) -> dict:
    """
    Run a shell command (restricted allowlist).
    Returns { ok, stdout, stderr, returncode }
    """
    if not command.strip():
        return {"ok": False, "error": "Empty command"}

    # Check first word against allowlist
    first_word = command.strip().split()[0].lower().lstrip("./")
    if first_word not in ALLOWED_SHELL_COMMANDS:
        return {
            "ok":    False,
            "error": f"Command '{first_word}' not in allowlist. Allowed: {sorted(ALLOWED_SHELL_COMMANDS)}",
        }

    try:
        proc = subprocess.run(
            command,
            shell=True,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        return {
            "ok":         proc.returncode == 0,
            "stdout":     proc.stdout[:3000],
            "stderr":     proc.stderr[:1000],
            "returncode": proc.returncode,
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"Command timed out after {timeout}s"}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def write_file(path: str, content: str) -> dict:
    """
    Write content to a file (restricted to temp dir only).
    Returns { ok, path }
    """
    if not path or not content:
        return {"ok": False, "error": "path and content are required"}

    # Security: restrict to system temp dir
    try:
        safe_dir = Path(tempfile.gettempdir()) / "eduvex_claw"
        safe_dir.mkdir(parents=True, exist_ok=True)

        # Strip any directory traversal
        safe_name = Path(path).name
        final_path = safe_dir / safe_name
        final_path.write_text(content, encoding="utf-8")

        return {"ok": True, "path": str(final_path)}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def search_github(query: str, subject: str = "") -> dict:
    """
    Search GitHub for relevant code repos/snippets.
    Returns { ok, results: list[{ name, url, description, stars }] }
    """
    if not query:
        return {"ok": False, "error": "query is required"}

    try:
        import httpx
        # Build NCERT-aware query
        search_query = f"{query} NCERT {subject} education" if subject else f"{query} education python"
        params = {
            "q":        search_query,
            "sort":     "stars",
            "order":    "desc",
            "per_page": 5,
        }
        headers = {"Accept": "application/vnd.github.v3+json"}
        resp = httpx.get(
            "https://api.github.com/search/repositories",
            params=params,
            headers=headers,
            timeout=10.0,
        )
        if resp.status_code != 200:
            return {"ok": False, "error": f"GitHub API returned {resp.status_code}"}

        data    = resp.json()
        results = [
            {
                "name":        item["full_name"],
                "url":         item["html_url"],
                "description": item.get("description", "")[:120],
                "stars":       item.get("stargazers_count", 0),
                "language":    item.get("language", ""),
            }
            for item in data.get("items", [])
        ]
        return {"ok": True, "results": results, "total": data.get("total_count", 0)}

    except Exception as e:
        return {"ok": False, "error": str(e)}


# ── Skill Agent spawner ───────────────────────────────────────────────────────

SKILL_AGENTS: dict[str, str] = {
    "chemistry":    "You are ChemAgent, an expert in NCERT Chemistry (Classes 6-12). Focus on reactions, elements, compounds.",
    "biology":      "You are BioAgent, an expert in NCERT Biology (Classes 6-12). Focus on cells, systems, organisms.",
    "physics":      "You are PhysAgent, an expert in NCERT Physics (Classes 6-12). Focus on forces, energy, waves.",
    "math":         "You are MathAgent, an expert in NCERT Mathematics (Classes 6-12). Focus on problem-solving with steps.",
    "history":      "You are HistAgent, an expert in NCERT History (Classes 6-12). Focus on Indian and world history.",
    "geography":    "You are GeoAgent, an expert in NCERT Geography (Classes 6-12). Focus on maps, climate, regions.",
    "economics":    "You are EconAgent, an expert in NCERT Economics (Classes 9-12). Focus on markets, development.",
    "mnemonics":    "You are MnemoAgent. Create memorable mnemonics, acronyms, and memory tricks for students.",
}


def spawn_skill_agent(skill: str, task: str, subject: str = "", context: str = "") -> dict:
    """
    Spawn a specialist agent for a specific skill.
    Routes through llm_router so cloud/Servam/phi3 routing applies.
    skill: "chemistry" | "biology" | "physics" | "math" | "history" | "geography" | "economics" | "mnemonics"
    Returns { ok, response, skill }
    """
    if not skill or not task:
        return {"ok": False, "error": "skill and task are required"}

    skill_key  = skill.lower()

    # Try the rich skill_agents.py class first (Chem/Bio/Physics/History/Math etc.)
    try:
        from agents.skill_agents import get_skill_agent
        agent = get_skill_agent(skill_key)
        if agent:
            step = {"content": task, "type": "explain"}
            enriched = agent.enrich_step(step, class_num=9)
            note = enriched.get("skill_note", "")
            if note:
                return {"ok": True, "response": note, "skill": skill_key, "source": "skill_class"}
    except Exception as e:
        print(f"[OpenClaw] skill_agents error: {e}", flush=True)

    # Fallback: route through llm_router with subject-specific system prompt
    system_msg = SKILL_AGENTS.get(
        skill_key,
        f"You are a specialist NCERT tutor for {skill}. Answer clearly and concisely."
    )

    user_msg = f"Task: {task}\n"
    if context:
        user_msg += f"Context: {context[:600]}\n"
    user_msg += "\nProvide your expert response:"

    try:
        from llm_router import route_completion
        result = route_completion(
            messages=[
                {"role": "system", "content": system_msg},
                {"role": "user",   "content": user_msg},
            ],
            max_tokens=600,
            request_type="explanation",
        )
        text = result.get("text", "").strip()
        if text:
            return {"ok": True, "response": text, "skill": skill_key, "source": "llm_router"}
        return {"ok": False, "error": "Empty response from LLM"}
    except Exception as e:
        return {"ok": False, "error": str(e)}
