# External connector adapter boundary

This module defines explicit, server-side adapters. It does not inherit ChatGPT MCP credentials or activate services without operator configuration.

## Supported read-only capabilities

| Connector | Tools | Departments |
| --- | --- | --- |
| OpenStreetMap | Geocoding and route calculation | Engineering, Operations, Travel, Research |
| OpenSEO | Configured site overview and keyword research | Engineering, Marketing, Operations, Research (overview); Marketing, Operations, Research (keywords) |
| Supabase | List operator-allowlisted tables and read operator-allowlisted columns | Engineering, Operations |
| Meta Ads Insights | Read campaign-level reporting and account currency/timezone | Marketing, Finance |
| Meta Ad Library | Search bounded public archive metadata | Marketing, Research |
| Google Ads | Read campaign reporting through OAuth and fixed GAQL queries | Marketing, Finance |
| Skyscanner | Live flight search through Flights Live Prices v3 | Travel (only) |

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


## Skyscanner Flights Live Prices adapter

`src/skyscanner-flights-adapter.mjs` implements the documented v3 `/search/create`, `/search/poll/{sessionToken}` and itinerary refresh flow. The runtime exposes `skyscanner_flights_search` only to the Travel department, and only when both conditions are true:

- `VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS=true` (the independent connector approval gate).
- `SKYSCANNER_API_KEY` is configured in the server-side environment.

The manual Agent workflow injects `SKYSCANNER_API_KEY` only after `approve_external_connectors=true`; it is not available to the static website, other departments, or job-level environment. Skyscanner's API requires a commercial application and approval. An environment secret alone does not prove that the account has API access.

The Travel-only `skyscanner_autosuggest_places` tool resolves city and airport names to official Skyscanner entity IDs. The `skyscanner_flights_search` tool accepts exactly one IATA code or entity ID per endpoint, dates, passenger counts, cabin, market, locale and currency. It bounds polling to eight attempts and returns the shared normalized travel inventory contract plus a short-lived opaque `searchRef`. The `skyscanner_refresh_prices` tool accepts only that `searchRef` and an itinerary ID returned by the same search; the original supplier session token stays server-side. Flight results also preserve bounded leg and segment details, including local airport departure/arrival times, stop counts, carriers and flight numbers. The adapter ranks results deterministically by lowest quoted price, then fewer stops, then shorter total duration; missing metrics are placed last. The API returns airport-local times, so the adapter does not apply timezone conversion or recalculate durations. It uses the documented itinerary refresh create/poll endpoints with a bounded polling loop. Refreshed quotes are time-stamped and do not guarantee continued availability or a final checkout price. This adapter cannot book, change, cancel or pay.

CI uses a mocked HTTP response and verifies that the API key is injected only after the external connector approval. No live Skyscanner API call is performed by tests.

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


## Meta Ads and Meta Ad Library — read-only adapters (implemented, disabled by default)

Official references reviewed on 2026-12-23:

