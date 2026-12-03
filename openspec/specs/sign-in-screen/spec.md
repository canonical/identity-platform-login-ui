# sign-in-screen Specification

## Purpose

The sign-ins that a user can use depend on the tenant. So the user chooses the tenant before the first factor, and the user sees only what that tenant accepts. What the browser picks from is a hint. The server checks every pick again.

## Requirements
### Requirement: Looking up tenants after the identifier step
After Kratos takes the identifier step of a login flow with a login challenge, the extension SHALL ask the Tenant Service via `ListSignInTenants` (`email`) for memberships, pending invitations, and tenants whose auto-join admits the address, and SHALL answer `POST /api/kratos/self-service/login/id-first` itself.

When another address is entered for the same login request, any prior tenant binding MUST be replaced.

#### Scenario: Another address for the same login request
- **WHEN** a tenant was bound to the login challenge for one address
- **AND** a user enters another address for the same login request
- **THEN** the extension does not keep the tenant of the first address
- **AND** the extension writes the binding again from the tenants of the second address
- **AND** the token that is issued for the second address names a tenant of that address

### Requirement: Routing by the number of available tenants
From `ListSignInTenants`, the extension SHALL route `POST /api/kratos/self-service/login/id-first` by count:

- **no tenant**: Bind "no tenant" to the login challenge in the state cookie; show Kratos's first factors.
- **one**: Bind the tenant and open the login page, unless it requires company sign-in and exactly one applies, then start that company sign-in directly.
- **several**: Bind nothing, set `tc` in the state cookie, and list only the tenants.

#### Scenario: One tenant that requires its only company sign-in
- **WHEN** the address has one tenant, its enforcement is `required` and one company sign-in applies
- **THEN** the response is `{"redirect_to": <where Kratos sends the browser>, "redirect_label": <label>}`
- **AND** the page shows "Redirecting to <label>…" before it leaves

#### Scenario: Several tenants
- **WHEN** the address has several tenants
- **THEN** the flow that the page renders has no first-factor node (groups `password`, `oidc`, `passkey`, `webauthn`, `code`, `identifier_first`)
- **AND** the flow has one submit node per tenant (group `tenant`, name `sso_tenant`, value the tenant id) in the Tenant Service's order
- **AND** the nodes are under "Choose a tenant to sign in to"

#### Scenario: No tenant for the address
- **WHEN** `ListSignInTenants` returns no tenant
- **THEN** the extension binds "no tenant" to the login challenge in the state cookie
- **AND** the login page shows the first factors that Kratos lists for the account

### Requirement: An unknown address keeps the answer of Kratos
When Kratos refuses the identifier step (message `4000037`), the extension MUST NOT reveal more than Kratos does about an address that nobody holds, checking accounts via Kratos admin `ListIdentities` (by credentials identifier):

- Tenant admits it (pending invitation or auto-join): offer the tenants as for an account, removing the refusal and identifier step.
- No tenant, no account: return the flow unchanged.
- No tenant, account exists: show the recovery prompt.

#### Scenario: Address with no account and no tenant
- **WHEN** Kratos refused the address, the look-up returns nothing and no account holds the address
- **THEN** the page shows the flow and the message of Kratos, unchanged

### Requirement: Building a chosen tenant's login flow
For a login challenge with a bound tenant, `GET /api/kratos/self-service/login/flows` SHALL call the Tenant Service's `GetSignInContext` (`tenant_id`, `email`) and, only when active bindings apply to the address, the SSO service's `ListOptions` (`connection_ids`).

By enforcement: `off` (including personal tenants or no active binding) shows Kratos first factors only; `optional` adds company sign-ins; `required` removes every Kratos first-factor node and shows company sign-ins only.

#### Scenario: Required, and no company sign-in applies
- **WHEN** the enforcement is `required` and no company sign-in is listed (for example because the address is outside the tenant's domains)
- **THEN** the response is `403` with error id `sso_not_applicable`
- **AND** the page shows "Company sign-in is not available for this address; contact your tenant's administrator"
- **AND** the page offers no password

### Requirement: Company sign-in and tenant switcher nodes
Each company sign-in button SHALL be a submit node of group `sso`, name `sso_connection`, value the connection id, labelled "Continue with <label>". When the user picked the tenant from several, the flow SHALL also show "Choose another tenant" (`sso_tenant_reset`).

The extension MUST treat a tenant as not chosen if the address is neither a member of the tenant nor admitted to it.

#### Scenario: Tenant picked from several with optional SSO
- **WHEN** a user picked a tenant from several and `optional` enforcement applies with one active company sign-in
- **THEN** the flow shows Kratos first factors, a `sso_connection` button labelled "Continue with <label>", and "Choose another tenant" (`sso_tenant_reset`)

### Requirement: Recovery prompt when no sign-in method remains
At a tenant that does not require company sign-in, or with no tenant, when the account is left nothing to sign in with, the flow SHALL carry info message `1990001` "You have no way to sign in with this account any more. Recover it to set a portal password." and a link "Recover your account" to `/ui/reset_email?return_to=<login page of the login challenge>`.

#### Scenario: Enforcement off, account with no password
- **WHEN** Kratos lists no first factor for the account
- **THEN** the page shows the recovery prompt and its link

### Requirement: Intercepting picks and posting only the pick field
The extension SHALL answer a submission to `POST /api/kratos/self-service/login` carrying `sso_tenant`, `sso_tenant_reset` or `sso_connection` itself, MUST NOT submit it to Kratos, and SHALL check it against the Tenant Service again.

The login page SHALL post a pick with only its own field and the CSRF token, leaving out what the user typed into the form.

#### Scenario: Posting a pick omits typed form fields
- **WHEN** the user clicks a tenant or company sign-in button on the login page
- **THEN** the page posts only the pick field and CSRF token to `POST /api/kratos/self-service/login`
- **AND** the extension answers without submitting to Kratos

### Requirement: Validating `sso_tenant` and `sso_tenant_reset`
For `sso_tenant`, the flow MUST have a login challenge (else `400`) and the address MUST be a member of or admitted to the tenant (else `403` "tenant not allowed"); the extension then binds the tenant or starts the tenant's only company sign-in, as for one tenant in "Routing by the number of available tenants".

For `sso_tenant_reset`, the extension SHALL remove the tenant binding and show the tenant list again.

#### Scenario: Tenant pick for an unadmitted tenant
- **WHEN** `sso_tenant` names a tenant that the address is neither a member of nor admitted to
- **THEN** the response is `403` "tenant not allowed"

#### Scenario: Resetting the chosen tenant
- **WHEN** the user submits `sso_tenant_reset`
- **THEN** the extension removes the tenant binding and shows the tenant list again

### Requirement: Validating `sso_connection` picks
For `sso_connection`, a tenant MUST be chosen for the flow. The connection MUST be one of the chosen tenant's active bindings applying to the address (else `403` "Provider not allowed").

Because the state cookie holding the chosen tenant lives `COOKIE_TTL`, a flow with a login challenge and address whose binding expired SHALL answer `{"redirect_to": <login page of the flow>}` to list tenants again. A flow bound to "no tenant" or without an address MUST answer `400`.

#### Scenario: A connection of another tenant
- **WHEN** `sso_connection` names a connection that is not an active, applying binding of the chosen tenant
- **THEN** the response is `403`
- **AND** the extension asks for no ticket

#### Scenario: The state cookie expired on the tenant's page
- **WHEN** a user clicks a company sign-in after the state cookie expired
- **THEN** the browser goes to the login page of the flow
- **AND** that page lists the tenants of the address again
