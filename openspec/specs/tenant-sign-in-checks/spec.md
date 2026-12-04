# tenant-sign-in-checks Specification

## Purpose

A Kratos session is not bound to a tenant. The tenant is chosen for each app sign-in (each Hydra login request). The tenant reaches the token of the app through the `tenant_id` of the login accept. So one session can go to several tenants, and each tenant has its own rules.

Login UI checks the session against the chosen tenant before every accept. Login UI asks only for what is missing.

## Requirements
### Requirement: Every Hydra login accept goes through the tenant's checks
With the extension enabled, Login UI SHALL accept a Hydra login request only at the end of `checkAndAccept` (`pkg/byosso/accept.go`). The procedure SHALL start from the login page with a session (`HandleSessionLogin`) and before every post-submission accept (`BeforeAcceptLogin`). Login UI SHALL answer a session with no identity with `401`.

#### Scenario: Session with no identity
- **WHEN** `checkAndAccept` runs for a session that has no identity
- **THEN** Login UI answers `401` and does not accept the login

### Requirement: Pre-decision checks run in order
`checkAndAccept` SHALL stop at the first answering step, running steps 1–5 before the decision:

1. Verify an unverified company-sign-in address.
2. Confirm a returning company sign-in with the SSO service (`company-sign-in`).
3. Read the Hydra login request and handle another user that Hydra remembers (`re-authentication`).
4. Resolve the tenant.
5. Call Tenant Service `GetSignInContext` (`tenant_id`, `identity_id`).

#### Scenario: Unverified company sign-in stops before Tenant Service
- **WHEN** a company-sign-in session has an unverified email
- **THEN** step 1 sends the user to verify the address and later steps do not run

### Requirement: Decision and post-decision steps run in order
After `GetSignInContext`, `checkAndAccept` SHALL continue in order and stop at the first answering step:

6. Take the sign-in decision.
7. If admitted but not a member and address is unverified, send the user to verify the address.
8. If admitted but not a member, join the tenant (`tenant-join-at-sign-in`).
9. Accept the Hydra login.

#### Scenario: A tenant id stored for a session
- **WHEN** `POST /api/v0/auth/tenant` stores a tenant that the account does not belong to
- **AND** the browser returns to the login page
- **THEN** step 6 refuses the sign-in
- **AND** Login UI never trusts the stored tenant on its own

### Requirement: Resolving the tenant for a session sign-in
The tenant SHALL be the one bound to the login challenge in the state cookie. If none is bound, the extension SHALL call `ListSignInTenants` with the session's `email` without asking for it again:

- One tenant: bind and use it.
- Several tenants: answer `{"error": {"id": "tenant_selection_required"}, "redirect_to": "/ui/select_tenant?login_challenge=…"}`.
- No tenant: use or create a personal tenant.

#### Scenario: The state cookie expired before the first factor was submitted
- **WHEN** a user submits a first factor for a login challenge whose tenant the state cookie no longer holds
- **AND** the address has one membership and one pending invitation
- **THEN** the answer sends the browser to `/ui/select_tenant`, which lists both
- **AND** the extension does not bind the membership on its own

### Requirement: Personal tenant fallback and company-sign-in restriction
When `ListSignInTenants` returns no tenant, the extension SHALL call `CreatePersonalTenant` with `identity_id` to get or create the personal tenant. If Tenant Service returns `HAS_TENANT` (a membership or pending invitation exists), the extension SHALL call `ListSignInTenants` again. For an account with no tenant and a session that includes a company sign-in, Login UI MUST NOT create a personal tenant or accept; it SHALL ask for a fresh first factor.

#### Scenario: Account with no tenant signs in with its password
- **WHEN** the look-up returns no tenant
- **THEN** the login is accepted with the personal tenant, after MFA is done
- **AND** Login UI creates the personal tenant if it did not exist

#### Scenario: Company sign-in with no tenant
- **WHEN** a session that includes a company sign-in has no tenant from `ListSignInTenants`
- **THEN** Login UI does not create a personal tenant and asks for a fresh first factor

### Requirement: Tenant listing and extension-owned tenant selection
`GET /api/v0/tenants` SHALL list a session's tenants by address via `ListSignInTenants` (configured on `pkg/tenants` by `pkg/web` with the extension) so invitations and auto-join candidates appear. After a submission, the handler MUST NOT select the tenant in place of the extension (`login-extension-hooks`), because the handler's resolver knows memberships only and would skip invited or auto-join tenants.

#### Scenario: Tenant list includes invitations and auto-join candidates
- **WHEN** the browser calls `GET /api/v0/tenants` with the extension enabled
- **THEN** Login UI lists tenants via `ListSignInTenants`, including memberships, pending invitations, and auto-join candidates

### Requirement: Decision inputs and company-sign-in provenance
The extension SHALL evaluate the decision rules 1–7 in order using the Tenant Service answer, the session, and session provenance. Provenance is the company sign-in connection the session came from, known only while the provenance cookie names this session. A session includes a company sign-in when any authentication method (first factor or account-linked) is `oidc` with provider `byo-sso`.

#### Scenario: Company-sign-in session at the tenant it was made for
- **WHEN** the provenance cookie names this session
- **AND** it names a connection that is an active, applying binding of the tenant
- **THEN** Login UI takes the first factor as it is
- **AND** Login UI makes no call to the SSO service

