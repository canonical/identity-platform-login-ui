---
name: watchdog-go-runtime
description: >-
  Run a focused read-only Golang Runtime Watchdog audit on Identity Platform Login UI
  changes. Use when auditing `pkg/`, `internal/`, `cmd/`, `go.mod`, `go.sum`.
---

# Identity Platform Login UI — Golang Runtime Watchdog Skill

1. Load the canonical audit checklist from [watchdog-go-runtime.md](../../agents/watchdog-go-runtime.md) and `.omp/WATCHDOG.md`.
2. Inspect the current diff (`git diff` / `git diff origin/main...HEAD`) across `pkg/`, `internal/`, `cmd/`, `go.mod`, `go.sum`.
3. Either run the audit via `invoke_subagent` with `TypeName: "watchdog-go-runtime"` (read-only, `Model: "pro"`), or via `swarm` pinned to `claude-sonnet-5-5-high` when a swarm is active.
4. Return findings grouped by `blocker` / `concern` / `nit` anchored to exact `file:symbol` paths, or `CLEAN` when compliant.
