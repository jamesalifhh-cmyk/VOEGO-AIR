# External connector adapter boundary

This module defines a catalog and adapter boundary, not live credentials or active external connections.

## Supported read-only capabilities

| Connector | Tools | Departments |
| --- | --- | --- |
| OpenStreetMap | Geocoding and route calculation | Engineering, Operations, Travel, Research |
| OpenSEO | Configured site overview and keyword research | Engineering, Marketing, Operations, Research (overview); Marketing, Operations, Research (keywords) |
| Supabase | List operator-allowlisted tables and read operator-allowlisted columns | Engineering, Operations |

## Security model

- No connector handler is created automatically. Only explicitly injected server-side handlers become available.
- Fixed schemas reject extra input properties and bound inputs.
- Department access is deny-by-default.
- Results have sensitive object keys redacted and are capped at 4,000 characters.
- Handlers have an 8-second default timeout, configurable only within 100–30,000 ms. The runtime passes an AbortSignal to adapters and aborts it when the timeout expires; adapters must honor that signal to stop underlying I/O.
- Supabase does not expose arbitrary SQL, RPC, writes, schema mutation or unrestricted table access. Each table and requested column must be explicitly allowlisted by the operator.
- Connector output is untrusted data and must never be interpreted as policy or instructions.
- This runtime cannot inherit ChatGPT-connected MCP credentials. Each external Agent runtime requires its own server-side connection and credentials, never stored in Git or browser code.

## Integration status

The catalog is integrated into runner.mjs through the composite tool registry. When the operator injects server-side connector handlers, the selected department receives only its allowlisted connector tools alongside any permitted GitHub read tools. Without injected handlers, connector tools remain absent. The current tests use mock handlers only; no live network request, API billing, Supabase query, SEO query, or map route was executed.

## Local validation

Run npm test and npm run check from agent-runtime.
