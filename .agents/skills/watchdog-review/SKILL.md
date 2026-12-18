---
name: watchdog-review
description: >-
  Launch a multi-model Identity Platform Login UI watchdog review swarm (Authentication, Authorization, Golang Runtime, Frontend & UX Security, OpenSpec & Commits) pinned to
  distinct subscription models and visible live on the Swarm Board (Alt+S).
  Use when the user asks for a watchdog review, multi-model audit, or pre-PR review.
---

# Multi-Model Watchdog Review Swarm (Identity Platform Login UI)

Run the Identity Platform Login UI watchdog roster in parallel using the `swarm` tool, with each read-only specialist pinned to a distinct model from your Antigravity subscription.

## Roster & Model Pinning

| Worker Name | Agent Spec | Watched Paths | Pinned Model |
| --- | --- | --- | --- |
| `auth-watchdog` | `.agents/agents/watchdog-auth.md` | `pkg/kratos/`, `pkg/oidc/`, `pkg/device/`, `internal/cookies/`, `internal/hydra/`, `internal/kratos/`, `internal/ory/` | `claude-opus-5-5-high` |
| `authz-watchdog` | `.agents/agents/watchdog-authz.md` | `pkg/tenants/`, `pkg/oidc/`, `internal/authorization/`, `internal/openfga/` | `gemini-4-carbon-high` |
| `go-runtime-watchdog` | `.agents/agents/watchdog-go-runtime.md` | `pkg/`, `internal/`, `cmd/`, `go.mod`, `go.sum` | `claude-sonnet-5-5-high` |
| `ui-watchdog` | `.agents/agents/watchdog-ui.md` | `ui/pages/`, `ui/components/`, `ui/api/`, `ui/context/`, `ui/util/` | `gemini-4-neon-high` |
| `governance-watchdog` | `.agents/agents/watchdog-governance.md` | `openspec/`, `.github/`, `rockcraft.yaml`, `AGENTS.md` | `gemini-4-hydrogen-high` |

## Procedure

1. **Identify scope**: Run `git status --short` and `git diff --name-only` (or `git diff origin/main...HEAD --name-only` when reviewing a branch/PR).
2. **Select relevant watchdogs**: Spawn only the watchdogs whose watched paths overlap the changed files (or all 5 if the user explicitly asks for a full-roster audit).
3. **Name the swarm**:
   ```text
   swarm{action:"title", title:"Identity Platform Login UI Watchdog review"}
   ```
4. **Spawn each selected watchdog** with `workspace:"inherit"` (read-only) and its pinned `model`:
   - In each worker's `brief`, instruct it to:
     1. Read its persona file (`.agents/agents/watchdog-<role>.md`) and `.omp/WATCHDOG.md`.
     2. Inspect the exact changed files and git diff (read-only — never edit files).
     3. Post `@coordinator [done]` with concrete `blocker` / `concern` / `nit` findings anchored to `file:symbol`, or `@coordinator [done] CLEAN` if compliant.
   - If a pinned model is unavailable or out of quota (check `swarm{action:"models"}`), switch that worker to an available sibling model with `swarm{action:"model", name:..., model:...}` and report the fallback to the user.
5. **Show the live board**: End the turn with the `open_board` value from `swarm` so the user can monitor all watchdogs live (`Alt+S` / `/swarm board`).
6. **Synthesize**: Once all watchdogs post `[done]`, deduplicate findings by `file:symbol`, group by severity (`blocker` > `concern` > `nit`), and present the consolidated verdict.
