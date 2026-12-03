# account-linking Specification

## Purpose

Kratos writes every link between an account and a company sign-in. When a subject has no link but its address already belongs to an account, Kratos does not link on the word of the identity provider. The user first signs in to the account with a way that the account already has. This is the account-linking login flow of Kratos.

Login UI does not shorten that step. It adds what Kratos leaves off the page. It also keeps track of which sign-in the user links.

## Requirements
### Requirement: The account-linking page keeps Kratos sign-ins
A login flow carrying Kratos message `1010016` is the account-linking flow. For this flow the extension SHALL keep every sign-in that Kratos lists, even when the tenant requires company sign-in, because this sign-in only proves the account. If the account has no company sign-in other than the one being linked and the flow has no other first factor, the page SHALL show the recovery prompt of `sign-in-screen`.

#### Scenario: Account with a password, tenant that requires company sign-in
- **WHEN** a member with a portal password returns from their first company sign-in
- **THEN** the login page shows the message of Kratos and the password field
- **AND** this is true although the tenant offers no password otherwise

#### Scenario: Account with no remaining way in
- **WHEN** the account has no company sign-in other than the one being linked and the flow has no other first factor
- **THEN** the page shows the recovery prompt of `sign-in-screen`

### Requirement: The account-linking page adds the account's other company sign-ins
On the account-linking flow, the extension SHALL look up the account for the flow's address (Kratos admin API), call `ListLinks` (`identity_id`), and add each other company sign-in that Kratos hides because they share the provider that brought the user there as a submit node (group `sso`, name `sso_account_link`, connection id as value, "Continue with <label>"). It MUST omit the connection that the user links now (in the sign-in cookie), because its provider returns the unlinked subject.

#### Scenario: Account whose only way in is another company sign-in
- **WHEN** the account has a link to connection A and returns from a first sign-in with connection B
- **THEN** the page offers "Continue with <label of A>"
- **AND** the page does not offer B

### Requirement: Validating an account-linking company sign-in submission
Before it starts the company sign-in of an `sso_account_link` submission, the extension MUST check three conditions:

- The flow is an account-linking flow (else `400`).
- The connection is linked to the flow's account (else `403` "Provider not allowed").
- The browser's sign-in cookie holds a pending attempt, with a ticket and a tenant, for a different connection than the one picked (else `400`).

#### Scenario: A connection the account is not linked to
- **WHEN** `sso_account_link` names a connection that is not among the links of the account
- **THEN** the response is `403`
- **AND** the extension asks for no ticket

#### Scenario: Submission without a valid pending attempt
- **WHEN** `sso_account_link` is submitted on a non-account-linking flow, or without a pending attempt for another connection in the sign-in cookie
- **THEN** the response is `400`

### Requirement: Proving the account with another company sign-in
A valid `sso_account_link` submission SHALL start that company sign-in on the account-linking flow itself, for the pending attempt's tenant and the flow's address, so Kratos signs the user in through the existing link and adds the pending link. Alongside the new ticket, the sign-in cookie SHALL keep the ticket that the user links and its connection so the user can pick again if the first pick does not succeed.

#### Scenario: The first pick did not succeed
- **WHEN** the user picks connection A to prove the account, and comes back to the account-linking flow without a sign-in
- **THEN** the page offers "Continue with <label of A>" again
- **AND** a second pick of A starts that company sign-in

### Requirement: The linked sign-in is the one the session counts for
When a session returns and the sign-in cookie holds a ticket that the user links, the extension SHALL confirm it with the SSO service first, and confirm the proving ticket only if the first returns `NOT_APPLICABLE`. Each ticket SHALL be sent with its own browser receipt (`company-sign-in`): one from the sign-in that the user links (accepted before proving), and one from the proving sign-in. The first confirmed ticket's connection is the session provenance.

#### Scenario: Linked through the account's other company sign-in
- **WHEN** the user proved the account with connection A while the user linked connection B
- **THEN** the extension calls `VerifyAttempt` first with the ticket of B and the receipt of B
- **AND** B is the provenance

### Requirement: Sessions linked by account linking are checked as company sign-ins
When Kratos adds a company sign-in to a session by account linking, the extension SHALL check that session as a company-sign-in session, even though `byo-sso` is not the first authentication method.

#### Scenario: Linked after signing in with the password
- **WHEN** the methods of the session are `password` then `oidc`/`byo-sso`
- **AND** the SSO service confirms the attempt
- **THEN** the session passes the checks of the tenant that requires company sign-in
- **AND** the linked connection is the provenance