- [Meta Ads Insights API](https://developers.facebook.com/docs/marketing-api/insights/): reporting metrics are read from ad account, campaign, ad set or ad objects. The documented reporting permission is `ads_read`; conversion measurement also depends on the advertiser's configured Pixel/Conversions API events.
- [Meta Ad Library API — Ads Archive](https://developers.facebook.com/docs/graph-api/reference/ads_archive): the archive endpoint is read-only and searches archived ads. The current reference documents keyword search, country, delivery dates, media type, publisher platform, page IDs and pagination. Searches are language-sensitive; query terms should be supplied in the language of the ads.
- [Meta Business Asset Management permissions](https://developers.facebook.com/docs/business-management-apis/business-asset-management/overview): account discovery and management require the corresponding Business/Ads permissions.

Planned separation:

1. `meta_ads_read`: read ad-account metadata and Insights only; require an app, a dedicated least-privilege token, explicit account allowlist and `ads_read`.
2. `meta_ad_library_search`: query the official Ads Archive endpoint only; constrain country, query length, date range, result count and pagination; persist source URL and retrieval timestamp. Do not infer competitor spend, conversion or profitability from archive presence or creative duration.
3. `meta_ads_write`: a future, separate adapter for campaign/ad-set/ad creation or edits. It must not be registered in the read-only catalog. It requires `ads_management`, explicit account and action allowlists, a separate approval gate for every spend-impacting operation, idempotency and an audit record. It remains unimplemented.

The first Meta milestone must be read-only. Token scopes and app access level must be validated against the actual VOEGO AIR account before any live request. Never put access tokens in Git, browser code, issues, logs or artifacts. ChatGPT MCP connections do not supply credentials to this runtime.

## Google Ads — original integration plan and current status

Official references reviewed on 2026-12-23:

- [Google Ads API access levels and permissible use](https://developers.google.com/google-ads/api/docs/api-policy/access-levels): API access is controlled by the Google Cloud project and its approved access level. Test access is limited to test accounts; production access requires an approved level. Reporting-only use and ad creation/management are separate permissible-use categories at the relevant access level.
- [Google Ads API OAuth 2.0](https://developers.google.com/google-ads/api/docs/oauth/overview): use OAuth 2.0 credentials from the same Google Cloud project where the Ads API is enabled and access has been approved. Select single-user, service-account or multi-user flow based on who owns and authorizes the accounts.

Google sunset developer tokens on September 9, 2026. The implemented adapter therefore uses project-based access levels and does not send a developer-token header. The API endpoint is pinned to the current major version v26 (minor v26.3).

Planned separation:

1. Reporting adapter: read-only Google Ads reporting queries, bounded date windows, customer/account allowlists and normalized currency/time-zone metadata.
2. Management adapter: separate from reporting; not implemented and requires a dedicated approval workflow for all budget or campaign mutations.

## Shared advertising data contract

Every imported campaign snapshot must preserve: provider, account identifier (pseudonymized where possible), campaign/ad-set/ad identifiers, reporting period, account timezone, currency, retrieval timestamp, attribution setting/window when available, source API/version, raw-versus-normalized provenance and completeness/pagination state.

Never combine values from different currencies, account timezones or reporting windows without explicit normalization. Keep platform-attributed conversion value distinct from reconciled sales revenue. Record refunds, chargebacks, upsells, downsells, variable costs and gross margin from the sales/finance source rather than inferring them from ad-platform ROAS. Missing metrics remain null; zero must mean a measured zero, not missing data.

Meta and Google Ads adapters are implemented as read-only capabilities but remain disabled unless the operator supplies server-side credentials and independently approves external connector use. No credentials were added and no live API request was made.


The shared campaign snapshot contract is implemented in `src/marketing-data.mjs`. It requires provider/account/campaign identity, reporting period, IANA timezone, currency, retrieval timestamp, pagination completeness and an explicit metric object. Missing metrics remain null. Aggregation is rejected across different providers, accounts, periods, timezones, currencies or attribution windows, and duplicate campaign IDs are rejected to prevent double counting. An aggregate is marked incomplete when any source page is incomplete or any metric is missing. Date-only values and UTC retrieval timestamps are checked against the real calendar, so impossible dates such as February 30 are rejected before aggregation. This module is a normalization boundary only; it does not fetch Meta or Google data.


### Meta Ads Insights read-only adapter (implemented, disabled by default)

`src/meta-ads-adapter.mjs` provides one fixed operation: campaign-level Insights for an explicitly allowlisted ad account. It performs a GET for account currency/timezone and a GET for campaign Insights, uses a pinned Graph API version, sends the access token only in the Authorization header, bounds report windows to 90 days and page size to 100, caps response bodies, validates the returned account metadata, and normalizes each campaign through the shared campaign snapshot contract. If the API indicates more pages, the result is explicitly marked incomplete; the adapter does not silently treat the first page as a complete report.

Required server-side settings:

- `VOEGO_META_ACCESS_TOKEN`: dedicated token with the minimum approved read permission (for Insights, `ads_read`).
- `VOEGO_META_GRAPH_API_VERSION`: pinned version such as `v27.0`; recheck supported versions before deployment.
- `VOEGO_META_AD_ACCOUNT_IDS_JSON`: JSON array of exact allowed account IDs, such as `["act_123456789"]`.

The adapter is only registered when all three settings are valid and `VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS=true` is independently approved. The connector is available only to Marketing and Finance. The operation is GET-only; there is no campaign creation, activation, pausing or budget mutation. CI uses mocked HTTP responses only. No Meta credential was added and no real Meta request was made.

### Meta Ad Library search adapter (implemented, disabled by default)

`src/meta-ad-library-adapter.mjs` exposes bounded, read-only searches against the official `/ads_archive` endpoint. It validates query length, country allowlist, ad-type/media enums and result limit; uses a separately configured token; caps response size; returns a bounded projection of creative metadata and snapshot links; and marks pagination availability. It deliberately states that archived creative presence, duration or wording does not prove ad spend, conversions or profitability.

Required server-side settings:

- `VOEGO_META_AD_LIBRARY_ACCESS_TOKEN`: dedicated token for the Ad Library API access granted to the app.
- `VOEGO_META_GRAPH_API_VERSION`: pinned Graph API version, shared with the Insights adapter.
- `VOEGO_META_AD_LIBRARY_COUNTRIES_JSON`: JSON array of allowed ISO country codes, such as `["BR"]`.

The tool is exposed only to Marketing and Research and only when the separate external-connector approval is enabled. It is not bundled into the Insights token and no eligibility is assumed: the operator must confirm that the Meta app and token are authorized for the requested archive data. The adapter never creates or modifies ads. Tests use mocked responses only; no live Ad Library request was made.


### Google Ads reporting adapter (implemented, read-only, disabled by default)

\`src/google-ads-adapter.mjs\` uses the Google Ads REST \`GoogleAdsService.Search\` endpoint with fixed GAQL reporting queries. It obtains a short-lived OAuth access token by exchanging a server-side refresh token, reads customer currency and timezone, and fetches campaign-level impressions, clicks, cost, conversions and conversion value. It converts \`cost_micros\` into the account currency's major unit, preserves reporting dates and timezone, normalizes each campaign through \`src/marketing-data.mjs\`, limits date windows to 90 days and returns at most eight compact campaign rows per page to stay within the Agent's 4,000-character tool-result budget. It uses a numeric campaign-ID keyset cursor (`afterCampaignId` / `nextAfterCampaignId`) to fetch subsequent pages and marks incomplete pages explicitly. It never sends a mutation request.

Required server-side settings:

- \`VOEGO_GOOGLE_ADS_CLIENT_ID\`: OAuth client ID from the approved Google Cloud project.
- \`VOEGO_GOOGLE_ADS_CLIENT_SECRET\`: OAuth client secret.
- \`VOEGO_GOOGLE_ADS_REFRESH_TOKEN\`: refresh token authorized for the Google Ads scope.
- \`VOEGO_GOOGLE_ADS_API_VERSION\`: pinned major version, currently \`v26\` (the latest minor release is v26.3; REST endpoint paths use the major version).
- \`VOEGO_GOOGLE_ADS_CUSTOMER_IDS_JSON\`: JSON array of exact ten-digit customer IDs without hyphens.
- \`VOEGO_GOOGLE_ADS_LOGIN_CUSTOMER_ID\`: optional ten-digit manager customer ID, without hyphens, when access is routed through an MCC.

The adapter exchanges refresh credentials at \`https://oauth2.googleapis.com/token\` and sends only the short-lived access token in the Google Ads API Authorization header. It does not send a developer-token header: Google sunset developer tokens on September 9, 2026, and API access levels are now tied to the Google Cloud project. Confirm that the same Cloud project owns the OAuth credentials, has the Google Ads API enabled, has the required production access level and permissible use, and is authorized for the intended customer accounts. OAuth must include \`https://www.googleapis.com/auth/adwords\`. Access tokens are short-lived; the adapter refreshes one per tool invocation. No token is written to the journal or logs.

The tool is available only to Marketing and Finance, only when all settings are valid, and only when \`VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS=true\` is independently approved. The Google Cloud project access level determines whether production account reporting is permitted; test access alone cannot query live production accounts. CI uses mocked OAuth and API responses only. No real Google OAuth exchange, reporting request, credential or account access was performed.

The read-only connector is not a campaign manager. Creating, pausing, editing, enabling or changing budgets remains a separate future adapter and is not present in the tool catalog.


### Execution journal and recovery inspection

The runner writes one JSONL file per execution ID, containing only safe lifecycle events and metadata. \`readExecutionJournal\` validates each line and enforces 10 MB/10,000-event bounds. \`classifyExecutionRecovery\` marks executions whose latest event is \`started\` as \`interrupted_needs_review\`; it does not replay them. \`node src/runner.mjs --inspect-history <filename.jsonl>\` inspects a file from the configured journal directory (default \`.agent-history\`) and prints a privacy-safe recovery report. Artifact storage is provided by GitHub Actions with 90-day retention; this is not a durable database and does not automatically resume an interrupted task.


### VOEGO AIR creative brief batch

The deterministic Marketing module can generate 30–40 reviewable creative briefs across seven angles (value clarity, planning friction, discovery, decision support, process transparency, seasonal planning and objection handling) and six Meta/Google formats. The default batch is 36. Each item includes a test hypothesis and explicit proof requirement. This is a brief generator, not an image/video generator or campaign publisher. All assets and claims require human review.


### Cross-platform campaign aggregation

\`aggregateCampaignSnapshotsByScope\` groups normalized campaign records only when provider, account, date range, timezone, currency, attribution window and API version match. Meta and Google results remain separate groups even when they share the same currency. This prevents accidental cross-provider, cross-account or cross-currency summation. Missing metrics and incomplete pagination propagate to the group summary; duplicate campaign IDs within a group are rejected.


Campaign snapshot reporting can derive CTR, CPC, CPM, CPA and platform-attributed ROAS using \`calculateSnapshotPerformance\`. Any missing source metric or zero denominator produces \`null\`, not a fabricated zero or ratio. ROAS is explicitly labelled as platform-attributed conversion value; it is not reconciled revenue, contribution margin or profit. Profitability remains unavailable until verified sales, refunds and variable-cost data are supplied.


\`buildMarketingPerformanceReport\` produces a cross-platform report with one summary per compatible scope. It never combines Meta and Google totals or mixes currencies/accounts/attribution windows. The overall status becomes \`partial_data\` whenever a source metric is missing or pagination is incomplete.


### Optimization review gates

\`evaluateCampaignOptimization\` requires operator-supplied minimum conversion count and reporting-window length, plus explicit CPA/ROAS targets for a scale candidate. An optional maximum spend without conversions can trigger \`pause_review\`, which is only a human-review recommendation. Incomplete metrics, incomplete pagination or an undersized window return \`insufficient_data\`. The evaluator never pauses, activates or changes a budget.


### Local cross-platform campaign performance report

\`marketing_build_performance_report\` is a deterministic local tool exposed to Marketing and Finance; it does not require external connector approval. It accepts up to four complete report scopes, each containing up to 40 campaign rows, and builds normalized snapshots from Meta Ads, Google Ads or an explicitly identified manual import. The report keeps provider, account, currency, timezone, date range, attribution window and source API version isolated. It never creates a grand total across incompatible scopes. Missing metric fields remain null, malformed or negative provider metrics are rejected, incomplete pagination marks the scope partial, and platform-attributed ROAS is never described as profit or reconciled revenue.

To report on a paginated account, collect all campaign pages first, combine the unique campaign rows for that same scope, and mark \`paginationComplete=true\` only after the final page confirms there are no more results. Do not submit duplicate campaigns or mix different account/date/currency/attribution scopes into one report object. The output is bounded to four scopes and 80 campaign rows.


### Campaign optimization review (local, no mutations)

\`marketing_evaluate_campaign_optimization\` is available to Marketing and Finance without external connector approval. It requires one normalized campaign snapshot and an explicit policy with minimum conversion count, minimum reporting-window days, and at least one CPA, ROAS or no-conversion spend threshold. It returns \`scale_candidate\`, \`hold\`, \`pause_review\`, \`insufficient_data\` or \`review_required\`. A scale candidate requires both CPA and ROAS targets plus the configured conversion sample and complete reporting window. The tool never pauses, edits, publishes or changes a budget; every output sets mutation authorization to false and requires human review before any operational action.


## Travel search preparation — local and provider-neutral

`src/travel-search.mjs` provides a local `travel_prepare_search` tool to the Travel department. It prepares bounded Google Travel/Search links for flights, accommodation, experiences and car rental. The tool performs no network request and requires no external connector approval; it only validates the request and builds a URL for the traveler to open.

The input contract validates origin/destination text, real calendar dates, date order, passenger counts and room counts. It rejects unknown fields and control characters. The result explicitly reports `liveAvailabilityVerified: false`, `pricesVerified: false`, `bookingCreated: false` and `paymentTaken: false`. The traveler must confirm current fares, availability, baggage, cancellation rules and supplier terms directly with the provider.

This is a search handoff, not an inventory integration. It does not scrape supplier websites, claim real-time bookability, create reservations, store traveler identity documents, collect card details or process payments. Direct supplier APIs, affiliate tracking and booking/payment workflows remain separate future integrations that require provider contracts, server-side credentials, privacy review, idempotency, reconciliation and explicit human approval. The tool is exposed only to the Travel department.


## Limites de rede e validação de deep links

Cada chamada HTTP do adaptador recebe timeout próprio de 30 segundos por padrão, configurável entre 1 e 120 segundos. O timeout é combinado ao AbortSignal do chamador, e sinais com tipo inválido são rejeitados antes da requisição. O limite é aplicado tanto à criação/polling da busca quanto a operações auxiliares que reutilizam o mesmo cliente.

Deep links retornados pelo fornecedor são analisados com a API URL. São aceitos somente HTTPS válido, sem usuário/senha embutidos e sem hostname local, domínio interno ou endereço IP literal. Itinerários sem deep link seguro não são expostos no snapshot. Essa validação é uma defesa de navegação; não substitui revalidação de preço/disponibilidade no fornecedor.
