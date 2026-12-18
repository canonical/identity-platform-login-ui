---
name: watchdog-auth
description: >-
  Run a focused read-only Authentication Watchdog audit on Identity Platform Login UI
  changes. Use when auditing `pkg/kratos/`, `pkg/oidc/`, `pkg/device/`, `internal/cookies/`, `internal/hydra/`, `internal/kratos/`, `internal/ory/`.
---

# Identity Platform Login UI — Authentication Watchdog Skill

1. Load the canonical audit checklist from [watchdog-auth.md](../../agents/watchdog-auth.md) and `.omp/WATCHDOG.md`.
2. Inspect the current diff (`git diff` / `git diff origin/main...HEAD`) across `pkg/kratos/`, `pkg/oidc/`, `pkg/device/`, `internal/cookies/`, `internal/hydra/`, `internal/kratos/`, `internal/ory/`.
3. Either run the audit via `invoke_subagent` with `TypeName: "watchdog-auth"` (read-only, `Model: "pro"`), or via `swarm` pinned to `claude-opus-5-5-high` when a swarm is active.
4. Return findings grouped by `blocker` / `concern` / `nit` anchored to exact `file:symbol` paths, or `CLEAN` when compliant.
