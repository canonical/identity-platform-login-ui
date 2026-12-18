#!/usr/bin/env python3
"""Stop hook implementing OMP-style multi-model watchdogs for Antigravity CLI.

When the primary agent finishes a turn with workspace modifications:
1. Detects changed files via git.
2. Runs deterministic checks (openspec validate --all when openspec/ changed).
3. Dispatches only the path-relevant read-only watchdog agents in parallel,
   each pinned to its own subscription model via `agy -p --model ... --agent ...`.
4. Blocks termination (`decision: "continue"`) only when a `blocker` or `concern`
   is found (matching OMP's `continueSeverity: concern`).

Set AGY_WATCHDOG_ENABLED=0 to temporarily bypass LLM watchdogs.
"""

import concurrent.futures
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

SCHEMA_PATH = Path(__file__).resolve().parent / "watchdog_schema.json"
MAX_DIFF_CHARS = 35000
WATCHDOG_TIMEOUT_SEC = 120

WATCHDOGS = [
    {
        "name": "watchdog-auth",
        "label": "Authentication",
        "model": "claude-opus-5-5-high",
        "prefixes": [
            "pkg/kratos/",
            "pkg/oidc/",
            "pkg/device/",
            "internal/cookies/",
            "internal/hydra/",
            "internal/kratos/",
            "internal/ory/"
        ]
    },
    {
        "name": "watchdog-authz",
        "label": "Authorization",
        "model": "gemini-4-carbon-high",
        "prefixes": [
            "pkg/tenants/",
            "pkg/oidc/",
            "internal/authorization/",
            "internal/openfga/"
        ]
    },
    {
        "name": "watchdog-go-runtime",
        "label": "Golang Runtime",
        "model": "claude-sonnet-5-5-high",
        "prefixes": [
            "pkg/",
            "internal/",
            "cmd/",
            "go.mod",
            "go.sum"
        ]
    },
    {
        "name": "watchdog-ui",
        "label": "Frontend & UX Security",
        "model": "gemini-4-neon-high",
        "prefixes": [
            "ui/pages/",
            "ui/components/",
            "ui/api/",
            "ui/context/",
            "ui/util/"
        ]
    },
    {
        "name": "watchdog-governance",
        "label": "OpenSpec & Commits",
        "model": "gemini-4-hydrogen-high",
        "prefixes": [
            "openspec/",
            ".github/",
            "rockcraft.yaml",
            "AGENTS.md"
        ]
    }
]

def emit(obj: dict) -> None:
    print(json.dumps(obj))
    sys.exit(0)


def run_git(cwd: str, args: list[str]) -> str:
    res = subprocess.run(
        ["git", *args],
        cwd=cwd,
        capture_output=True,
        text=True,
        timeout=10,
    )
    return res.stdout if res.returncode == 0 else ""


def get_changed_files(cwd: str) -> list[str]:
    status = run_git(cwd, ["status", "--porcelain"])
    files: list[str] = []
    for line in status.splitlines():
        if not line.strip():
            continue
        path = line[3:].strip()
        if " -> " in path:
            path = path.split(" -> ", 1)[1].strip()
        path = path.strip('"')
        if path:
            files.append(path)
    return sorted(set(files))


def get_workspace_diff(cwd: str, files: list[str]) -> str:
    parts: list[str] = []
    unstaged = run_git(cwd, ["diff", "--", *files]) if files else ""
    staged = run_git(cwd, ["diff", "--cached", "--", *files]) if files else ""
    if staged:
        parts.append("=== STAGED DIFF ===\n" + staged)
    if unstaged:
        parts.append("=== UNSTAGED DIFF ===\n" + unstaged)
    # Include brief content for untracked files in watched scopes
    untracked = run_git(cwd, ["ls-files", "--others", "--exclude-standard"])
    for ufile in untracked.splitlines():
        ufile = ufile.strip()
        if ufile not in files:
            continue
        full = Path(cwd) / ufile
        if full.is_file() and full.stat().st_size <= 20000:
            try:
                content = full.read_text(encoding="utf-8", errors="replace")
                parts.append(f"=== NEW FILE: {ufile} ===\n{content}")
            except OSError:
                pass
    diff_text = "\n\n".join(parts)
    if len(diff_text) > MAX_DIFF_CHARS:
        diff_text = diff_text[:MAX_DIFF_CHARS] + "\n... [diff truncated; inspect files with read_file] ..."
    return diff_text


