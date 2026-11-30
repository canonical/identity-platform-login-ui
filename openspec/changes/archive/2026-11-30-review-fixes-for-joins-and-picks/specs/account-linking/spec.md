## MODIFIED Requirements

### Requirement: Proving the account with another company sign-in
A submission of `sso_account_link` SHALL start that company sign-in on the account-linking flow itself. This is so that Kratos signs the user in through the existing link and then adds the pending link. The extension MUST first check these points:

- The flow is an account-linking flow. If not, the answer is `400`.
- The connection is one that the account of the flow is linked to. If not, the answer is `403` "Provider not allowed".
- The sign-in cookie of this browser holds a pending attempt, with a ticket and a tenant, for another connection than the one picked. If not, the answer is `400`.

The new attempt SHALL be for the tenant of the pending attempt and the address of the flow. Next to the new ticket, the sign-in cookie SHALL keep the ticket that the user links and the connection of that ticket. So the user can pick a company sign-in again when the first pick did not succeed.

#### Scenario: A connection the account is not linked to
- **WHEN** `sso_account_link` names a connection that is not among the links of the account
- **THEN** the response is `403`
- **AND** the extension asks for no ticket

#### Scenario: The first pick did not succeed
- **WHEN** the user picks connection A to prove the account, and comes back to the account-linking flow without a sign-in
- **THEN** the page offers "Continue with <label of A>" again
- **AND** a second pick of A starts that company sign-in
