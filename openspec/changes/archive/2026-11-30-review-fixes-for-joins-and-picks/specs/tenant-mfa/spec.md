## MODIFIED Requirements

### Requirement: Asking for MFA
When MFA is owed, the extension SHALL look for a second factor of the account. A second factor is a WebAuthn credential, an authenticator app, or a recovery code that is not used. If the look-up fails, the answer is `500`. The extension SHALL then answer according to the result.

If the account has a second factor, the answer is `{"error": {"id": "session_aal2_required"}, "redirect_to": "/ui/login?aal=aal2&return_to=<login page of the login challenge>"}`. The extension adds `refresh=true` for a session that is already at `aal2` without a method that counts.

If the account has no second factor, the answer is `{"error": {"id": "totp_registration_required"}, "redirect_to": "/ui/setup_secure?return_to=<login page of the login challenge>"}`. The first set-up trusts the first factor, as the platform-wide rule does.

In both cases the browser comes back to the login page of the login challenge, and the checks run again. Login UI asks only for the second factor, not for the first factor. The extension MUST NOT amend a login flow whose requested level is `aal2`. The extension MUST NOT answer picks on such a flow.

#### Scenario: First sign-in to a tenant that requires MFA
- **WHEN** the account has no second factor
- **THEN** Login UI sends the browser to set up an authenticator app
- **AND** on return Login UI accepts the login without another code

#### Scenario: Lost authenticator, recovery codes kept
- **WHEN** the account holds recovery codes that are not used
- **THEN** Login UI sends the user to the second-factor step, where Login UI accepts a recovery code
- **AND** Login UI does not send the user to set up a new authenticator on the first factor alone

#### Scenario: Every recovery code used
- **WHEN** the account has no other second factor and has used all its recovery codes
- **THEN** Login UI sends the browser to set up an authenticator app
