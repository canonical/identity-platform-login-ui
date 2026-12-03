# company-sign-in Specification

## Purpose

Every company sign-in of every tenant goes through one Kratos OIDC provider, `byo-sso`. Login UI gets a ticket for one tenant, one address and one connection. From that ticket, the SSO service decides which identity provider the user meets. So only Login UI is allowed to submit that provider.

A Kratos session records only the provider. Thus Login UI must learn and remember which connection a session came from. Login UI learns the connection from the SSO service, which answers only for the browser that completed the sign-in.

## Requirements
### Requirement: Only Login UI submits the `byo-sso` provider
Login UI MUST remove `byo-sso` nodes (group `oidc`, value `byo-sso`) from every login, registration and settings flow it returns: `provider` submits on login or registration, and `link`/`unlink` submits on settings.

It MUST refuse browser submissions naming `byo-sso` (`provider=byo-sso` on login/registration; `link=byo-sso` or `unlink=byo-sso` on settings) with `403` "Provider not allowed", and MUST NOT pass them to Kratos.

#### Scenario: Crafted login submission
- **WHEN** the browser posts `{"method": "oidc", "provider": "byo-sso"}` to `POST /api/kratos/self-service/login`
- **THEN** the response is `403` "Provider not allowed"
- **AND** Login UI does not pass the submission on to Kratos

#### Scenario: Settings flow hides `byo-sso`
- **WHEN** a browser fetches a settings flow
- **THEN** the returned settings flow omits the `byo-sso` `link` and `unlink` submit nodes

#### Scenario: Settings submission refuses `byo-sso`
- **WHEN** a browser posts `link=byo-sso` or `unlink=byo-sso` to settings
- **THEN** the submission receives `403` "Provider not allowed" without reaching Kratos

### Requirement: Reading submission fields and rejecting case collisions
The extension MUST read a submission as the handler does: top-level fields of the leading JSON object match ignoring case (taking the later field on decode), while keys inside `traits` stay exact.

The extension MUST refuse with `400` any login, registration or settings submission with 2 top-level body or query fields equal ignoring case. Exact duplicates in a form body or query stay allowed, and it reads the first, as the handler does.

#### Scenario: The field in another case
- **WHEN** the browser posts `{"method": "oidc", "Provider": "byo-sso"}`
- **THEN** the response is `403`

#### Scenario: A field named twice
- **WHEN** the browser posts `{"provider": "google", "Provider": "byo-sso"}`
- **THEN** the response is `400`
- **AND** Login UI does not pass the submission on to Kratos

### Requirement: Starting a company sign-in
To start a company sign-in, Login UI SHALL do these steps in order:

1. Call `StartAttempt` (`tenant_id`, `email`, `connection_id`, `reauthenticate`). Answer `NOT_APPLICABLE` with `403` `sso_not_applicable`, and other failures with `503` `sso_unavailable`.
2. Submit the flow to Kratos.
3. Write the sign-in cookie; for a login challenge, bind the tenant to the login challenge in the state cookie and write the fresh cookie.
4. Expire the Kratos session cookie.
5. Return the redirect.

#### Scenario: Ticket refused
- **WHEN** `StartAttempt` answers `NOT_APPLICABLE` (for example for a connection that is not tested)
- **THEN** the response is `403` `sso_not_applicable`
- **AND** Login UI does not submit the provider
- **AND** Login UI writes no sign-in cookie

### Requirement: Submitting the company sign-in flow to Kratos
Login UI SHALL submit the flow to Kratos with method `oidc`, provider `byo-sso`, the flow's CSRF token, `upstream_parameters.login_hint` set to the ticket, and request cookies except the Kratos session cookie.

The flow MUST return to a Login UI URL: the login challenge's login page, or `/api/v0/sso/complete` without one. Login UI MUST expire the browser's Kratos session cookie so the identity provider's direct return to Kratos carries no session.

#### Scenario: Login UI submits the provider with the ticket
- **WHEN** `StartAttempt` returns a ticket for a login challenge flow
- **THEN** Login UI submits method `oidc`, provider `byo-sso`, the CSRF token, and `upstream_parameters.login_hint` set to that ticket without the Kratos session cookie
- **AND** Login UI expires the Kratos session cookie in the browser

