# Architecture decision: GitHub-first Agent runtime

**Status:** Accepted for the first implementation milestone  
**Scope:** VOEGO AIR internal Agent  
**Supersedes:** The Vercel Eve / Vercel Connect runtime proposal in the unmerged Agent PRs

## 1. Execution model

Use GitHub Actions as a bounded task runner. Each run receives a finite task, performs only the capabilities explicitly enabled for that run, records a result, and exits.

GitHub Actions is not a persistent daemon. The first milestone therefore supports manual, bounded work. A recurring schedule is intentionally deferred until model spend, task quality, failure recovery, and operating limits have been tested.

GitHub documents that each job receives a repository-scoped `GITHUB_TOKEN`, with permissions controlled by the workflow's `permissions` block. The initial workflow must use least privilege and start read-only. A future write-enabled job must request only the exact scopes it needs.

Important GitHub behavior: events caused by the repository's `GITHUB_TOKEN` generally do not start new workflow runs (with documented exceptions). The design must not assume that a commit created by the Agent will automatically trigger another workflow or a GitHub Pages build.

## 2. Components

1. **Orchestrator** — accepts a bounded task and applies run limits.
2. **Department router** — routes work to one of the eight official departments:
   - Engineering
   - Finance
   - Marketing
   - Customer Support
   - Travel
   - Legal
   - Operations
   - Research
3. **Model adapter** — provider-neutral interface; Anthropic first, Gemini later after independent API verification.
4. **Context loader** — reads only the repository files and task context needed for the current job.
5. **Policy engine** — classifies requested actions and blocks unauthorized high-impact work.
6. **GitHub adapter** — initially read-only; later may create a dedicated branch and pull request when separately approved.
7. **Audit reporter** — records a per-run execution ID, status, participating departments, model identifier and allowlisted token usage when available, timestamps, and duration. It deliberately excludes the original task, model responses, tool payloads, credentials, raw errors, changed-file lists, and approval secrets; GitHub Actions writes the safe summary to `GITHUB_STEP_SUMMARY`; the formatter validates each field again and prevents Markdown injection from malformed audit data.

## 3. Autonomy and approvals

The initial operating level is **assisted**. The Agent may analyze and propose. It must not perform external writes.

Future progression:

- **Assisted:** analyze, plan, draft, and report.
- **Semi-autonomous:** make isolated changes on a dedicated branch and open a pull request after explicit per-run authorization.
- **Controlled autonomous:** run pre-approved low-risk maintenance within strict budgets and allowlists.

Always approval-gated: merge, production deploy, billing or subscription changes, domain/DNS changes, external customer communications, contracts, financial transactions, destructive database changes, credential changes, and affiliate/commission activation.

A model response is never itself an approval. Approval must come from a trusted human-controlled workflow input or environment protection.

## 4. Model routing and cost controls

Model IDs must be configuration, not code assumptions. The official Anthropic model overview currently lists Claude Opus 5.6, Sonnet 5.6, Haiku 5.5, and Fable 5.2. Use a lower-cost model for routine routing and drafting; reserve more capable models for tasks that justify the added cost. Exact model and pricing must be rechecked before enabling paid calls.

The runtime must enforce:
- Maximum output tokens per request.
- Maximum number of model turns per run.
- Maximum wall-clock runtime.
- Explicit opt-in before any paid API call.
- No retry loop that can create unbounded charges.
- No model call when the API secret is absent.

The Anthropic account currently has an API key created but no credit purchase was made. Therefore, do not run live API tests or enable scheduled model calls yet.

## 5. Security

- Store `ANTHROPIC_API_KEY` only as a GitHub Actions secret or a later server-side secret.
- Never expose secrets to pull-request code from forks.
- Never print request headers, environment dumps, tokens, or raw secret-bearing errors.
- Give each job the minimum `GITHUB_TOKEN` permissions required.
- Separate read-only analysis from write-enabled jobs.
- Treat repository content, issues, pull requests, external pages, and model output as untrusted data.
- Validate every proposed path and action against an allowlist.
- Do not execute arbitrary shell commands returned by a model.
- Require human review of all generated code through pull requests.

