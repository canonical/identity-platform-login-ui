## ADDED Requirements

### Requirement: The address of an account is verified before it joins a tenant
The extension MUST NOT call `JoinTenant` before an accept while both of these conditions are true:

- the email of the account is one of its verifiable addresses
- that email is not verified

In that case the extension SHALL send the user to verify the address, with the steps of "The address of a company-sign-in session is verified first". Tenants admit users by their address, and an account can hold an address that nobody verified. Examples are an account with a password, and an account from a public provider that does not confirm the address. So the rule applies to each first factor. It does not depend on `VERIFICATION_ENABLED`. The extension makes this check after the decision. So the user first gives what the tenant asks for.

A member does not verify the address here.

#### Scenario: Invited address that a public provider did not confirm
- **WHEN** an account with a pending invitation to a tenant with enforcement `off` passes the checks with a public sign-in
- **AND** its address is not verified
- **THEN** Login UI does not call `JoinTenant`
- **AND** Login UI accepts no login
- **AND** Login UI sends the browser to enter the code

## MODIFIED Requirements

### Requirement: Every Hydra login accept goes through the tenant's checks
With the extension enabled, Login UI SHALL accept a Hydra login request only at the end of one procedure (`checkAndAccept`, `pkg/byosso/accept.go`). The procedure starts from the login page with a session (`HandleSessionLogin`). It also starts from every accept that the handlers are about to make after a submission (`BeforeAcceptLogin`). Login UI answers a session with no identity with `401`.

The procedure stops at the first step that gives an answer. These are the steps in order:

1. If the session includes a company sign-in and its address is not verified, Login UI sends the user to verify the address.
2. If a company sign-in has just come back, Login UI confirms it with the SSO service (`company-sign-in`).
3. Login UI reads the Hydra login request, and it handles another user that Hydra remembers (`re-authentication`).
4. Login UI resolves the tenant.
5. Login UI asks the Tenant Service about the tenant and the account (`GetSignInContext` with `tenant_id` and `identity_id`).
6. Login UI takes the decision below.
7. If the account is admitted but is not a member, and its address is not verified, Login UI sends the user to verify the address.
8. If the account is admitted but is not a member, the account joins the tenant (`tenant-join-at-sign-in`).
9. Login UI accepts the login.

#### Scenario: A tenant id stored for a session
- **WHEN** `POST /api/v0/auth/tenant` stores a tenant that the account does not belong to
- **AND** the browser returns to the login page
- **THEN** step 6 refuses the sign-in
- **AND** Login UI never trusts the stored tenant on its own