### Requirement: Handling Kratos errors during company sign-in
Login UI SHALL pass a Kratos error that carries an id on to the frontend (`400` with the error as JSON), matching how handlers pass their own submission errors. Any other failure, or an answer naming no redirect, MUST return `500`.

Login and registration pages SHALL act on an id they know: they follow a redirect that Kratos names and start an expired flow again. For any other id, the pages SHALL go to the error page.

#### Scenario: Kratos returns a redirect error id
- **WHEN** Kratos refuses the `byo-sso` submission with a known error id naming a redirect
- **THEN** Login UI returns `400` with that error as JSON
- **AND** the login or registration page follows the redirect that Kratos names

#### Scenario: Kratos returns an expired flow error id
- **WHEN** Kratos refuses the `byo-sso` submission with a known error id for an expired flow
- **THEN** Login UI returns `400` with that error as JSON
- **AND** the login or registration page starts the expired flow again

#### Scenario: Kratos returns an unknown error id
- **WHEN** Kratos refuses the `byo-sso` submission with an error object carrying an id the page does not know
- **THEN** Login UI returns `400` with that error as JSON
- **AND** the login or registration page goes to the error page

### Requirement: Redirecting the browser to the identity provider
On success, Login UI SHALL answer `{"redirect_to": <the URL Kratos returned>}`. It SHALL add `redirect_label` (the label of the company sign-in), unless the user clicked the `sso_connection` button of that same sign-in. With a label, the page SHALL show "Redirecting to <label>…" before it leaves.

#### Scenario: Redirect after automatic company sign-in start
- **WHEN** Login UI starts a company sign-in without the user clicking its `sso_connection` button
- **THEN** the response includes `redirect_to` and `redirect_label`
- **AND** the page shows "Redirecting to <label>…" before navigating

#### Scenario: Redirect after clicking the `sso_connection` button
- **WHEN** the user clicks a company sign-in's `sso_connection` button
- **THEN** the response returns `{"redirect_to": <the URL Kratos returned>}` without `redirect_label`

### Requirement: Confirming the return and recording provenance
At pre-accept checks or `/api/v0/sso/complete`, a session SHALL count as a company sign-in return only if the sign-in cookie holds a ticket, the session's id differs from the recorded one, and the session has a `byo-sso` method.

Login UI SHALL then ask `VerifyAttempt` (`ticket`, `identity_id`, `receipt`) to confirm that the attempt ended at this account, in this browser, and on confirmation (`connection_id`, `tenant_id`) write the provenance cookie and clear the sign-in and receipt cookies.

#### Scenario: Return to the login page
- **WHEN** a new session with a `byo-sso` method arrives with the sign-in cookie of its attempt
- **AND** the session arrives with the receipt of its ticket
- **THEN** `VerifyAttempt` confirms the attempt
- **AND** Login UI sets the provenance cookie
- **AND** the checks continue with that connection as the provenance

#### Scenario: The session the browser already had
- **WHEN** the session id equals the session id in the sign-in cookie
- **THEN** Login UI does not call `VerifyAttempt`