## 6. Migration plan

1. Establish this GitHub-first architecture and policy tests.
2. Implement a read-only task runner with bounded Anthropic requests, but keep paid execution disabled by default.
3. Add GitHub read access with a least-privilege token.
4. Add branch and pull-request creation behind an explicit approval gate.
5. Add the eight department prompts and routing rules.
6. Add evaluations, audit records, rate limits, and cost budgets.
7. Add isolated read-only external connector adapters with per-department allowlists and mock-based tests.
8. Run controlled model tests only after explicit approval and after the Anthropic account has credits.
9. Consider recurring schedules only after the manual workflow is stable.
10. Evaluate a persistent runtime only if bounded jobs cannot meet a demonstrated requirement.

## 7. External connector boundary

The connector catalog defines read-only capabilities for OpenStreetMap, OpenSEO, Supabase, Meta Ads Insights, Meta Ad Library and Google Ads and is integrated into the model loop through a composite registry. Each adapter remains disabled until all required server-side settings are supplied and the separate external-connector approval is enabled. The OpenSEO bridge must be separately deployed and provisioned. No ChatGPT MCP credentials are inherited. Supabase reads require a dedicated authenticated user, RLS/SELECT-only permissions and explicit table/column allowlists; they never accept arbitrary SQL or use service-role keys. Every connector is restricted by department, validates inputs, limits results and receives an AbortSignal that is triggered at timeout. Adapters must honor the signal to stop underlying I/O. See [CONNECTORS.md](./CONNECTORS.md) for the operational contract.

## References

