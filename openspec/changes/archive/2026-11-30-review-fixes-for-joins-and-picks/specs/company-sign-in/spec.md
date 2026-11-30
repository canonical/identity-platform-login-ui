## ADDED Requirements

### Requirement: A pick comes from the pages of Login UI
The request of a pick MUST come from the pages of Login UI. A pick is a login submission with one of the fields `sso_connection`, `sso_tenant`, `sso_tenant_reset`, `sso_account_link` and `sso_reauthenticate`. The extension answers a pick itself, so Kratos never checks its CSRF token.

The rule is the rule of `connected-accounts` for `sso_unlink`. The origin of `BASE_URL` does not contain the default port of its scheme. For any other request the answer is `403`. The extension then starts nothing and changes no cookie.

#### Scenario: A pick from another site
- **WHEN** a login submission with `sso_tenant` arrives with an `Origin` that is not the origin of Login UI
- **THEN** the response is `403`
- **AND** the tenant of the flow stays the same

## MODIFIED Requirements

### Requirement: Only Login UI submits the `byo-sso` provider
Login UI MUST remove the nodes of the provider from every login, registration and settings flow that it returns. The nodes of the provider have group `oidc` and value `byo-sso`:

- the `provider` submit of a login or registration flow
- the `link` and `unlink` submits of a settings flow

Login UI MUST refuse a browser submission that names the provider with `403` "Provider not allowed", and MUST NOT pass that submission on to Kratos. These submissions name the provider:

- `provider=byo-sso` on a login or registration flow
- `link=byo-sso` or `unlink=byo-sso` on a settings flow

The extension MUST read a submission in the same way as the handler reads it afterwards. The handler decodes the JSON object that the body starts with into a struct. This step matches a field name whatever its case. Of 2 fields that differ only in case, it takes the later field. Thus the extension reads the top-level fields of that object whatever their case, but the keys inside `traits` stay exact.

The extension MUST refuse with `400` a login, registration or settings submission in which 2 top-level fields are equal when case is ignored. This rule applies to the fields in the body of the submission and to the fields in its query. It does not apply to a name that a form body or the query repeats exactly. Of these fields the extension reads the first, as the handler does.

#### Scenario: Crafted login submission
- **WHEN** the browser posts `{"method": "oidc", "provider": "byo-sso"}` to `POST /api/kratos/self-service/login`
- **THEN** the response is `403`
- **AND** Login UI does not pass the submission on to Kratos

#### Scenario: The field in another case
- **WHEN** the browser posts `{"method": "oidc", "Provider": "byo-sso"}`
- **THEN** the response is `403`

#### Scenario: A field named twice
- **WHEN** the browser posts `{"provider": "google", "Provider": "byo-sso"}`
- **THEN** the response is `400`
- **AND** Login UI does not pass the submission on to Kratos
