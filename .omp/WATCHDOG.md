# .omp/WATCHDOG.md
# Shared advisor-only baseline for Identity Platform Login UI watchdogs

Review every transcript delta strictly against concrete evidence in the repository. Stay silent when a turn introduces no defect, boundary regression, or governance violation.

## Severity Bar
- `blocker`: OIDC/Kratos/Hydra login or consent bypass, open redirect, XSS/unsafe DOM injection in `ui/`, CSRF token bypass, cookie hardening downgrade, cross-tenant resolution bypass, secret/cookie leak, direct commit/push to `main`/`master`, or broken OpenSpec schema that will fail CI.
- `concern`: Unbounded request contexts (`context.Background()` in a request path), missing timeouts on Kratos/Hydra/OpenFGA/Tenant gRPC calls, new code paths without traces/logs/metrics, broken WebAuthn/backup-code error handling in `ui/`, OpenSpec `< 80%` ASD-STE100 (`AST-100`) compliance, or non-Conventional Commit message.
- `nit`: Minor clarity or idiomatic Go 1.26 / TypeScript cleanup when already touching the surrounding function.

## Cross-Cutting Login UI Traps
- Never edit generated protobuf (`*.pb.go`), `mockgen` files, or compiled `ui/dist/` build outputs by hand.
- Every change affecting externally observable behavior in `pkg/`, `internal/`, `ui/`, `rockcraft.yaml`, or `.github/workflows/` must stay aligned with `openspec/specs/`.
- Never log raw Kratos session cookies, Hydra login/consent challenges, CSRF tokens, or backup codes.