- [GitHub Actions GITHUB_TOKEN](https://docs.github.com/en/actions/concepts/security/github_token)
- [GitHub Actions token authentication](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token)
- [GitHub Actions workflow permissions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
- [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use)
- [Anthropic Claude model overview](https://platform.claude.com/docs/en/models/overview)


## Multi-department workflows

The runtime exposes `runWorkflow({ tasks, ...options })` for a validated sequential workflow of up to eight department-specific tasks. Each task must name one of the eight official departments and contain only its task description. The orchestrator executes one department at a time, aggregates usage, honors cancellation between steps, bounds each result and stops immediately on approval-required, failure or limit states. It does not silently decompose a natural-language request or bypass the paid-call approval gate; workflow tasks must be explicitly supplied by the caller.


## Automatic workflow planning

The runtime also exposes `runAutonomousWorkflow({ task, maxDepartments = 4, ...options })`. After the explicit paid-call gate is satisfied, a planner model call proposes an ordered JSON plan, which is strictly validated against the eight official departments, unique department names and task-size limits before any work starts. The workflow then executes the approved plan sequentially through the same department-specific runtime. Invalid plans execute zero steps; execution stops on approval-required, failure, cancellation or limit states. `maxDepartments` can be set from 1 to 8. Planning and execution both consume model usage, which is aggregated in the result. A shared `maxModelCalls` budget defaults to 12 and is bounded from 2 to 33 across planning and all departments. When exhausted, execution stops before another provider call. No automatic workflow is started by GitHub Actions.

## Cancellation and failure recovery

The same optional `AbortSignal` now flows from the workflow orchestrator through each department, model call and GitHub/connector execution. The Anthropic adapter aborts the HTTP request on caller cancellation while preserving its own request timeout. Connector execution races caller cancellation against its bounded timeout and aborts the handler signal. The orchestrator races each active department against caller cancellation, returns a distinct `cancelled` state promptly even if a custom task promise does not settle, does not start subsequent departments, and does not misclassify an aborted in-flight step as an ordinary failure. The underlying operation itself stops only when its injected client or handler honors the supplied signal. Injected provider clients and custom connector handlers must honor the signal contract.

The CLI entry point also converts process `SIGINT` and `SIGTERM` into the same cancellation signal and removes its listeners after completion, allowing the provider and connector adapters to abort their in-flight requests before the process exits.

## Read-only code change proposal gate

Engineering can ask the model to validate a bounded proposal through `github_review_change_proposal`. The gate accepts up to six complete `.mjs` files under `agent-runtime/src/` or `agent-runtime/docs/`, caps individual and aggregate size, rejects common credential patterns and unsafe/duplicate paths, and flags risky execution primitives or source changes without corresponding tests. It returns only a human-review summary and file metadata, never file contents. It is exposed only to Engineering and is classified as a draft action. It cannot write files, create branches, open pull requests, merge, or deploy. Every result remains `review_required`.

## GitHub write adapter readiness

A separately constructed GitHub change client is available for controlled engineering workflows. It can create task branches from `main`, write text files only beneath `agent-runtime/`, and open draft pull requests targeting `main`. Every write method requires the literal `humanApproved: true`; branch names, paths, commit messages, pull request metadata, file size, and common credential patterns are validated before requests are sent. The client rejects non-404 read failures instead of treating them as missing files.

GitHub API requests use a bounded timeout (10 seconds by default, configurable only from 1 to 30 seconds) and accept an optional `AbortSignal` so caller cancellation reaches in-flight requests. This client is a prepared capability, not an enabled capability in the current manual Agent workflow: the workflow remains read-only, and no repository write token or write permission is granted to ordinary task runs. Merge and production deployment remain blocked.


## Marketing specialist layer

Marketing is implemented as six specialist profiles under the existing department and shared orchestrator, not as six isolated agents or runtimes. The profiles cover paid traffic, market intelligence, copywriting, creative production, performance analysis and optimization. Bounded keyword routing selects one specialist for a Marketing task; an explicit specialist ID can override the router. Ambiguous requests fall back to the Performance Analyst and disclose fallback confidence.

Specialist instructions inherit the global safety prompt and Marketing department policy. They require evidence and source/date context, prohibit copying third-party creative, unsupported outcome guarantees and all campaign actions that can spend money. No specialist can publish, activate, pause or change budgets. These capabilities require separate official API adapters, permissions and human approval gates.

The pure metrics module validates finite non-negative inputs and computes CTR, CPC, CPM, CPA, ROAS, net revenue and contribution after variable costs and media spend. Undefined denominators yield null. It does not infer currency, attribution or data provenance. The creative test planner treats a 30–40 asset first batch as an optional planning reference and returns no production or publication authorization.

Meta Ads Insights, Meta Ad Library and Google Ads now have read-only adapter implementations with strict schemas and mocked tests, but no real account connection is established until the operator provisions the required server-side credentials, verifies provider permissions and separately approves external connector use. Image/video/voice generation and sales-platform integrations remain future work.


## Execution journal and recovery boundary

A privacy-minimized JSONL journal records a start event before a manual run and a terminal event after completion or handled failure. The record excludes task text, model output, tool payloads, credentials and raw errors. The GitHub Actions manual workflow uploads the journal as a run-specific artifact with a 90-day retention request; actual retention remains subject to GitHub repository and organization policy. If a run is interrupted after its start event, the artifact can help identify it as incomplete.

This does not create a persistent daemon, durable database, automatic resume, or exactly-once execution guarantee. No task payload is stored for replay. An operator reviews the failed/interrupted GitHub run and manually starts a new attempt, which has a distinct run-attempt identifier. The journal is opt-in and only enabled in the approved manual workflow.

The cost ledger aggregates only model usage and USD estimates calculated from explicit operator-supplied pricing for the exact reported model. Unknown prices are counted as unpriced; no provider rates are embedded or inferred. These values are estimates, not billing records.

## Google Ads read-only reporting

The Marketing/Finance connector catalog includes a bounded Google Ads campaign Insights reader. It uses fixed GAQL queries, OAuth refresh-token exchange, an explicit customer allowlist, a 90-day report window and an eight-campaign page cap with a numeric keyset cursor. It reads account currency/timezone and campaign impressions, clicks, cost micros, conversions and conversion value. The adapter is registered only when server-side credentials are complete and the independent external-connector approval is true. It performs no mutations. The Google Cloud project must have the Google Ads API enabled, the correct project-based production access level and reporting permissible use; the OAuth scope is `https://www.googleapis.com/auth/adwords`. Developer tokens were sunset in September 2026, so the adapter does not send a developer-token header. See `CONNECTORS.md` for the complete contract.