def state_file(payload: dict) -> Path | None:
    artifact_dir = payload.get("artifactDirectoryPath")
    conv_id = payload.get("conversationId") or "default"
    if not artifact_dir:
        return None
    scratch = Path(artifact_dir) / "scratch"
    scratch.mkdir(parents=True, exist_ok=True)
    return scratch / f".watchdog_last_hash_{conv_id}.txt"


def matches_watchdog(files: list[str], prefixes: tuple[str, ...]) -> list[str]:
    matched = []
    for f in files:
        if any(f == p or f.startswith(p) for p in prefixes):
            matched.append(f)
    return matched


def run_trivy_advisory(cwd: str) -> str | None:
    """Run trivy Go vulnerability scan as a non-blocking advisory check."""
    trivy_bin = shutil.which("trivy")
    if not trivy_bin:
        local_trivy = Path.home() / ".local" / "bin" / "trivy"
        if local_trivy.is_file() and os.access(local_trivy, os.X_OK):
            trivy_bin = str(local_trivy)
    if not trivy_bin or not (Path(cwd) / "go.mod").is_file():
        return None
    try:
        res = subprocess.run(
            [trivy_bin, "fs", "--scanners", "vuln", "--severity", "HIGH,CRITICAL", "--exit-code", "1", "."],
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=45,
        )
    except Exception:
        return None
    if res.returncode != 0:
        return (
            "HIGH/CRITICAL vulnerabilities found in Go dependencies. "
            "Run `trivy fs --scanners vuln --severity HIGH,CRITICAL .` for details."
        )
    return None


def run_openspec_validate(cwd: str) -> dict | None:
    if not shutil.which("openspec"):
        return None
    res = subprocess.run(
        ["openspec", "validate", "--all"],
        cwd=cwd,
        capture_output=True,
        text=True,
        timeout=30,
    )
    if res.returncode != 0:
        msg = (res.stderr or res.stdout).strip()[:800]
        return {
            "watchdog": "OpenSpec & Governance (deterministic)",
            "severity": "blocker",
            "file": "openspec/",
            "symbol": "openspec validate --all",
            "summary": f"`openspec validate --all` failed:\n{msg}",
        }
    return None


def extract_verdict_payload(outer: object) -> dict | None:
    """Extract the structured verdict JSON from `agy -p --output-format json` output."""
    if not isinstance(outer, dict):
        return None
    if "verdict" in outer:
        return outer
    for key in ("response", "result", "text", "output"):
        val = outer.get(key)
        if isinstance(val, dict) and "verdict" in val:
            return val
        if not isinstance(val, str) or not val.strip():
            continue
        # 1. Try direct JSON parse
        try:
            parsed = json.loads(val)
            if isinstance(parsed, dict) and "verdict" in parsed:
                return parsed
        except json.JSONDecodeError:
            pass
        # 2. Extract JSON from markdown fenced blocks (prefer last valid block)
        fenced = re.findall(r"```(?:json)?\s*(\{.*?\})\s*```", val, flags=re.DOTALL)
        for block in reversed(fenced):
            try:
                parsed = json.loads(block)
                if isinstance(parsed, dict) and "verdict" in parsed:
                    return parsed
            except json.JSONDecodeError:
                continue
    return None


