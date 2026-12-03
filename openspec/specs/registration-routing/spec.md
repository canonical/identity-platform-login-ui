# registration-routing Specification

## Purpose

"Create account" normally ends with a portal password and a personal tenant. For an address that a tenant admits through its company sign-in, this is the wrong account. Such an account has a password that the tenant does not accept, and whoever types the address first creates it. So the extension sends such an address to the company sign-in of the tenant, and Kratos registers the account from that sign-in.

## Requirements
### Requirement: Determining tenants that admit a registration
Before Kratos handles `POST /api/kratos/self-service/registration` with `traits.email` (nested or flat, per `company-sign-in`), the extension SHALL call `ListSignInTenants`, keep auto-join candidates and pending invitations, and call `GetSignInContext` (`tenant_id`, `email`) for each. A tenant admits a non-member by auto-join, or by pending invitation when no account holds the address and enforcement is `required`. If no tenant admits, the hook MUST NOT answer.

#### Scenario: Ordinary address
- **WHEN** no tenant invited the address and no auto-join admits it
- **THEN** the registration goes on as before, with a password or a public provider

#### Scenario: Invited to a tenant that does not require company sign-in
- **WHEN** the only pending invitation is to a tenant with enforcement `off` or `optional`
- **THEN** the registration goes on as before

### Requirement: Fail closed on tenant service errors during registration
If `ListSignInTenants` or any tenant's `GetSignInContext` fails (outage or any other error), the hook MUST answer `503` with a plain message that creating an account is temporarily unavailable. It MUST NOT pass the submission to Kratos and MUST NOT omit a failed tenant as non-admitting. Exception: if the look-up returns `INVALID_ARGUMENT` for a malformed address, the hook MUST NOT answer, so Kratos returns its validation error.

#### Scenario: The tenant service is down
- **WHEN** a user submits a registration while the Tenant Service cannot be reached
- **THEN** the answer is `503`
- **AND** the registration page shows that creating an account is temporarily unavailable
- **AND** no account is created

#### Scenario: The tenant service fails for one tenant
- **WHEN** the look-up lists a tenant as an auto-join candidate
- **AND** the sign-in context of the tenant ends in an error that is not an outage
- **THEN** the answer is `503`
- **AND** the submission does not reach Kratos as a password registration

#### Scenario: Malformed address
- **WHEN** the submission carries an email trait that is not an address
- **THEN** the submission goes on to Kratos
- **AND** the registration page shows the validation message of Kratos

### Requirement: Conflicting email traits in a registration submission
The extension MUST refuse with `400` a registration submission that carries the email trait both nested (`traits.email` object) and flat (`"traits.email"`) with different values, and MUST NOT pass it to Kratos. Otherwise the handler's `profile` method (reading flat) and other methods (reading nested) could register a different address than the extension checked.

#### Scenario: Two addresses in one submission
- **WHEN** the browser posts `{"method": "profile", "traits": {"email": "a@example.com"}, "traits.email": "b@example.com"}`
- **THEN** the response is `400`
- **AND** the extension does not pass the submission on to Kratos

### Requirement: Routing registration for one admitting tenant
With one admitting tenant, the extension SHALL answer the submission itself. It calls `ListOptions` (`503` `sso_unavailable` on failure; `403` `sso_not_applicable` if empty) and reads the registration flow; if it cannot, it starts no company sign-in and answers as handlers do. It SHALL create, without the Kratos session cookie, a login flow returning to the login page of the registration's login challenge or, with none, to `/api/v0/sso/complete?return_to=<return_to of the registration flow>`.

#### Scenario: No company sign-in applies
- **WHEN** the admitting tenant has no company sign-in for the address
- **THEN** the response is `403` `sso_not_applicable`
- **AND** the extension offers no password registration in its place

### Requirement: Starting single or multiple company sign-in options
On the login flow created for one admitting tenant, the number of company sign-ins SHALL decide the next step:

- One: start an attempt with the join mark and answer `200` with `redirect_to`, `redirect_label`, and `continue_with` entry `redirect_browser_to`; the registration page shows "Redirecting to <label>…".
- Several: store the login flow, tenant, address, and `return_to` in the registration cookie and open that flow's login page, showing only the tenant's company sign-ins.

#### Scenario: Address in an auto-join domain
- **WHEN** a user with no account submits an address that the auto-join of one tenant admits
- **AND** the tenant has one company sign-in
- **THEN** the extension sends the browser to that company sign-in
- **AND** the extension does not submit the registration to Kratos

#### Scenario: Tenant offers several company sign-ins
- **WHEN** an admitting tenant has several company sign-in options for the address
- **THEN** the extension stores the login flow, tenant, address, and `return_to` in the registration cookie
- **AND** the browser opens the login page of that flow, showing only the tenant's company sign-ins

### Requirement: Choosing among several admitting tenants
With several admitting tenants, the login page of a login flow created as for one admitting tenant SHALL first list only those tenants. A tenant pick MUST name a tenant that still admits the address, or the extension MUST answer `403` "tenant not allowed". If no tenant admits the address when the page is laid out, the flow SHALL instead carry error `1990004` "No tenant accepts this address any more. Start creating your account again."

#### Scenario: The tenants stopped admitting the address
- **WHEN** the login page of a registration that several tenants admitted is laid out
- **AND** no tenant admits the address any more
- **THEN** the page shows "No tenant accepts this address any more. Start creating your account again."
- **AND** the page lists no tenant

#### Scenario: Picked tenant no longer admits the address
- **WHEN** the user picks a tenant that no longer admits the address
- **THEN** the response is `403` "tenant not allowed"

### Requirement: Account creation and membership timing for routed registrations
The extension MUST NOT ask the user for a password. Kratos registers the account when the company sign-in returns, and Login UI SHALL create the membership once the sign-in passes the tenant's checks (`tenant-join-at-sign-in`): at the Hydra login accept if the registration had a login challenge, or at `/api/v0/sso/complete` otherwise.

#### Scenario: Registration started from an app
- **WHEN** the registration flow belongs to a Hydra login request
- **THEN** the company sign-in returns to the login page of that request
- **AND** the checks run, the account joins the tenant, and Login UI accepts the login for it
