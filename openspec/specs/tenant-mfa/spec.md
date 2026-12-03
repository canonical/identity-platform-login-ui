# tenant-mfa Specification

## Purpose

The need for MFA at a sign-in depends on the tenant. Kratos can require MFA only for the whole deployment. With the extension enabled, Kratos is configured to hand out `aal1` sessions. Login UI decides, for the tenant of each app sign-in, if the session has done enough.

A portal password alone is never enough, at any tenant. This has no setting of its own. It comes with `BYOSSO_ENABLED`, and it replaces the rule of `MFA_ENABLED`.

## Requirements
### Requirement: Who owes MFA
Before a Hydra login accept (`tenant-sign-in-checks`), Login UI SHALL require MFA of a session according to the tenant's MFA policy from the Tenant Service (`mfa_requirement`: `none` or `required`):

- First factor `oidc` (company sign-in or public provider), or a company sign-in added by account linking: only when `required`.
- Any other session (portal password, passkey, code): always.

MFA done at the customer's identity provider MUST NOT count, because Login UI cannot see it.

#### Scenario: Company sign-in, policy none
- **WHEN** an account that has an authenticator app signs in through the company sign-in of a tenant whose policy is `none`
- **THEN** Login UI asks for no code

#### Scenario: Company sign-in, policy required
- **WHEN** the same account signs in through the company sign-in of a tenant whose policy is `required`
- **THEN** Login UI does not accept the login until MFA is done in this session

#### Scenario: Password, policy none
- **WHEN** Login UI checks a session from a portal password against a tenant whose policy is `none`
- **THEN** MFA is still required

### Requirement: What counts as MFA done
MFA SHALL count as done only when the session lists an authentication method that:

- comes after the session's first method
- is at `aal2`
- is `totp`, `webauthn`, or `lookup_secret`

Holding a second factor is not enough; the user must use or set it up in this session (Kratos records setup at `aal2`). MFA done once in a session SHALL count for every tenant the session visits.

#### Scenario: MFA done earlier in the same session
- **WHEN** a session that entered an authenticator code for one app is checked for another app
- **AND** this check is at a tenant that requires MFA
- **THEN** Login UI asks for no code again

### Requirement: Checking for a second factor when MFA is owed
When MFA is owed, the extension SHALL check whether the account has a second factor: a WebAuthn credential, an authenticator app, or an unused recovery code. If the look-up fails, it SHALL answer `500`.

When the account has no second factor, it SHALL answer `{"error": {"id": "totp_registration_required"}, "redirect_to": "/ui/setup_secure?return_to=<login page of the login challenge>"}`. First set-up trusts the first factor, as the platform-wide rule does.

#### Scenario: First sign-in to a tenant that requires MFA
- **WHEN** the account has no second factor
- **THEN** Login UI sends the browser to set up an authenticator app
- **AND** on return Login UI accepts the login without another code

#### Scenario: Every recovery code used
- **WHEN** the account has no other second factor and has used all its recovery codes
- **THEN** Login UI sends the browser to set up an authenticator app

### Requirement: Challenging an account that has a second factor
When MFA is owed and the account has a second factor, the extension SHALL answer `{"error": {"id": "session_aal2_required"}, "redirect_to": "/ui/login?aal=aal2&return_to=<login page of the login challenge>"}`. It SHALL add `refresh=true` when the session is already at `aal2` without a method that counts.

#### Scenario: Lost authenticator, recovery codes kept
- **WHEN** the account holds recovery codes that are not used
- **THEN** Login UI sends the user to the second-factor step, where Login UI accepts a recovery code
- **AND** Login UI does not send the user to set up a new authenticator on the first factor alone

### Requirement: Second-factor return flow and aal2 isolation
After the second-factor challenge or setup, the browser SHALL return to the login page of the login challenge, and the extension SHALL run the checks again. Login UI SHALL ask only for the second factor, not for the first factor. The extension MUST NOT amend a login flow whose requested level is `aal2` and MUST NOT answer picks on such a flow.

#### Scenario: Extension leaves aal2 login flows unchanged
- **WHEN** Login UI handles a login flow whose requested level is `aal2`
- **THEN** the extension does not amend the flow and does not answer picks on it
- **AND** after completing the second factor, the browser returns to the login page of the login challenge and the checks run again

### Requirement: The tenant's policy replaces the platform-wide rule
With the extension enabled, `pkg/web` SHALL pass `byosso.SecondFactorPolicy` to `pkg/kratos` and `pkg/extra` via `WithSecondFactorPolicy`, replacing `MFA_ENABLED` regardless of its value. For every sign-in this policy SHALL ask for no second factor and no setup, so handlers neither redirect to authenticator setup after password sign-in nor require `aal2` in consent; tenant checks decide instead.

#### Scenario: `MFA_ENABLED` with the extension on
- **WHEN** `BYOSSO_ENABLED` is true, whatever `MFA_ENABLED` says
- **THEN** the tenant checks alone decide if a sign-in to an app needs MFA

### Requirement: Backup code regeneration stays enabled with the extension
`byosso.SecondFactorPolicy` SHALL keep the backup code regeneration redirect for every sign-in. When a user signs in with a backup code and has 3 or fewer unused codes left, Login UI SHALL offer new backup codes before accepting the login, as with `MFA_ENABLED`.

#### Scenario: One of the last backup codes
- **WHEN** a user answers the MFA of the tenant with a backup code that leaves 3 unused codes
- **THEN** the browser goes to the page that offers new backup codes
- **AND** from there, with or without new codes, the browser goes back to the login
- **AND** Login UI accepts the login

### Requirement: Required deployment configuration and Hydra-only scope
Tenant MFA checks SHALL run only on Hydra login accepts; sign-ins without a login challenge (portal pages) MUST NOT prompt for second-factor setup, regardless of `MFA_ENABLED`. With the extension enabled, Kratos MUST use `session.whoami.required_aal: aal1`, because `highest_available` rejects `aal1` sessions of accounts that have a second factor before tenant checks run. `OIDC_WEBAUTHN_SEQUENCING_ENABLED` MUST NOT be enabled with the extension (`byosso-configuration`).

#### Scenario: Portal sign-in with no login challenge
- **WHEN** an account with no second factor signs in to portal pages without a login challenge, regardless of `MFA_ENABLED`
- **THEN** Login UI does not redirect the user to set up a second factor
