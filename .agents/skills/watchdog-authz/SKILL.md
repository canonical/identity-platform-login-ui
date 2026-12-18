---
name: watchdog-authz
description: >-
  Run a focused read-only Authorization Watchdog audit on Identity Platform Login UI
  changes. Use when auditing `pkg/tenants/`, `pkg/oidc/`, `internal/authorization/`, `internal/openfga/`.
---

# Identity Platform Login UI — Authorization Watchdog Skill

1. Load the canonical audit checklist from [watchdog-authz.md](../../agents/watchdog-authz.md) and `.omp/WATCHDOG.md`.
2. Inspect the current diff (`git diff` / `git diff origin/main...HEAD`) across `pkg/tenants/`, `pkg/oidc/`, `internal/authorization/`, `internal/openfga/`.
3. Either run the audit via `invoke_subagent` with `TypeName: "watchdog-authz"` (read-only, `Model: "pro"`), or via `swarm` pinned to `gemini-4-carbon-high` when a swarm is active.
4. Return findings grouped by `blocker` / `concern` / `nit` anchored to exact `file:symbol` paths, or `CLEAN` when compliant.
