## MODIFIED Requirements

### Requirement: An admitted address goes to the company sign-in
With one admitting tenant, the extension SHALL answer the submission itself. It lists the company sign-ins of the tenant for the address (`ListOptions`). If the call fails, the answer is `503` `sso_unavailable`. If the list is empty, the answer is `403` `sso_not_applicable`.

The extension then reads the registration flow. If it cannot, it starts no company sign-in, and it answers as the handlers do for a flow that they cannot read.

The extension then creates a login flow without the Kratos session cookie. The flow returns to one of two places:

- the login page of the registration's login challenge
- if there is no login challenge, `/api/v0/sso/complete?return_to=<return_to of the registration flow>`

The number of company sign-ins decides what happens next:

- One company sign-in: The extension starts an attempt on that flow with the join mark. The answer is `200` with `redirect_to`, `redirect_label` and a `continue_with` entry `redirect_browser_to`. The registration page shows "Redirecting to <label>…".
- Several company sign-ins: The registration cookie records the login flow, the tenant, the address and the `return_to`. The browser goes to the login page of that flow. That page shows the company sign-ins of the tenant and nothing else.

With several admitting tenants, the login page of such a flow SHALL first list those tenants and nothing else. A pick MUST name a tenant that admits the address at that moment. Otherwise the answer is `403` "tenant not allowed".

Suppose none of the tenants admits the address any more when the page is laid out. Then the flow SHALL carry the error message `1990004` "No tenant accepts this address any more. Start creating your account again." in place of the list.

The extension never asks the user for a password. Kratos registers the account when the company sign-in returns. Login UI creates the membership once the sign-in passes the checks of the tenant (`tenant-join-at-sign-in`). The time depends on the registration:

- If the registration had a login challenge, Login UI creates the membership at the accept of the Hydra login.
- Otherwise, Login UI creates the membership at `/api/v0/sso/complete`.

#### Scenario: Address in an auto-join domain
- **WHEN** a user with no account submits an address that the auto-join of one tenant admits
- **AND** the tenant has one company sign-in
- **THEN** the extension sends the browser to that company sign-in
- **AND** the extension does not submit the registration to Kratos

#### Scenario: No company sign-in applies
- **WHEN** the admitting tenant has no company sign-in for the address
- **THEN** the response is `403` `sso_not_applicable`
- **AND** the extension offers no password registration in its place

#### Scenario: The tenants stopped admitting the address
- **WHEN** the login page of a registration that several tenants admitted is laid out
- **AND** no tenant admits the address any more
- **THEN** the page shows "No tenant accepts this address any more. Start creating your account again."
- **AND** the page lists no tenant

#### Scenario: Registration started from an app
- **WHEN** the registration flow belongs to a Hydra login request
- **THEN** the company sign-in returns to the login page of that request
- **AND** the checks run, the account joins the tenant, and Login UI accepts the login for it
