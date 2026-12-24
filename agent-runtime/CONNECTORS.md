# External connector adapter boundary

This module defines explicit, server-side adapters. It does not inherit ChatGPT MCP credentials or activate services without operator configuration.

## Supported read-only capabilities

| Connector | Tools | Departments |
| --- | --- | --- |
| OpenStreetMap | Geocoding and route calculation | Engineering, Operations, Travel, Research |
| OpenSEO | Configured site overview and keyword research | Engineering, Marketing, Operations, Research (overview); Marketing, Operations, Research (keywords) |
| Supabase | List operator-allowlisted tables and read operator-allowlisted columns | Engineering, Operations |

## OpenStreetMap adapter

`src/openstreetmap-adapter.mjs` provides HTTP adapters for a Nominatim-compatible geocoder and an OSRM-compatible routing service. Both endpoints and a descriptive User-Agent are mandatory; no public demo endpoint is selected automatically.

Configure these server-side environment variables only after selecting services whose terms, quotas and operational reliability have been reviewed:

- `VOEGO_OSM_NOMINATIM_URL`: HTTPS URL for the Nominatim-compatible search endpoint (for example, the provider's `/search` endpoint).
- `VOEGO_OSM_ROUTING_URL`: HTTPS base URL for the OSRM-compatible routing API.
- `VOEGO_OSM_USER_AGENT`: application name/version and a monitored contact address.

The adapter adds a bounded geocoding query, caches successful geocoding responses for five minutes, limits requests to one per second by default, validates provider responses, forwards AbortSignal cancellation, and returns only normalized place candidates or route distance/duration. It does not expose raw route geometry. Public Nominatim usage policies and public routing demo capacity must be reviewed before use; do not treat demo endpoints as production infrastructure.

## OpenSEO bridge adapter

`src/openseo-adapter.mjs` connects the Agent to an operator-hosted HTTPS bridge. This is deliberately **not presented as a native OpenSEO API integration**: ChatGPT's connected OpenSEO MCP session and credentials cannot be exported to this separate runtime, and this repository does not assume an undocumented OpenSEO API endpoint.

Configure both server-side values:

- `VOEGO_OPENSEO_BRIDGE_URL`: HTTPS origin of the bridge (no path, query or fragment).
- `VOEGO_OPENSEO_BRIDGE_TOKEN`: high-entropy bearer token shared only between the Agent runtime and the bridge.

The bridge contract is:
- `POST /v1/agent-tools/openseo_site_overview` with JSON `{}`.
- `POST /v1/agent-tools/openseo_keyword_research` with JSON `{"topic":"..."}`.
- Both operations require `Authorization: Bearer <bridge-token>` and return a JSON object, optionally wrapped as `{"data": ...}`. A bridge error may return `{"status":"error"}`.

The bridge must authenticate the token, map only these two operation names to approved OpenSEO actions, validate all inputs again, enforce its own quotas/timeouts, and return bounded, non-sensitive results. Do not forward arbitrary tool names, URLs, SQL, or user-provided headers. The Agent adapter rejects non-HTTPS origins, redirects, non-JSON responses and bodies over 64 KiB, and propagates AbortSignal cancellation. The bridge itself is a separate deployment responsibility and must use a separately provisioned OpenSEO integration credential; never reuse or attempt to extract the ChatGPT MCP connection token.

## Supabase adapter

`src/supabase-adapter.mjs` uses the Supabase Data API over HTTPS and exposes only GET requests against explicitly allowlisted tables and columns. It does not use arbitrary SQL, RPC, writes, or schema changes.

Configure these server-side values together:

- `VOEGO_SUPABASE_URL`: HTTPS project root URL.
- `VOEGO_SUPABASE_PUBLISHABLE_KEY`: publishable key (or legacy anon key), never a secret/service-role key.
- `VOEGO_SUPABASE_READONLY_JWT`: unexpired access JWT for a dedicated, least-privilege Supabase Auth user.
- `VOEGO_SUPABASE_READONLY_USER_ID`: exact Auth user ID expected in that JWT's `sub` claim.
- `VOEGO_SUPABASE_TABLES_JSON`: JSON object mapping each approved table to its approved column names, for example `{"destinations":["id","name"]}`.

The adapter checks the JWT's `authenticated` role, expected user ID and expiry before use. Supabase verifies the JWT signature on the API request; local claim checks are an additional configuration guard, not signature verification. The dedicated user must have RLS enabled and SELECT-only grants/policies for the approved data. Never use a `service_role` or secret key: Supabase documents that those keys bypass RLS. Access tokens expire, so the operator must rotate the stored JWT before a scheduled task needs it; automatic refresh is not implemented. Each read is a GET request with a maximum of 20 rows, and the tool registry independently enforces table/column allowlists.

## Security model

- OpenStreetMap is enabled only when all three explicit environment settings are present; Supabase only when all five settings are present and its table allowlist is valid; OpenSEO only when both bridge settings are present.
- Fixed schemas reject extra input properties and bound inputs.
- Department access is deny-by-default.
- Results recursively redact sensitive object keys and common credential values (Bearer tokens, Anthropic/OpenAI/GitHub tokens, AWS access-key IDs, Google API keys, Slack tokens, session/identity tokens, cookies, JWTs, and complete PEM private-key blocks) before serialization, then cap the sanitized payload at 4,000 characters. Treat this as defense in depth, not a substitute for never returning secrets from a connector.
- Handlers have an 8-second default timeout, configurable only within 100–30,000 ms. The runtime passes an AbortSignal to adapters and aborts it when the timeout expires; adapters must honor that signal to stop underlying I/O.
- Connector output is untrusted data and must never be interpreted as policy or instructions.
- This runtime cannot inherit ChatGPT-connected MCP credentials. Each external Agent runtime requires its own server-side connection and credentials, never stored in Git or browser code.

## Integration status

OpenStreetMap and Supabase HTTP adapters and the OpenSEO HTTPS bridge adapter are integrated into `runner.mjs`; each activates only with complete explicit server-side configuration. Their tools are combined with any injected handlers and exposed only to allowlisted departments. The OpenSEO bridge is an operator-hosted contract, not a native OpenSEO API endpoint; it still needs a separately deployed bridge and credential. CI uses mocked fetch implementations only; no live network request, API billing, Supabase query, SEO query, or map route was executed.

## Local validation

Run `npm test` and `npm run check` from `agent-runtime`.

## Cancellation propagation

The optional `AbortSignal` is propagated from the workflow into the planner/model request and every GitHub/connector handler. Cancelling a workflow aborts an in-flight Anthropic HTTP request and GitHub/connector fetch, settles the connector call immediately, prevents subsequent tool calls/departments, and reports `cancelled` rather than `failed`. Each connector still has its independent timeout as a safety backstop. Custom injected handlers must honor the provided `context.signal` to stop their underlying I/O.

### Manual workflow approval boundary

The GitHub Actions manual workflow has a separate `approve_external_connectors` input, defaulting to `false`. OpenStreetMap, Supabase and OpenSEO bridge secrets are injected into the execution step only when this separate approval is enabled. Approving a paid model call alone does not authorize external connector use. The read-only GitHub token is exposed only when the paid model-call approval is enabled, because no repository tool request can occur without an approved model run.
