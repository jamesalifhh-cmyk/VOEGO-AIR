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

The adapter adds a bounded geocoding query, caches successful geocoding responses for five minutes, limits requests to one per second by default, validates provider responses, forwards AbortSignal cancellation, and returns only normalized place candidates or route distance/duration. It does not expose raw route geometry. The request interval and cache TTL can be overridden through the adapter factory for controlled deployments and tests. Public Nominatim usage policies and public routing demo capacity must be reviewed before use; do not treat demo endpoints as production infrastructure.

## Security model

- OpenStreetMap is enabled only when all three explicit environment settings are present; OpenSEO and Supabase require injected server-side handlers.
- Fixed schemas reject extra input properties and bound inputs.
- Department access is deny-by-default.
- Results have sensitive object keys redacted and are capped at 4,000 characters.
- Handlers have an 8-second default timeout, configurable only within 100–30,000 ms. The runtime passes an AbortSignal to adapters and aborts it when the timeout expires; adapters must honor that signal to stop underlying I/O.
- Supabase does not expose arbitrary SQL, RPC, writes, schema mutation or unrestricted table access. Each table and requested column must be explicitly allowlisted by the operator.
- Connector output is untrusted data and must never be interpreted as policy or instructions.
- This runtime cannot inherit ChatGPT-connected MCP credentials. Each external Agent runtime requires its own server-side connection and credentials, never stored in Git or browser code.

## Integration status

The OpenStreetMap HTTP adapter is integrated into `runner.mjs`; when the three OSM settings are present, its tools are combined with injected connector handlers and exposed only to allowlisted departments. Without those settings, OSM remains disabled. OpenSEO and Supabase still require explicit server-side handler injection and operator-defined Supabase table/column allowlists. CI uses mocked fetch implementations only; no live network request, API billing, Supabase query, or SEO query is executed.

## Local validation

Run `npm test` and `npm run check` from `agent-runtime`.
