# connected-accounts Specification

## Purpose

A user can see which company sign-ins are attached to their account, and can remove one. Kratos cannot do this. All company sign-ins share one Kratos provider. So the "unlink" of Kratos removes every company sign-in. Its "link" starts a sign-in with no tenant behind it.

Login UI hides those controls. It lists the company sign-ins from the SSO service. It removes one through the SSO service, under the conditions that Kratos sets for a change of credentials.

## Requirements
### Requirement: Company sign-in nodes in settings flows
Every settings flow returned to the browser SHALL carry two nodes for each company sign-in that `ListLinks` returns for `identity_id`:

- a text node (group `sso`, id `sso_link_<connection id>`, "Signed in with <label>")
- a submit node (group `sso`, name `sso_unlink`, value the connection id, "Unlink <label>")

If the SSO service is unreachable, the extension MUST return the settings flow without these nodes and MUST NOT fail.

#### Scenario: SSO service lists company sign-ins
- **WHEN** a settings flow is returned for an account with a company sign-in
- **THEN** the flow carries the `sso_link_<connection id>` text node and the `sso_unlink` submit node in group `sso`

#### Scenario: SSO service is unreachable
- **WHEN** `ListLinks` fails while building the settings flow
- **THEN** the extension returns the settings flow without `sso` nodes
- **AND** the request does not fail

### Requirement: Company sign-ins on the Connected accounts page
The Connected accounts page SHALL show the company sign-in nodes in a section named "Company sign-ins". Each entry SHALL have a Disconnect button behind a confirmation. The page SHALL NOT show a button to connect a company sign-in.

#### Scenario: Account with a company sign-in and a public provider
- **WHEN** the user opens Connected accounts
- **THEN** the page lists the public provider with the controls of Kratos
- **AND** the page lists the company sign-in in "Company sign-ins" with a Disconnect button behind a confirmation
- **AND** the page shows no button to connect a company sign-in

### Requirement: Origin check on company sign-in disconnect
The extension SHALL itself answer a settings submission that carries `sso_unlink` and SHALL NOT send it to Kratos. Because Kratos never checks its CSRF token, the request MUST match one of these origin checks:

- `Origin` equals the origin of `BASE_URL`.
- `Origin` is absent and `Sec-Fetch-Site` is `same-origin` or `none`.

Otherwise the extension MUST answer `403`. A request with neither header MUST be refused, because a browser sends at least one of them with this request.

#### Scenario: Cross-site request
- **WHEN** the submission arrives with an `Origin` that is not the origin of Login UI
- **THEN** the response is `403`
- **AND** the extension does not call `DeleteLink`

#### Scenario: Request with neither header
- **WHEN** the submission carries neither `Origin` nor `Sec-Fetch-Site`
- **THEN** the response is `403`
- **AND** the extension does not call `DeleteLink`

### Requirement: Session and flow checks before disconnecting
After the origin check and before calling `DeleteLink`, the extension SHALL verify three conditions:

1. A Kratos session exists; otherwise answer `401`.
2. The settings flow loads for this session; pass on Kratos redirects (such as second factor) or Kratos errors with their id and status as `GET /settings/flows` does.
3. The session authenticated within `KRATOS_PRIVILEGED_SESSION_MAX_AGE`; otherwise require a session refresh.

#### Scenario: Session older than the privileged session age
- **WHEN** the session authenticated longer ago than `KRATOS_PRIVILEGED_SESSION_MAX_AGE`
- **THEN** the extension removes nothing and answers `{"error": {"id": "session_refresh_required"}, "redirect_to": "/ui/login?refresh=true&return_to=<…/ui/manage_connected_accounts>"}`
- **AND** the browser goes to sign in again and then back to Connected accounts

#### Scenario: Kratos returns an error when loading the settings flow
- **WHEN** Kratos answers with an error such as an expired flow
- **THEN** the extension passes on the error id and HTTP status as `GET /settings/flows` does
- **AND** the page acts on known ids, starting the flow again for an expired flow and reporting any other id as a failed disconnect

### Requirement: Disconnecting a company sign-in through the SSO service
After checks pass, the extension SHALL call `DeleteLink` (`connection_id`, `identity_id`) and answer `200` with the updated settings flow. `LAST_CREDENTIAL` removes nothing and adds the error message "You cannot remove your only way to sign in. Set a password first." A missing link adds the error message "This account is not linked to that sign-in method." Any other failure gives `500`. The page SHALL report success only when the entry is gone and the flow has no error message.

#### Scenario: The only way in
- **WHEN** the company sign-in is the only way to sign in for the account
- **THEN** the page shows "You cannot remove your only way to sign in. Set a password first."
- **AND** the entry stays

#### Scenario: Link does not exist
- **WHEN** `DeleteLink` reports that the link does not exist
- **THEN** the returned settings flow carries "This account is not linked to that sign-in method."
- **AND** the page does not report success

### Requirement: Refresh login offers the account's company sign-ins
A Kratos refresh login flow (`refresh`, no login challenge, for a privileged settings change) SHALL offer each company sign-in of the session's account as a submit node (group `sso`, name `sso_reauthenticate`, "Continue with <label>"), so users with only company sign-ins can sign in again. On a pick, the extension MUST check that the flow is a refresh flow (else `400`), the browser has a session (else `401`), and the account is linked to the connection (else `403` "Provider not allowed").

#### Scenario: User with company sign-ins only, session older than an hour
- **WHEN** the refresh login is shown
- **THEN** the refresh login offers "Continue with <label>" for each company sign-in of the account

#### Scenario: Pick submitted for an unlinked connection
- **WHEN** a browser with a session submits `sso_reauthenticate` for a connection not linked to the account
- **THEN** the response is `403` "Provider not allowed"

### Requirement: Refresh login runs company sign-in with reauthentication
On a valid `sso_reauthenticate` pick, the extension SHALL create a new login flow without the Kratos session cookie, returning to `/api/v0/sso/complete?return_to=<refresh flow return_to>`. The company sign-in SHALL use the link's tenant and the session's address with `reauthenticate` set (`re-authentication`). Kratos issues a fresh session; `/api/v0/sso/complete` confirms the attempt, records provenance, and returns to the asking page.

#### Scenario: Returning from company sign-in reauthentication
- **WHEN** the user picks "Continue with <label>" on a refresh login flow and completes the company sign-in
- **THEN** `/api/v0/sso/complete` confirms the attempt and records provenance
- **AND** the browser returns to the settings page with a session that authenticated now
