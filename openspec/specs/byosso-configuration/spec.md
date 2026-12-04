# byosso-configuration Specification

## Purpose

The extension is optional, and it is a security control. It is off by default and asks for nothing while it is off. When it is on, a deployment that is only half configured must not start. This is because a Login UI that starts without the extension serves a tenant that requires company sign-in with the portal password and no checks.

## Requirements
### Requirement: Extension enablement and SSO service settings
Login UI SHALL read these environment variables (`internal/config/specs.go`), all optional while `BYOSSO_ENABLED` is `false`:

- `BYOSSO_ENABLED` (`false`): switches on the extension and per-tenant MFA (`tenant-mfa`).
- `SSO_SERVICE_GRPC_ADDRESS` (empty): gRPC target of the SSO service.
- `SSO_SERVICE_GRPC_TIMEOUT` (`3s`): deadline of one call to the SSO service.
- `SSO_SERVICE_TLS_ENABLED` (`false`): TLS (1.2 or later) on the SSO channel.

#### Scenario: Defaults
- **WHEN** none of the variables is set
- **THEN** the extension is off and Login UI starts as before

### Requirement: Privileged session age, fixed provider id, and channel lifecycle
Login UI SHALL read `KRATOS_PRIVILEGED_SESSION_MAX_AGE` (default `1h`), the max session age allowed to remove a company sign-in; it MUST equal Kratos's `selfservice.flows.settings.privileged_session_max_age`. The Kratos provider id `byo-sso` is a constant and tenant calls use `TENANT_SERVICE_GRPC_TIMEOUT`. Login UI SHALL dial the SSO gRPC channel only when the extension is on and close it at shutdown.

#### Scenario: SSO channel lifecycle when enabled
- **WHEN** `BYOSSO_ENABLED=true` and Login UI starts and later shuts down
- **THEN** Login UI dials the SSO gRPC channel on startup and closes it at shutdown

### Requirement: Per-tenant MFA and Kratos prerequisites
Per-tenant MFA has no setting of its own. While `BYOSSO_ENABLED` is `true`, MFA per tenant (`tenant-mfa`) SHALL replace the platform-wide rule and `MFA_ENABLED` SHALL have no effect. With the extension on, Kratos MUST also run with `session.whoami.required_aal: aal1` (`tenant-mfa`; Login UI cannot check that), and `OIDC_WEBAUTHN_SEQUENCING_ENABLED` MUST be `false`.

#### Scenario: Platform-wide MFA setting ignored when enabled
- **WHEN** `BYOSSO_ENABLED=true` and `MFA_ENABLED=true`
- **THEN** each tenant's MFA policy governs sign-in instead of `MFA_ENABLED`

### Requirement: Startup refuses an incomplete configuration
`serve` SHALL return an error so the process exits in each of these cases:

- `BYOSSO_ENABLED` is true and `MULTI_TENANCY_ENABLED` is not true.
- `BYOSSO_ENABLED` is true and `SSO_SERVICE_GRPC_ADDRESS` is empty.
- `BYOSSO_ENABLED` and `OIDC_WEBAUTHN_SEQUENCING_ENABLED` are both true.

The last case conflicts because `OIDC_WEBAUTHN_SEQUENCING_ENABLED` asks every external sign-in for a WebAuthn key, whereas the extension lets each tenant decide MFA.

#### Scenario: Enabled without the SSO service
- **WHEN** `BYOSSO_ENABLED=true` and `SSO_SERVICE_GRPC_ADDRESS` is unset
- **THEN** the process exits with "cannot enable BYO-SSO without SSO_SERVICE_GRPC_ADDRESS"

#### Scenario: Enabled together with OIDC-WebAuthn sequencing
- **WHEN** `BYOSSO_ENABLED=true` and `OIDC_WEBAUTHN_SEQUENCING_ENABLED=true`
- **THEN** the process exits with "cannot enable BYO-SSO with OIDC_WEBAUTHN_SEQUENCING_ENABLED"

### Requirement: A wiring fault stops the process
`web.NewRouter` SHALL return an error (and `serve` SHALL exit) when the extension is enabled and cannot be built:

- Multi-tenancy has no working tenant resolver.
- The tenant service or SSO service gRPC client is missing.
- `BASE_URL` does not parse.

`web.NewRouter` MUST NOT fall back to a router without the extension. Multi-tenancy alone keeps its existing fallback to a resolver that does nothing, with a warning, when its client is missing.

#### Scenario: Enabled, but the client of the tenant service was not built
- **WHEN** the router is built with the extension enabled and no client of the tenant service
- **THEN** `NewRouter` returns an error and no router
- **AND** the same options with the extension disabled build a router
