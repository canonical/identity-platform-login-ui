---
name: watchdog-ui
description: >-
  Run a focused read-only Frontend & UX Security Watchdog audit on Identity Platform Login UI
  changes. Use when auditing `ui/pages/`, `ui/components/`, `ui/api/`, `ui/context/`, `ui/util/`.
---

# Identity Platform Login UI — Frontend & UX Security Watchdog Skill

1. Load the canonical audit checklist from [watchdog-ui.md](../../agents/watchdog-ui.md) and `.omp/WATCHDOG.md`.
2. Inspect the current diff (`git diff` / `git diff origin/main...HEAD`) across `ui/pages/`, `ui/components/`, `ui/api/`, `ui/context/`, `ui/util/`.
3. Either run the audit via `invoke_subagent` with `TypeName: "watchdog-ui"` (read-only, `Model: "pro"`), or via `swarm` pinned to `gemini-4-neon-high` when a swarm is active.
4. Return findings grouped by `blocker` / `concern` / `nit` anchored to exact `file:symbol` paths, or `CLEAN` when compliant.
