# login-extension-hooks Specification

## Purpose

The login, registration, settings and consent handlers serve every deployment. An optional feature must not change what the handlers do when the feature is off. Thus the handlers call a fixed set of hooks at fixed points, and by default every hook does nothing.

## Requirements
### Requirement: Extension hooks with a default that does nothing
`pkg/kratos` SHALL define `ExtensionInterface` with the hooks below, and `pkg/extra` SHALL define `ExtensionInterface` with `GateConsent`. Unless `WithExtension` is passed, `kratos.NewAPI` and `extra.NewAPI` SHALL use `NoOpExtension`, which MUST return flows unchanged, MUST NOT answer requests, MUST report it does not handle session logins, and MUST NOT refuse consent. When any hook reports it answered, the handler MUST write nothing more and return.

#### Scenario: No extension is configured
- **WHEN** the APIs are built without `WithExtension`
- **THEN** every handler writes the response that it wrote before the hooks existed

#### Scenario: A hook answers before an accept
- **WHEN** `BeforeAcceptLogin` returns `true`
- **THEN** the handler returns and does not call `AcceptLoginRequest`

### Requirement: Login browser and flow hydration hook call sites
Under `/api/kratos/self-service`, handlers SHALL call these hooks on these endpoints only as follows:

- `HandlesSessionLogin`, `HandleSessionLogin` (`GET /login/browser`): with a Kratos session and `login_challenge`, after session checks (email verification, MFA set-up, WebAuthn set-up), replacing tenant selection and Hydra `skip`.
- `HydrateLoginFlow` (`GET /login/flows`, `GET /login/browser`): before writing a fetched flow, or a newly created JSON flow with no login challenge.

#### Scenario: Login page with a session and a login challenge
- **WHEN** the extension reports `HandlesSessionLogin` and none of the handler's session checks redirects
- **THEN** the handler calls `HandleSessionLogin` and returns
- **AND** the handler does not consult the tenant resolver or Hydra's `skip`

#### Scenario: A session check redirects first
- **WHEN** the session's email is unverified and `VERIFICATION_ENABLED` is on
- **THEN** the handler answers with its verification redirect
- **AND** the handler does not call `HandleSessionLogin`

### Requirement: Login submission hook call sites
Under `/api/kratos/self-service`, handlers SHALL call these submission hooks only as follows:

- `BeforeTenantSelection` (`POST /login/id-first`): after the Kratos identifier step with multi-tenancy on, before selecting a tenant from the email.
- `InterceptLoginSubmission` (`POST /login`): after fetching the flow and before parsing the body; it returns the request the handler continues with.

#### Scenario: Login submission intercepted before parsing
- **WHEN** `POST /login` fetches the flow
- **THEN** the handler calls `InterceptLoginSubmission` before parsing the body
- **AND** the handler continues with the returned request

### Requirement: Post-login and accept hook call sites
Under `/api/kratos/self-service`, on `POST /login` after submission, handlers SHALL check `HandlesSessionLogin` only where they would ask the tenant resolver if the session needs tenant selection. When true, they MUST NOT ask the resolver, and the state cookie MUST reach `BeforeAcceptLogin` as read. Handlers SHALL call `BeforeAcceptLogin` only right before each `AcceptLoginRequest` call, with the session, login challenge, and state cookie.

#### Scenario: A first factor submitted with no tenant in the state cookie
- **WHEN** the extension reports `HandlesSessionLogin`
- **AND** a login submission produces a session for a login challenge
- **AND** the state cookie holds no tenant for that login challenge
- **THEN** the handler does not call the tenant resolver's `NeedsTenantSelection`
- **AND** the handler calls `BeforeAcceptLogin` with a state cookie that names no tenant

### Requirement: Registration and settings hook call sites
Under `/api/kratos/self-service`, handlers SHALL call these registration and settings hooks only as follows:

- `InterceptRegistrationSubmission` (`POST /registration`): before parsing the body.
- `InterceptSettingsSubmission` (`POST /settings`): before parsing the body.
- `HydrateSettingsFlow` (`GET /settings/browser`, `GET /settings/flows`, `POST /settings`): on every settings flow returned to the browser.

#### Scenario: Settings flow hydrated before returning
- **WHEN** `GET /settings/browser`, `GET /settings/flows`, or `POST /settings` returns a settings flow to the browser
- **THEN** the handler calls `HydrateSettingsFlow` on that flow before writing the response

### Requirement: Consent hook call site
In `pkg/extra`, `GET /api/consent` SHALL call `GateConsent` only after reading the session and consent request and before accepting consent. When `GateConsent` returns a URL, the handler MUST answer `{"redirect_to": <URL>}`. When it returns an error, the handler MUST answer `403`. In both cases the handler MUST NOT accept the consent.

#### Scenario: The consent hook rejects
- **WHEN** `GateConsent` returns a URL
- **THEN** the response is `{"redirect_to": <URL>}`
- **AND** the handler does not call `AcceptOAuth2ConsentRequest`

#### Scenario: The consent hook returns an error
- **WHEN** `GateConsent` returns an error
- **THEN** the response is `403`
- **AND** the handler does not call `AcceptOAuth2ConsentRequest`
