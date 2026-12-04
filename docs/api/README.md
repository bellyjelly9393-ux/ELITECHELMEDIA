# Operation Backbone — public API contracts

## Pilot

- Contract: [openapi.json](./openapi.json) (OpenAPI 3.0.4).
- Source: [legacy playoff handler](../../api/lgchl-playoffs.js), [public serializer](../../lib/lgchl-playoff.mjs), [saved fixture](../../assets/lgchl/playoffs/s55.json).
- Scope: GET and HEAD /api/lgchl-playoffs. Source-derived, not a live deployment guarantee.
- The example server is localhost:3000, not a running service.

## Use Swagger

Open https://editor.swagger.io/ and paste the contents of openapi.json. Inspect the operations and validation feedback. Only run requests against a locally started compatible service. For a future hosted documentation portal, disable interactive requests by default and keep private operations out of the public contract.

## Engineering rules

1. Inventory and verify the current migration commit before adding endpoints.
2. Document implemented paths, methods, request and response schemas, authentication, errors, and freshness semantics. Do not invent routes.
3. Keep staff/internal specifications in private storage. Never put secrets, signed URLs, credentials, or private examples in this public repository.
4. Preserve existing runtime behavior. Do not change routing, authorization or deployment configuration as part of documentation work.
5. Validate specs with a full OpenAPI validator, then test actual responses in an authorized local runtime. Test success, failure, and stale-data cases.
6. Add an inexpensive CI validation step after reviewing workflow triggers and existing build budgets.
7. Do not grant AI agents write access through this contract; introduce individually authorized tools separately.

## Verification status

Eight ad hoc structural and saved-fixture checks passed: JSON/version, GET/HEAD, status definitions, nonempty leagues, numeric team IDs, string league IDs, freshness field types, and local schema reference resolution. These are not complete OpenAPI conformance tests or live HTTP tests. Swagger rendering, runtime validation, and Cloudflare route parity are pending. Nested bracket schemas remain deliberately permissive.

Next: reconcile the latest migration source with GitHub, identify the real same-origin leaderboard route, document it, and validate it against fixtures and the authorized local runtime.