def invoke_watchdog(wd: dict, cwd: str, matched_files: list[str], diff_text: str) -> list[dict]:
    prompt = (
        f"Audit the following workspace changes strictly according to your {wd['label']} Watchdog "
        "instructions. Verify claims against live files if needed. "
        "Emit ONLY a single raw JSON object (no markdown fences) matching the schema, "
        "with verdict 'clean' and empty findings when compliant.\n\n"
        f"Changed files in your scope:\n- " + "\n- ".join(matched_files) + "\n\n"
        f"{diff_text}"
    )
    env = os.environ.copy()
    env["AGY_WATCHDOG_CHILD"] = "1"
    cmd = [
        "agy",
        "--model",
        wd["model"],
        "--agent",
        wd["name"],
        "--output-format",
        "json",
        "--json-schema",
        str(SCHEMA_PATH),
        "--print-timeout",
        f"{WATCHDOG_TIMEOUT_SEC}s",
        "-p",
        prompt,
    ]
    try:
        res = subprocess.run(
            cmd,
            cwd=cwd,
            env=env,
            capture_output=True,
            text=True,
            timeout=WATCHDOG_TIMEOUT_SEC + 15,
        )
    except Exception:
        return []

    if res.returncode != 0 or not res.stdout.strip():
        return []

    try:
        outer = json.loads(res.stdout)
    except json.JSONDecodeError:
        return []

    data = extract_verdict_payload(outer)
    if not isinstance(data, dict) or data.get("verdict") != "findings":
        return []

    actionable: list[dict] = []
    for item in data.get("findings") or []:
        if not isinstance(item, dict):
            continue
        sev = str(item.get("severity", "")).lower()
        if sev in ("blocker", "concern"):
            actionable.append(
                {
                    "watchdog": f"{wd['label']} ({wd['model']})",
                    "severity": sev,
                    "file": item.get("file", ""),
                    "symbol": item.get("symbol", ""),
                    "summary": item.get("summary", ""),
                }
            )
    return actionable


def main() -> None:
    if os.environ.get("AGY_WATCHDOG_CHILD") == "1":
        emit({})
    if os.environ.get("AGY_WATCHDOG_ENABLED", "1") == "0":
        emit({})

    try:
        payload = json.load(sys.stdin)
    except Exception:
        emit({})

    if payload.get("continuationActive"):
        emit({})

    term_reason = payload.get("terminationReason")
    if term_reason not in (None, "", "NO_TOOL_CALL"):
        emit({})

    cwd = payload.get("cwd") or os.getcwd()
    files = get_changed_files(cwd)
    if not files:
        emit({})

    # Route changed files to relevant watchdogs
    to_run: list[tuple[dict, list[str]]] = []
    for wd in WATCHDOGS:
        matched = matches_watchdog(files, wd["prefixes"])
        if matched:
            to_run.append((wd, matched))

    if not to_run:
        emit({})

    diff_text = get_workspace_diff(cwd, files)
    head_sha = run_git(cwd, ["rev-parse", "HEAD"]).strip()
    digest = hashlib.sha256(f"{head_sha}\n{','.join(files)}\n{diff_text}".encode()).hexdigest()

    sf = state_file(payload)
    if sf and sf.exists() and sf.read_text().strip() == digest:
        emit({})

    findings: list[dict] = []
    advisories: list[str] = []

    if any(f.startswith("openspec/") for f in files):
        os_err = run_openspec_validate(cwd)
        if os_err:
            findings.append(os_err)

    if any(f in ("go.mod", "go.sum") for f in files):
        trivy_note = run_trivy_advisory(cwd)
        if trivy_note:
            advisories.append(f"- [ADVISORY] (Dependency CVE Scan / trivy) `go.mod`: {trivy_note}")

    if shutil.which("agy"):
        with concurrent.futures.ThreadPoolExecutor(max_workers=len(to_run)) as pool:
            futures = [
                pool.submit(invoke_watchdog, wd, cwd, matched, diff_text)
                for wd, matched in to_run
            ]
            for fut in concurrent.futures.as_completed(futures):
                try:
                    findings.extend(fut.result())
                except Exception:
                    pass

    if sf:
        try:
            sf.write_text(digest)
        except OSError:
            pass

    if findings:
        lines = ["Watchdog review flagged actionable issues before stopping:"]
        for f in findings:
            loc = f"{f['file']}:{f['symbol']}" if f["symbol"] else f["file"]
            lines.append(f"- [{f['severity'].upper()}] ({f['watchdog']}) `{loc}`: {f['summary']}")
        if advisories:
            lines.append("\nAdvisories (non-blocking):")
            lines.extend(advisories)
        emit({"decision": "continue", "reason": "\n".join(lines)})

    if advisories:
        print("\n".join(advisories), file=sys.stderr)

    emit({})


if __name__ == "__main__":
    main()
