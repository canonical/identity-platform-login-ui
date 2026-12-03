# byosso-disabled Specification

## Purpose

Most deployments will run this code with the extension off. For those deployments, this change must make no difference. The frontend is one bundle for every deployment, so what the frontend gained must stay out of sight there. This spec states both guarantees. A difference that a user of such a deployment can notice is a defect, unless it is the one named here.
## Requirements
### Requirement: Backend handlers and routes are unchanged with the flag off
With `BYOSSO_ENABLED` false, backend handlers and routes SHALL behave as before this change:

- `pkg/kratos` and `pkg/extra` run with the extension that does nothing; no hook answers a request or changes a flow, and handler tenant selection with Hydra's `skip` decides the login page with a session.
- `GET /api/v0/sso/complete` is not registered.
- The Kratos service is not decorated; the handlers use the second factor policy of `MFA_ENABLED`.
- Hydra login accept and consent are unchanged.

#### Scenario: Sign-in to an app with the flag off
- **WHEN** a user signs in to an app on a deployment with multi-tenancy and `BYOSSO_ENABLED=false`
- **THEN** every request and response of the backend is what it was before this change

### Requirement: Backend gRPC channels and tenant lookups are unchanged with the flag off
With `BYOSSO_ENABLED` false, backend service calls SHALL remain unchanged:

- Every tenant lookup uses `LookupTenants` (no invitations or auto-join candidates); session tenant lookups use identity id and mark no invitations.
- The tenant gRPC channel uses the prior options (no retry policy, default reconnect backoff; dial helper moved to `internal/grpc`).
- Login UI opens no SSO gRPC channel and does not validate extension settings.

#### Scenario: Startup and tenant lookup with the flag off
- **WHEN** Login UI starts with `BYOSSO_ENABLED=false` and looks up tenants for a session
- **THEN** no SSO gRPC channel is opened, extension settings are not validated, and `LookupTenants` is called by identity id with no retry policy

### Requirement: The frontend shows nothing of the feature with the flag off
Every UI element added for the feature SHALL appear only in answer to what the extension sends, and thus never with `BYOSSO_ENABLED` false:

- the tenant list and the invitation mark
- the company sign-in buttons and "Redirecting to …"
- errors shown in place, and the error page for a Kratos error that the extension passes on
- the "Company sign-ins" section

#### Scenario: Login page with the flag off
- **WHEN** a user opens the login page of a deployment with `BYOSSO_ENABLED=false`
- **THEN** the page shows no tenant list and no company sign-in button
- **AND** the page follows at once a redirect that the backend answers with, as before

#### Scenario: Connected accounts with the flag off
- **WHEN** a user opens the Connected accounts page of a deployment with `BYOSSO_ENABLED=false`
- **THEN** the page has no "Company sign-ins" section

### Requirement: Non-JSON 400 login responses go to the error page
For every deployment, a login page submission SHALL go to the error page when the backend answers with status `400` and a body that is not a JSON object, instead of throwing an exception.

#### Scenario: Login submission returns a non-JSON 400
- **WHEN** the backend answers a login page submission with status `400` and a body that is not a JSON object
- **THEN** the frontend goes to the error page instead of throwing an exception
