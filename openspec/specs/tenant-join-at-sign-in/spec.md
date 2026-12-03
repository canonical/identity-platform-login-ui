# tenant-join-at-sign-in Specification

## Purpose

A pending invitation gives a user the right to become a member. A tenant's auto-join for the domain of an address gives the same right. Neither makes the user a member. The sign-in that passes the checks of the tenant creates the membership. So nobody is a member of a tenant that requires company sign-in without a company sign-in.

## Requirements
### Requirement: Admitted accounts follow the same sign-in checks as members
`GetSignInContext` reports whether an address or account is a member or is admitted by a pending invitation (`invitation_admits`) or auto-join (`auto_join_admits`). On the sign-in screen and in pre-accept checks, the extension SHALL treat an admitted non-member exactly as a member, applying the same enforcement, provenance rule, and MFA.

#### Scenario: Invited to a tenant that requires company sign-in, signed in with a password
- **WHEN** an account with a pending invitation to such a tenant reaches the checks with a password session
- **THEN** the extension sends the account to the company sign-in of the tenant
- **AND** the extension creates no membership

### Requirement: Joining a tenant just before accepting a Hydra login
Once an admitted non-member passes all checks with a verified address (`tenant-sign-in-checks`), the extension SHALL call `JoinTenant` (`tenant_id`, `identity_id`) and accept the Hydra login only after it succeeds. It MUST NOT call `JoinTenant` before checks pass, while unverified, or for a member. If `JoinTenant` returns `NOT_ADMITTED`, it MUST answer `403` (error id `tenant_not_a_member`); if it cannot reach the tenant service, `503`; in both cases accepting nothing.

#### Scenario: Invitation accepted by signing in
- **WHEN** an account with a pending invitation to a tenant with enforcement `off` signs in to that tenant
- **AND** the account uses its password and MFA
- **THEN** the extension calls `JoinTenant`
- **AND** the extension accepts the login for that tenant

#### Scenario: Auto-join switched off in between
- **WHEN** the check found the address admitted and `JoinTenant` answers `NOT_ADMITTED`
- **THEN** the page shows "This account is not a member of that tenant"
- **AND** the extension accepts no login

### Requirement: Joining a tenant on standalone registration completion
When a registration company sign-in has no waiting app, its sign-in cookie carries a join mark. For such a sign-in, `GET /api/v0/sso/complete` SHALL call `JoinTenant` after confirming the attempt and only when the session's address is verified, answering `403` for `NOT_ADMITTED` and `503` for any other failure. If the address is not yet verified, the extension MUST NOT join; the account joins at its first sign-in to the tenant from an app, which verifies the address first.

#### Scenario: Standalone registration with verified address
- **WHEN** `GET /api/v0/sso/complete` confirms a sign-in carrying the join mark and the session's address is verified
- **THEN** the extension calls `JoinTenant`

#### Scenario: Standalone registration no longer admitted
- **WHEN** `JoinTenant` answers `NOT_ADMITTED` on `GET /api/v0/sso/complete`
- **THEN** the response is `403`

#### Scenario: Standalone registration join fails
- **WHEN** `JoinTenant` fails for any other reason on `GET /api/v0/sso/complete`
- **THEN** the response is `503`

#### Scenario: Standalone registration with unverified address
- **WHEN** `GET /api/v0/sso/complete` confirms a sign-in carrying the join mark while the address is not verified
- **THEN** the extension does not call `JoinTenant`
- **AND** the account joins at its first sign-in to the tenant from an app after address verification

### Requirement: Invitations in the tenant list
A tenant marked as a pending invitation (`invited`) SHALL be labelled "<name> — invitation" wherever the user picks a tenant—both on the login page and on `/ui/select_tenant`, where `GET /api/v0/tenants` returns `"invited": true`. Picking the tenant and signing in accepts the invitation.

An account with no membership and pending invitations MUST NOT get a personal tenant at sign-in; Login UI SHALL offer the inviting tenants instead.

#### Scenario: Existing account with a pending invitation
- **WHEN** a user with a personal tenant and a pending invitation to tenant T enters their email
- **THEN** the list shows the personal tenant and "T — invitation"
