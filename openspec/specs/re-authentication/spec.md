# re-authentication Specification

## Purpose

An app can ask for a sign-in made now (`prompt=login`) or not older than a given age (`max_age`). Hydra cannot answer this for Login UI. Hydra sets the authentication time of a login to the moment when Login UI accepts it. So Hydra sees a week-old Kratos session that Login UI accepted a minute ago as fresh. The extension judges freshness itself, against the first factor of the Kratos session.

## Requirements
### Requirement: The app's request is read from the authorization URL
The extension SHALL read `prompt` and `max_age` from the `request_url` of the Hydra login request. It uses the copy that the login flow carries, and otherwise it gets the value from Hydra. These rules apply:

- `prompt` asks for re-authentication when its space-separated values include `login`.
- `max_age` counts when it is a non-negative integer of seconds.
- The extension MUST NOT use the `skip` of Hydra.
- The extension does not read `prompt=none`.

#### Scenario: Reusing a session
- **WHEN** an app sends neither `prompt=login` nor `max_age`
- **AND** the browser has a session that passes the checks of the tenant
- **THEN** the login is accepted with no prompt, in both cases: Hydra remembers the user, or Hydra does not

### Requirement: When a fresh first factor is owed
A session SHALL owe a fresh first factor when the request has `prompt=login`, or when `max_age` is shorter than the time since the session's first authentication method completed. A session SHALL NOT owe a fresh first factor when its first factor started for this login request, as proven by the fresh mark.

#### Scenario: `prompt=login` with a password session
- **WHEN** an app sends `prompt=login` and the browser has a session from a portal password
- **THEN** the extension does not accept the session
- **AND** the browser lands on a new login flow for the same address, and the email is not asked again
- **AND** after the password, and MFA again, Login UI accepts the login without a further prompt

#### Scenario: `max_age`
- **WHEN** the first factor of the session completed 10 minutes ago
- **THEN** `max_age=3600` asks nothing
- **AND** `max_age=60` asks for a fresh first factor

### Requirement: Freshness proof from the fresh mark
The fresh mark SHALL record the hash of the login challenge, the id of the session the browser had when the first factor started (none if it sent none), and the time Kratos issued the login flow the first factor began on. A session is fresh only when the mark is for this login challenge, its id differs from the mark's id, and its first factor completed at or after the mark's time (`authenticated_at` if the first method carries no time). A mark with no time MUST NOT make a session fresh.

#### Scenario: The login request opened again
- **WHEN** an app sends `prompt=login` or `max_age=0`, and the browser has a session
- **AND** the user opens the address of the login request again before a first factor is given
- **THEN** the extension still does not accept the session
- **AND** the extension asks for the first factor again, each time that the user opens the address
- **AND** a state cookie that is bound to the login challenge does not make a session fresh
- **AND** a session is fresh only if it differs from the session that the browser had when the first factor started
- **AND** such a session is fresh only if its first factor completed after that start

#### Scenario: An older session shown after the first factor started
- **WHEN** an app sends `prompt=login`
- **AND** a browser that sends no session cookie starts a first factor
- **AND** a session whose first factor completed before that start is then presented for the login request
- **THEN** the extension does not accept the session
- **AND** the extension asks for the first factor again

### Requirement: Writing and clearing the fresh mark cookie
The extension SHALL write the fresh mark cookie (`login_ui_sso_fresh`) when a first factor starts for a login challenge, in two cases:

- An `aal1` flow submission uses method `password`, `oidc`, `passkey`, `webauthn`, or `code`, or names a provider.
- Login UI starts any company sign-in.

The mark set in the current request also counts, because a password completes in the same request. The extension SHALL clear the mark at the accept.

#### Scenario: Password login completes in the same request
- **WHEN** a user submits a password on an `aal1` flow for a login challenge
- **THEN** the extension writes `login_ui_sso_fresh` and counts that mark in the same request
- **AND** the extension clears `login_ui_sso_fresh` when accepting the login

### Requirement: A company sign-in passes the request on
A fresh first factor SHALL be what the tenant offers (company sign-in if required). For company sign-ins started from the sign-in screen or pre-accept checks, `StartAttempt` SHALL set `reauthenticate: true` when `prompt=login`, `max_age` is exceeded by the session, or `max_age=0` with no session. A sign-in again for a settings change (`connected-accounts`) SHALL always set it. The SSO service asks the identity provider for a fresh login; the provider can ignore it, and no service checks it.

#### Scenario: `prompt=login` at a tenant that requires company sign-in
- **WHEN** the user has a session from the company sign-in of that tenant, and the app sends `prompt=login`
- **THEN** Login UI starts a new attempt with `reauthenticate: true`
- **AND** Login UI accepts the session that comes back

### Requirement: Another user remembered by Hydra
When the Hydra login request names a remembered subject other than the Kratos session's account, the extension MUST NOT accept (Hydra would restart the request with `prompt=login` and re-ask the first factor). Instead, it SHALL end that Hydra login session by `sid` (`RevokeOAuth2LoginSessions`, with back-channel logout to the other user's apps) and answer `{"redirect_to": <request_url of the login request>}` so authorization restarts for this user. If the revoke fails, it MUST answer `500`.

#### Scenario: A colleague signs in on the same browser
- **WHEN** user A signed in to an app earlier
- **AND** user B now signs in through their company in the same browser
- **THEN** the return of B from the company sign-in ends the Hydra login session of A
- **AND** the request of the app starts again
- **AND** B is signed in after one company sign-in
