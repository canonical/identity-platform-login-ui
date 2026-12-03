# backend-resilience Specification

## Purpose

With the extension, a sign-in depends on 2 more services. When one of them is slow or down, the browser must get an answer. The answer must tell an outage ("try again in a moment") from a refusal ("you are not a member"). The outage must not weaken a rule. When Login UI cannot ask the SSO service, a tenant that requires company sign-in does not fall back to the password.

## Requirements
### Requirement: Every call has a deadline
Everything that the extension does for one browser request SHALL fit in 12 seconds. The write timeout of the server is 15 seconds. Within the 12 seconds, one call to the tenant service SHALL take at most `TENANT_SERVICE_GRPC_TIMEOUT` (default 5 s). One call to the SSO service SHALL take at most `SSO_SERVICE_GRPC_TIMEOUT` (default 3 s).

#### Scenario: A backend that does not answer
- **WHEN** the tenant service accepts a call and never answers
- **THEN** the call ends after its timeout
- **AND** the browser receives the outage answer below

### Requirement: Only repeatable calls are retried
The gRPC channels SHALL retry only `UNAVAILABLE`, up to 3 attempts in all (backoff 0.1 s to 1 s), and only these repeatable methods:

- Tenant service: `ListSignInTenants`, `GetSignInContext`, `JoinTenant`, `CreatePersonalTenant`, `LookupTenants`
- SSO service: `ListOptions`, `StartAttempt`, `VerifyAttempt`, `ListLinks`

The channels MUST NOT retry `DeleteLink` (after a lost reply, a retry reports a removed link as one that never existed) and MUST NOT retry any status other than `UNAVAILABLE`.

#### Scenario: Removing a link
- **WHEN** `DeleteLink` ends `UNAVAILABLE`
- **THEN** the channel does not repeat the call
- **AND** the settings submission answers `500`

### Requirement: gRPC channels reconnect quickly after a restart
The gRPC channels to the tenant and SSO services SHALL reconnect with a backoff from 0.2 s to at most 5 s so Login UI reaches a restarted service again within seconds.

#### Scenario: Service restarts after an outage
- **WHEN** a backend service restarts while its gRPC channel is disconnected
- **THEN** the channel reconnects with backoff capped at 5 s

### Requirement: Calls carry no token
Login UI SHALL call both services without credentials of its own. The services serve the RPCs that Login UI calls to the internal network without a token. Those RPCs are `LookupTenants` and `TenantSignInService` of the tenant service, and `SSOSignInService` of the SSO service. The channels do not need to be reachable from anywhere else.

#### Scenario: A call to the SSO service
- **WHEN** the extension calls `StartAttempt`
- **THEN** the call carries no `authorization` metadata

### Requirement: The tenant service is needed for every sign-in to an app
Login UI SHALL NOT accept a Hydra login without the tenant service's answer for the tenant and the account. A failed call to it gets `503`, error id `sso_unavailable`, unless refused or, after the email, the failure is left to the handler:

- On `UNAVAILABLE`, `DEADLINE_EXCEEDED`, or 12 s timeout: "signing in is temporarily unavailable; try again in a moment".
- On any other failure, or an answer that Login UI cannot interpret: "single sign-on is temporarily unavailable".

#### Scenario: Tenant service down after the email
- **WHEN** the lookup after the identifier step ends `UNAVAILABLE`
- **THEN** the response is `503`
- **AND** the login page shows "Signing in is temporarily unavailable; try again in a moment"

### Requirement: Tenant service refusals and unknown policy values
A tenant service refusal SHALL keep its own answer (`403` `tenant_not_a_member`, `403` `sso_not_applicable`). An enforcement or MFA policy value that is unspecified or unknown to this version MUST be treated as an error (`503`, `sso_unavailable`, "single sign-on is temporarily unavailable"); Login UI MUST NOT read it as `off` or `none`.

#### Scenario: Tenant service refuses the account at the tenant
- **WHEN** the tenant service refuses the account at the tenant
- **THEN** the response is `403` `tenant_not_a_member`, not `503`

#### Scenario: A policy value from a newer tenant service
- **WHEN** the answer names an enforcement value that this version does not know, or names none
- **THEN** the sign-in fails with `503`
- **AND** Login UI does not treat the tenant as a tenant with no enforcement

### Requirement: Tenant lookup failure after email, during tenant list, or on registration
After the email, only an outage gets the `503` `sso_unavailable` answer; other lookup failures stay with the handler. When a lookup fails while laying out the tenant list, the flow SHALL carry error message `1990002` "Your tenants could not be loaded. Try again in a moment." in place of the list and keep the account's Kratos first factors; the failure then appears at accept. On registration, any lookup failure SHALL answer `503` and nothing reaches Kratos (`registration-routing`).

#### Scenario: Tenant list lookup fails
- **WHEN** the tenant lookup fails while laying out the tenant list on the login flow
- **THEN** the flow carries message `1990002` "Your tenants could not be loaded. Try again in a moment." in place of the tenant list
- **AND** the account's Kratos first factors remain visible until the accept fails

#### Scenario: Tenant lookup fails on registration
- **WHEN** the tenant lookup fails during registration
- **THEN** Login UI answers `503` and forwards nothing to Kratos

### Requirement: An SSO service outage confines its effect to company sign-ins
When the extension cannot ask the SSO service, it SHALL confine the effect to company sign-ins:

- Tenants with enforcement `off`, personal tenants, and sessions with a provenance cookie need no call and are unaffected.
- A tenant with enforcement `optional`, the account-linking page and the refresh login show the other sign-ins with info message `1990003` "Company sign-in is unavailable right now. You can sign in another way.".
- Settings pages render without company sign-ins.

#### Scenario: SSO service down for a tenant with optional enforcement
- **WHEN** the extension cannot ask the SSO service for a tenant with enforcement `optional`
- **THEN** the page shows the other sign-ins with info message `1990003` "Company sign-in is unavailable right now. You can sign in another way."

#### Scenario: SSO service down for an unaffected flow
- **WHEN** the extension cannot ask the SSO service for a tenant with enforcement `off`, a personal tenant, or a session with a provenance cookie
- **THEN** Login UI makes no call to the SSO service
- **AND** the outage does not affect the request

### Requirement: An SSO service outage blocks required company sign-ins
When the extension cannot ask the SSO service at a tenant with enforcement `required`, or wherever the extension must start or confirm a company sign-in, the answer MUST be `503`, error id `sso_unavailable`, "single sign-on is temporarily unavailable". The extension MUST NOT offer the password instead.

#### Scenario: SSO service down, tenant that requires company sign-in
- **WHEN** a member of such a tenant enters their email
- **THEN** the login page shows "Single sign-on is temporarily unavailable" and offers no password

#### Scenario: SSO service down on the return
- **WHEN** `VerifyAttempt` fails for a session that just came back from a company sign-in
- **THEN** the response is `503`
- **AND** Login UI records no provenance and does not accept the login

### Requirement: Outages and refusals are shown on the login page
The login page SHALL keep the user on the page for an answer whose error id is `sso_unavailable`, `sso_not_applicable` or `tenant_not_a_member`. This applies whichever request produced the answer. The login page SHALL show the message of the answer as an error notification. When a pick fails for a reason that the page does not recognise, the page SHALL show "Something went wrong. Try again." and leave the buttons usable. Any other failure goes to the error page, as before.

#### Scenario: Not a member
- **WHEN** the checks refuse the account at the chosen tenant
- **THEN** the login page shows "This account is not a member of that tenant"

