## 1. Backend

- [x] 1.1 Verify the address before `JoinTenant` in `pkg/byosso/accept.go`, with a unit test.
- [x] 1.2 Keep the connection that the user links in `pkg/byosso/attempt.go` and `pkg/byosso/linking.go`, with a unit test.
- [x] 1.3 Refuse a cross-site pick in `pkg/byosso/handlers.go`, and leave the default port out of the origin in `pkg/byosso/helpers.go`, with unit tests.
- [x] 1.4 Count only recovery codes that are not used in `pkg/byosso/kratos.go`, with a unit test.
- [x] 1.5 Answer the error of the registration flow in `pkg/byosso/registration.go`, with a unit test.
- [x] 1.6 Run `go vet ./...` and `go test ./...`.

## 2. Frontend

- [x] 2.1 Handle the errors and the company sign-in on the second registration page in `ui/components/RegisterPassword.tsx`.
- [x] 2.2 Run ESLint and the TypeScript compiler.

## 3. Specification

- [x] 3.1 Update the requirements. Check with `openspec validate --all --strict`.
