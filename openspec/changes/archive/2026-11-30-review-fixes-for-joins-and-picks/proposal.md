## Why

### Problem statement

A review of the Bring Your Own SSO code found these gaps:

- An account whose address is not verified could join a tenant that invited the address. Only a session with a company sign-in had its address verified.
- A user who proved an account with another company sign-in could not pick it again when the first pick did not succeed.
- A request from another site could pick a tenant or a company sign-in.
- An account that used all its recovery codes was sent to a second factor that it cannot give.
- A company sign-in of a registration started also when Login UI could not read the registration flow.

### Scope

- The checks before an accept, the account-linking picks, the picks of the login page, the look-up of a second factor, and the routing of a registration.

### Non-goals

- A change with the extension disabled.

### Success criteria

- No account joins a tenant with an address that is not verified.
- `openspec validate --all --strict` passes.

## What Changes

- The address is verified before an account joins a tenant, for each first factor.
- The sign-in cookie keeps the connection that the user links.
- A pick comes from the pages of Login UI.
- A used recovery code is not a second factor.
- A registration flow that Login UI cannot read starts no company sign-in.
- The specification says how a name that a form body repeats is read.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `tenant-sign-in-checks`, `tenant-join-at-sign-in`: the address is verified before the join.
- `account-linking`: the pick can be made again.
- `company-sign-in`: the origin of a pick, and the names that a submission repeats.
- `tenant-mfa`: used recovery codes.
- `registration-routing`: a registration flow that cannot be read.

## Impact

Backend: `pkg/byosso`. Frontend: `ui/components/RegisterPassword.tsx` shows the errors and the company sign-in that the registration page shows already, `ui/pages/manage_connected_accounts.tsx` leaves out an empty list, and `ui/pages/login.tsx` accepts an empty error body. An invited user whose address is not verified enters a code once. Hydra does not change. The sign-in cookie keeps its fields.
