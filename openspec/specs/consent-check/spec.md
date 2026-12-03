# consent-check Specification

## Purpose

Login UI runs the checks of the tenant where it accepts a Hydra login. These checks have no value if something else can accept a login. Kratos accepts a Hydra login request itself when it gets the login challenge. When multi-tenancy is on, Login UI never gives the challenge to Kratos. But a crafted browser request can give it. Such a login has no tenant and no MFA of the tenant. Every login goes through consent in Login UI as the last step, so Login UI stops there a login that it did not accept. Every login that the extension accepts names a tenant in its context. A login that anything else accepted names no tenant.

## Requirements
### Requirement: Consent is refused for a login Login UI did not accept
With the extension enabled, `GET /api/consent` SHALL check consent requests after the session and assurance-level checks and before accepting consent. It SHALL refuse a request in either of these cases:

- the subject is not the Kratos session's account (description: "this sign-in belongs to another account")
- the login context has no `tenant_id` (description: "this sign-in did not go through the portal's sign-in checks")

#### Scenario: Login accepted by Login UI
- **WHEN** the consent request has the subject of the session
- **AND** `context.tenant_id` is T
- **THEN** Login UI accepts the consent as before, with T as the tenant of the token

#### Scenario: Login accepted by Kratos from a crafted request
- **WHEN** the login context of the consent request has no `tenant_id`
- **THEN** Hydra gets a rejection with `login_required` and description "this sign-in did not go through the portal's sign-in checks"
- **AND** Login UI does not accept the consent

#### Scenario: Another account's login
- **WHEN** the subject of the consent request differs from the identity of the Kratos session
- **THEN** the extension rejects the consent with `login_required` and description "this sign-in belongs to another account"

### Requirement: Consent refusal goes through Hydra without external lookups
To refuse a consent request, the extension SHALL call Hydra's `RejectOAuth2ConsentRequest` with error `login_required` and the refusal description, and SHALL answer `{"redirect_to": <where Hydra sends the browser>}`. If the rejection fails, the answer MUST be `403` and Login UI MUST NOT accept the consent. The consent check MUST NOT call the tenant service or the SSO service and does not run the tenant's checks again; it only recognises a login that went through them.

#### Scenario: Rejection returns Hydra redirect without external lookups
- **WHEN** the extension refuses a consent request
- **THEN** it calls `RejectOAuth2ConsentRequest` with `login_required` and the refusal description and answers `{"redirect_to": <where Hydra sends the browser>}` so the app gets an OAuth2 error and no token
- **AND** it does not call the tenant service or the SSO service

#### Scenario: The rejection fails
- **WHEN** `RejectOAuth2ConsentRequest` fails
- **THEN** the response status is `403`
- **AND** `AcceptOAuth2ConsentRequest` is not called