### Requirement: Membership and re-authentication decision rules (rules 1–2)
The extension SHALL apply rules 1–2 first:

1. Neither a member nor admitted by a pending invitation or auto-join: refuse with `403`, error id `tenant_not_a_member`, "this account is not a member of that tenant".
2. App requests re-authentication and the first factor was not made for this login request: require a fresh first factor.

#### Scenario: Account not admitted to tenant
- **WHEN** the account is neither a member nor admitted by a pending invitation or auto-join
- **THEN** Login UI refuses with `403`, error id `tenant_not_a_member`, and message "this account is not a member of that tenant"

### Requirement: Company sign-in, MFA, and accept decision rules (rules 3–7)
After rules 1–2, the extension SHALL apply rules 3–7 in order:

3. Company sign-in, unknown provenance, active binding applies to address: tenant company sign-in.
4. Company sign-in whose connection (known or not) is not an active binding that applies to the address: tenant company sign-in if `required`, else fresh first factor.
5. No company sign-in and `required` enforcement: tenant company sign-in.
6. Owes MFA (`tenant-mfa`): MFA.
7. Else: accept.

#### Scenario: Password session at a tenant that requires company sign-in
- **WHEN** Login UI checks a session from a password against a tenant with enforcement `required`
- **THEN** Login UI does not accept the login
- **AND** Login UI starts the company sign-in of the tenant

#### Scenario: Company-sign-in session at a tenant with enforcement off
- **WHEN** the enforcement of the tenant is `off`, or the tenant is a personal tenant
- **THEN** Login UI does not accept the login
- **AND** Login UI asks for a fresh first factor

#### Scenario: Company-sign-in session with no provenance
- **WHEN** the provenance cookie is missing, does not decrypt, or names another session
- **AND** the tenant has company sign-ins
- **THEN** the user goes through the company sign-in of the tenant again

### Requirement: Starting a company sign-in
Login UI SHALL start a **company sign-in** from the SSO service's `ListOptions` for the tenant: with one option, go straight to it; with several, start it on a login flow showing them. Login UI MUST create every flow of this requirement without the Kratos session cookie. If `ListOptions` is empty or unreadable:

- Non-required tenant: start a fresh first factor.
- Required tenant: answer `403` `sso_not_applicable` if empty, or `503` `sso_unavailable` if unreadable.

#### Scenario: Required tenant with no available SSO options
- **WHEN** a tenant with enforcement `required` needs a company sign-in and `ListOptions` returns an empty list
- **THEN** Login UI answers `403` with `sso_not_applicable`

### Requirement: Starting a fresh first factor
A **fresh first factor** SHALL create a new Kratos login flow without the Kratos session cookie (so Kratos issues a new session), returning to the login page of the login challenge. The flow SHALL bind the tenant and pre-submit the identifier step for the session's address so email is not asked again and the page shows the tenant's options. For a tenant requiring company sign-in, Login UI SHALL start a company sign-in instead.

#### Scenario: Session of another tenant's company sign-in at a tenant with enforcement optional
- **WHEN** the connection of the session is not a binding of the tenant
- **THEN** the browser lands on a login flow for the same address
- **AND** the flow shows the company sign-ins of that tenant and the first factors of the account

### Requirement: What the accept carries
Login UI SHALL use `pkg/kratos` `AcceptLoginRequest` unchanged: subject (identity id), `remember` (session lifetime), `amr` (session methods), `identity_provider_session_id` (session id), and `context: {"tenant_id": <tenant>}`, adding nothing and setting no `acr`. `context` MUST always name the chosen or personal tenant. After accept, Login UI SHALL clear the state and fresh cookies and answer `{"redirect_to": <where Hydra sends the browser>}`.

#### Scenario: Accepted login
- **WHEN** a session passes the checks of tenant T
- **THEN** the accept that Hydra receives has `context.tenant_id` T

### Requirement: The address of a company-sign-in session is verified first
Regardless of `VERIFICATION_ENABLED`, the extension MUST NOT proceed with a company-sign-in session while the account's email is verifiable and unverified. Instead, it SHALL in order:

1. Start a Kratos verification flow returning to the login page of the login challenge.
2. Submit the address to the flow so the code goes only to that address.
3. Answer `{"error": {"id": "verification_required"}, "redirect_to": "/ui/verification?flow=<id>"}`.

#### Scenario: Identity provider that says nothing about the address
- **WHEN** the session of an account that a company sign-in just registered returns with the address not verified
- **THEN** Login UI calls neither the Tenant Service nor the SSO service
- **AND** Login UI accepts no login
- **AND** Login UI sends the browser to enter the code

### Requirement: The address of an account is verified before it joins a tenant
Regardless of `VERIFICATION_ENABLED`, the extension MUST NOT call `JoinTenant` before an accept while the account's email is verifiable and unverified. Instead, it SHALL run the verification steps in "The address of a company-sign-in session is verified first". This applies to every first factor (password, public provider, or other) and runs after the decision. Existing members do not verify here.

#### Scenario: Invited address that a public provider did not confirm
- **WHEN** an account with a pending invitation to a tenant with enforcement `off` passes the checks with a public sign-in
- **AND** its address is not verified
- **THEN** Login UI does not call `JoinTenant`
- **AND** Login UI accepts no login
- **AND** Login UI sends the browser to enter the code