### Requirement: Provenance refusal, failure and session binding
When `VerifyAttempt` answers `NOT_APPLICABLE` (wrong account, expired ticket, or no receipt made for this ticket and account's company sign-in), Login UI SHALL record no provenance and SHALL clear the sign-in cookie and its tickets' receipt cookies.

On any other failure, Login UI SHALL answer `503` `sso_unavailable`, accept nothing, and keep the cookies. Provenance MUST count only while the provenance cookie names the current session's id.

#### Scenario: `VerifyAttempt` refuses the attempt
- **WHEN** `VerifyAttempt` answers `NOT_APPLICABLE`
- **THEN** Login UI records no provenance
- **AND** Login UI clears the sign-in cookie and the receipt cookies of its tickets

#### Scenario: `VerifyAttempt` fails unexpectedly
- **WHEN** `VerifyAttempt` returns a failure other than `NOT_APPLICABLE`
- **THEN** Login UI answers `503` `sso_unavailable`
- **AND** Login UI accepts nothing and leaves the cookies intact

### Requirement: Sending the receipt of a company sign-in
With each ticket that it sends to `VerifyAttempt`, Login UI SHALL send the unchanged value of the SSO service's receipt cookie (an authentication tag holding no user data), named `__Host-sso_receipt_` plus the first 16 lower-case hex digits of the ticket's SHA-256.

Without that cookie, Login UI MUST still call `VerifyAttempt` with an empty receipt so the SSO service counts every refusal. Login UI MUST NOT decode, log, or store the value elsewhere.

#### Scenario: The receipt goes with its ticket
- **WHEN** a new session with a `byo-sso` method arrives with the sign-in cookie of ticket T
- **AND** the session arrives with the cookie `__Host-sso_receipt_<digest of T>`
- **THEN** `VerifyAttempt` carries T and the value of that cookie
- **AND** the response clears both cookies when `VerifyAttempt` confirms, and also when it answers `NOT_APPLICABLE`

#### Scenario: No receipt in the browser
- **WHEN** the browser sends the sign-in cookie of a ticket and no receipt cookie for that ticket
- **THEN** Login UI calls `VerifyAttempt` with an empty receipt
- **AND** the SSO service answers `NOT_APPLICABLE`
- **AND** Login UI records no provenance

### Requirement: Clearing receipt cookies
Wherever Login UI clears an attempt's sign-in cookie, after confirmation or refusal, it SHALL also clear the receipt cookie of every ticket that the sign-in cookie held. Each clearing MUST carry the same name, `Path=/`, and `Secure`, because a browser rejects a change to a `__Host-` cookie without them.

#### Scenario: Clearing cookies on confirmation or refusal
- **WHEN** Login UI clears the sign-in cookie after confirmation or refusal
- **THEN** it emits clearing headers with the exact `__Host-sso_receipt_*` name, `Path=/`, and `Secure` for every ticket in the sign-in cookie

### Requirement: Receipt host scope
Login UI and the SSO service's browser pages (where identity providers return) MUST share the exact same host (ports and paths do not matter), because a `__Host-` cookie cannot name a `Domain`. Where the deployment does not meet this condition, no company sign-in is confirmed, and Login UI asks the user for the tenant's company sign-in again after every return.

#### Scenario: Host mismatch between Login UI and the SSO service
- **WHEN** Login UI and the SSO service's browser pages are served on different hosts
- **THEN** the browser does not send the `__Host-sso_receipt_*` cookie to Login UI
- **AND** confirmation fails and Login UI asks for the tenant's company sign-in again after every return

### Requirement: What the receipt proves
A ticket says which sign-in was started. A ticket does not say that the sign-in was completed, and does not say in which browser. The SSO service SHALL confirm an attempt only when the receipt comes with the ticket.

The receipt is not single use (valid for the same browser until the ticket's 30-minute expiry). It proves this browser completed this ticket's linked company sign-in; it does not prove that the Kratos session presented with it is the session that this sign-in produced.

#### Scenario: A ticket presented with a session made through another connection
- **WHEN** a user starts a company sign-in of tenant A and stops at the identity provider of that sign-in
- **AND** the user signs in through another connection that the account is linked to
- **AND** the user then presents the sign-in cookie of the first attempt with the new session
- **THEN** the browser holds no receipt for that ticket
- **AND** the SSO service does not confirm the attempt
- **AND** Login UI does not record that the session came from the connection of A
- **AND** at tenant A the user goes through the company sign-in of A again

#### Scenario: Someone else's browser finished the sign-in
- **WHEN** a browser presents the same ticket after another person's browser completed the sign-in of that ticket at the identity provider
- **THEN** the receipt is in that other browser and not in the browser that presents the ticket
- **AND** the SSO service does not confirm the attempt

### Requirement: `GET /api/v0/sso/complete`
A company sign-in with no Hydra login request SHALL return to `GET /api/v0/sso/complete?return_to=…`. Without a Kratos session, the endpoint MUST redirect (`303`) to `/ui/login`. With a session, the endpoint SHALL:

1. confirm the attempt (`503` on SSO failure)
2. join the tenant when the join mark is set (`tenant-join-at-sign-in`)
3. redirect (`303`) to `return_to` only if it matches the confirmed sign-in cookie's Kratos-allowed `return_to`, else `/ui/manage_details`

#### Scenario: Matching `return_to` after registration or settings sign-in
- **WHEN** a user returns from a company sign-in with no Hydra login request (such as a registration with no app or a re-sign-in for a settings change) with a Kratos session and a `return_to` matching the confirmed sign-in cookie
- **THEN** the endpoint confirms the attempt, joins the tenant if marked, and redirects (`303`) to `return_to`

#### Scenario: Another `return_to`
- **WHEN** the query names a `return_to` that is not the `return_to` in the sign-in cookie
- **THEN** the endpoint redirects the browser to `/ui/manage_details`

### Requirement: Cookie encryption, flags and name binding
The extension SHALL keep cross-request state only in its four `login_ui_sso_*` cookies (and `tc` on the state cookie), never in the receipt cookie; the four ignore `COOKIE_TTL`.

Each MUST use `internal/cookies` AES-GCM (`COOKIES_ENCRYPTION_KEY`), `Path=/`, `HttpOnly`, `Secure`, `SameSite=Lax` (for identity provider redirects). Since the state cookie shares that cipher, each MUST be sealed with its name; one that fails to decrypt or was sealed for another cookie MUST be treated as absent.

#### Scenario: The value of one cookie sent as another
- **WHEN** the browser sends the value of the sign-in cookie, or of the state cookie, as the fresh cookie
- **THEN** there is no fresh mark

#### Scenario: Tampered provenance cookie
- **WHEN** Login UI cannot decrypt the provenance cookie
- **THEN** the provenance is unknown
- **AND** the session goes through the company sign-in again where the tenant has a company sign-in

### Requirement: Sign-in and provenance cookies
The extension SHALL maintain these sign-in and provenance cookies:

- `login_ui_sso_signin` (30 minutes): ticket, start session id, login challenge hash, `/api/v0/sso/complete` `return_to`, tenant id, connection id, linked ticket (`account-linking`), join mark; cleared with its tickets' receipt cookies on confirmation or refusal.
- `login_ui_sso_provenance`: session id, connection id; lives until Kratos session expiry (1 hour if unset).

#### Scenario: Sign-in cookie cleared and provenance recorded
- **WHEN** a company sign-in attempt is confirmed for a Kratos session
- **THEN** Login UI clears `login_ui_sso_signin` and its tickets' receipt cookies
- **AND** Login UI writes `login_ui_sso_provenance` for that session until Kratos session expiry (or 1 hour when unset)

### Requirement: Fresh, registration and state cookies
The extension SHALL maintain these flow cookies:

- `login_ui_sso_fresh` (30 minutes, cleared at accept): login challenge hash, session id at first factor start, and mark timestamp (`re-authentication`).
- `login_ui_sso_registration` (30 minutes, cleared when picking a company sign-in on that flow): login flow id, tenant id, address, `return_to` (`registration-routing`).
- State cookie field `tc`: means that the user has several tenants to choose from.

#### Scenario: Fresh cookie cleared at accept
- **WHEN** a login request is accepted
- **THEN** Login UI clears `login_ui_sso_fresh`

#### Scenario: Registration cookie cleared on company sign-in pick
- **WHEN** the user picks a company sign-in on the login flow that the registration cookie names
- **THEN** Login UI clears `login_ui_sso_registration`

### Requirement: A pick comes from the pages of Login UI
A pick (a login submission carrying `sso_connection`, `sso_tenant`, `sso_tenant_reset`, `sso_account_link` or `sso_reauthenticate`) MUST come from Login UI pages, since the extension answers it itself and Kratos never checks its CSRF token.

The rule follows `connected-accounts` for `sso_unlink`; `BASE_URL`'s origin omits its scheme's default port. Other requests MUST get `403`, starting nothing and changing no cookie.

#### Scenario: A pick from another site
- **WHEN** a login submission with `sso_tenant` arrives with an `Origin` that is not the origin of Login UI
- **THEN** the response is `403`
- **AND** the tenant of the flow stays the same
