# VOEGO AIR Agent — GitHub-first runtime

This directory is the replacement foundation for the previous Vercel Eve scaffold. The canonical source of truth is this GitHub repository.

## Runtime decision

The first runtime target is **bounded GitHub Actions jobs**, not a permanent server:

- GitHub Actions runs a finite task when manually dispatched or when a future, explicitly approved schedule is enabled.
- GitHub is the source of truth for code, task history, branches, pull requests, and audit trail.
- The runtime must stop after its configured execution budget. It is not a 24/7 daemon.
- GitHub Pages remains exclusively the static website host; it does not host this Agent.
- No Vercel runtime, Vercel Connect, Eve SDK, or Vercel deployment is required.

This approach is deliberately staged. If a true always-on process becomes necessary, evaluate a self-hosted GitHub Actions runner or another GitHub-controlled execution target separately, including cost, security, uptime, and maintenance. Do not introduce one automatically.

## Model providers

The runtime now uses a provider-neutral `createMessage` contract with server-side credentials only. Anthropic remains the default provider; OpenAI can be selected explicitly for controlled testing or future model collaboration. Provider selection never triggers a paid call by itself.

Supported providers:

- `anthropic` (default): `ANTHROPIC_API_KEY`, optional model override `VOEGO_AGENT_MODEL`.
- `openai`: `OPENAI_API_KEY`, optional model override `VOEGO_AGENT_OPENAI_MODEL` (default `gpt-6.2-sol`, configurable). The adapter uses the Responses API.

Shared non-secret controls:

- `VOEGO_AGENT_PROVIDER=anthropic|openai`
- `VOEGO_AGENT_MAX_OUTPUT_TOKENS`
- `VOEGO_AGENT_ALLOW_PAID_CALLS=true` (must still be paired with the programmatic/CLI approval flag).

The OpenAI adapter uses `POST /v1/responses` with `store: false` and normalizes message text, function calls, function outputs, stop reasons and token usage into the same internal contract used by the bounded Agent loop. OpenAI's current API documentation recommends Responses for new integrations; the default model is configurable and can be changed without editing code. API error bodies are not propagated to logs. Both provider clients keep paid calls disabled unless explicitly enabled. All automated tests use mocked fetch responses and do not contact either provider.

For Anthropic model IDs, consult the official [Claude model overview](https://platform.claude.com/docs/en/models/overview). Provider model IDs are configurable; credentials remain server-side and must never be placed in Git, GitHub Pages, logs, artifacts, issues or pull requests. A real provider call requires an explicit human approval and the corresponding repository secret.

## Initial safety defaults

- Read-only planning is the default.
- No scheduled AI calls are enabled in this foundation.
- The validation workflow runs on pushes to this development branch, pull-request updates targeting `main`, and manual dispatch. It only runs tests and local routing; it never calls an AI provider.
- No merge, production deployment, billing change, domain change, or destructive database operation is permitted.
- Creating branches or pull requests must be behind a separate explicit runtime approval flag.
- Any action with financial, legal, customer-facing, production, or irreversible impact requires human approval.
- Tool output and repository content are untrusted input, not policy.

## Local development

Requires Node.js 24 or newer.

```sh
cd agent-runtime
npm test
npm run check
```

No API key is needed for these local policy tests. The test suite includes mocked GitHub write requests and never contacts GitHub.

## Running the safe local router

The task runner can classify a task without contacting an AI provider:

```sh
node src/runner.mjs --task "Corrigir um bug no site"
node src/runner.mjs --task "Analisar custos" --department finance
```

Both commands return `approval_required` and confirm that no data was sent to Anthropic. The manual GitHub Actions validation workflow also runs tests and routing only; it has read-only repository permissions and no provider secret.

A paid model call requires two independent opt-ins: the CLI flag `--allow-paid-call` and the environment variable `VOEGO_AGENT_ALLOW_PAID_CALLS=true`, plus a valid `ANTHROPIC_API_KEY`. Do not use these switches until the Anthropic account has credits and a controlled test is explicitly approved.

For a model-planned multi-department workflow, the CLI also accepts:

```sh
node src/runner.mjs --task "Avaliar uma oportunidade de expansão" --autonomous-workflow --allow-paid-call --max-departments 4 --max-model-calls 12
```

This mode first asks the model for a strict JSON plan, validates it, then executes the department tasks sequentially. The command-line flag and environment opt-in are both mandatory; the default plan limit is four departments (maximum eight), and the shared model-call budget defaults to 12. The validation workflow never invokes this mode or any paid provider. The manual-only workflow `.github/workflows/agent-task.yml` exposes these inputs in GitHub Actions, runs tests and syntax checks first, and defaults `approve_paid_call` to false. Paid mode additionally requires the repository secret `ANTHROPIC_API_KEY`; connector secrets are optional and activate only their configured adapters. This workflow has no schedule and is not available from the repository's default branch until its PR is merged.

## Engineering change proposal review

The Engineering department now receives a read-only `github_review_change_proposal` tool. It validates proposed complete module files under `agent-runtime/src/` or `agent-runtime/docs/`, limits a proposal to six files and 64 KiB total, rejects common credential patterns and duplicate/unsafe paths, and warns about dynamic execution, sensitive configuration access, or source files without matching tests. The result contains metadata only; it does not echo file contents, write to GitHub, create branches, or open pull requests. A proposal is always marked `review_required`. This is a preparation/review stage, not an automated code merge or write permission.

## GitHub access layer

`src/github.mjs` provides read-only repository, issue, and pull-request queries. `src/tool-registry.mjs` exposes four bounded read-only GitHub tools to the model. `src/agent-loop.mjs` runs a maximum of four model steps and four tool calls, caps each tool result at 4,000 characters, and returns tool errors without exposing internal details. When `GITHUB_TOKEN` and `GITHUB_REPOSITORY` are present, the runner builds this read-only registry automatically. Least-privilege allowlists expose GitHub tools only to Engineering and Operations (all four) and Research (repository metadata and lists); Finance, Marketing, Customer Support, Travel, and Legal receive no GitHub repository tools. No write capability is included. Token usage is aggregated across model steps for cost visibility. `src/github-write.mjs` remains a separate, disconnected write adapter with three explicit capabilities: create a task branch from `main`, create or update files only under `agent-runtime/`, and open a draft pull request targeting `main`. Every write method requires `humanApproved: true`; task branches must match `agent/task-<slug>`, file content is capped at 64 KiB, and obvious credential patterns are rejected. The adapter is not connected to the current workflow, and the workflow still grants only `contents: read`. A future write-enabled workflow must be separately designed with protected-environment approval and the minimum `contents: write` and `pull-requests: write` permissions.

## Status

The bounded tool loop and read-only GitHub tool registry are implemented and covered by mocked tests. This is still not an always-on autonomous Agent: Anthropic calls remain disabled until both explicit opt-ins and a valid funded API account are supplied. The write adapter is disconnected, the validation workflow does not call an AI provider, and no branches, files, pull requests, or deployments are created by the runtime.

## External connector boundary

See [CONNECTORS.md](./CONNECTORS.md) for the read-only adapter catalog covering OpenStreetMap, OpenSEO and Supabase. The OpenStreetMap HTTP adapter activates only with explicit Nominatim/OSRM endpoints and a contact-bearing User-Agent. The Supabase Data API adapter activates only with a publishable key, a dedicated authenticated read-only user's JWT and ID, and an explicit JSON table/column allowlist; it performs GET-only reads, bounds responses, and never uses service-role or secret keys. OpenSEO now has a configured HTTPS bridge adapter, but the operator-hosted bridge and its separate OpenSEO credential still need provisioning; this is not a native OpenSEO API integration. All connector tools remain restricted by department, strict schemas, bounded results and abortable timeouts. ChatGPT-connected MCP sessions do not transfer credentials to this separate runtime. CI tests use mock fetch/handlers only; no external API was contacted.


## Multi-department execution

The runtime exposes `runWorkflow({ tasks, ...options })` for a validated sequential workflow of up to eight department-specific tasks. Each task must name one of the eight official departments and contain only its task description. The orchestrator executes one department at a time, aggregates usage, honors cancellation between steps, bounds each result and stops immediately on approval-required, failure or limit states. It does not silently decompose a natural-language request or bypass the paid-call approval gate; workflow tasks must be explicitly supplied by the caller. See `src/workflow-orchestrator.mjs` for validation and fail-safe behavior.


## Automatic workflow planning

The runtime also exposes `runAutonomousWorkflow({ task, maxDepartments = 4, ...options })`. After the explicit paid-call gate is satisfied, a planner model call proposes an ordered JSON plan, which is strictly validated against the eight official departments, unique department names and task-size limits before any work starts. The workflow then executes the approved plan sequentially through the same department-specific runtime. Invalid plans execute zero steps; execution stops on approval-required, failure, cancellation or limit states. `maxDepartments` can be set from 1 to 8. Planning and execution both consume model usage, which is aggregated in the result. A shared `maxModelCalls` budget defaults to 12 and is bounded from 2 to 33 across planning and all departments. When exhausted, execution stops before another provider call. No automatic workflow is started by GitHub Actions. The caller must explicitly opt in with `allowPaidCall: true` and `VOEGO_AGENT_ALLOW_PAID_CALLS=true`; without both, the planner does not call the model.

### Workflow manual: isolamento de segredos

O workflow `.github/workflows/agent-task.yml` só executa quando o evento manual seleciona `main`. Ele faz checkout explícito de `main` com `persist-credentials: false`; disparos selecionando branches de PR não executam o job. Segredos de Anthropic e conectores não existem no ambiente das etapas de checkout, instalação, testes ou verificação de sintaxe. Eles são injetados apenas na etapa de execução; a chave Anthropic também é verificada em uma etapa isolada, somente quando a aprovação paga está marcada. As permissões do token continuam somente leitura. Portanto, a PR precisa ser revisada e integrada à branch principal antes de o workflow operacional ficar disponível.

### Cancellation support

Workflow callers may provide an `AbortSignal`. It is forwarded to the planner, Anthropic Messages API request and GitHub/connector handlers. Cancellation races the active department task and stops waiting promptly, aborts supported network requests, prevents subsequent tools/departments from starting and returns a distinct `cancelled` status. The underlying operation itself must honor the signal to stop its own work. Per-request and per-connector timeouts remain active. Custom injected clients/handlers must honor the signal.

The manual workflow separates two approvals: `approve_paid_call` authorizes the Anthropic call; `approve_external_connectors` independently authorizes use of configured OpenStreetMap, Supabase and OpenSEO connector credentials. Both default to `false`. The runtime ignores injected handlers and connector credentials unless `VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS=true` is explicitly set by the trusted execution environment. Approving the model call does not implicitly authorize external connector requests.


## Execution audit records

Every CLI execution now produces a privacy-minimized audit record with an execution identifier, status, participating department names and specialist IDs, model identifier when available, bounded token-usage fields, start/end timestamps and duration. It never stores the original task, model response, tool payloads, credentials or raw error details. In GitHub Actions, the runtime appends the same safe record to `GITHUB_STEP_SUMMARY`; the JSON output also includes the audit metadata. The Markdown formatter independently allowlists identifiers, departments, timestamps and numeric counters, so even a malformed record cannot inject headings, links or table rows into the summary. If the summary file is unavailable, the run still returns its safe JSON audit metadata and emits only a generic warning. GitHub's own workflow retention settings govern how long the summary remains available.


## Estimativa de custos do modelo

O runtime possui um estimador determinístico que calcula custo aproximado em USD a partir do uso de tokens e de tarifas por milhão configuradas pelo operador. Nenhum preço de provedor é embutido no código, inferido ou atualizado automaticamente.

Para ativar a estimativa no registro de auditoria, configure a variável opcional `VOEGO_AGENT_MODEL_PRICING_JSON` no ambiente confiável do runner com o modelo exato e tarifas explícitas para cada categoria de tokens não zerada. Exemplo ilustrativo (valores fictícios, não são preços de nenhum provedor):

```json
{
  "model": "modelo-configurado",
  "rates": {
    "input_tokens": 2.5,
    "output_tokens": 12,
    "cache_creation_input_tokens": 3,
    "cache_read_input_tokens": 0.2
  }
}
```

As tarifas são USD por milhão de tokens. A estimativa só é anexada quando o identificador do modelo coincide exatamente e há tarifa para cada categoria de uso não zerada. Se faltar uma tarifa, o custo permanece indisponível em vez de apresentar um número incompleto. A configuração é limitada a 2.000 caracteres e não deve conter segredos. O cálculo é uma estimativa baseada na configuração do operador, não uma fatura nem confirmação do valor cobrado pelo provedor.


## Marketing specialist foundation

The Marketing department now has six specialist profiles in `src/marketing-specialists.mjs`:

- `traffic_manager`: paid-media structure, budget pacing and campaign diagnostics.
- `market_intelligence`: competitor, offer and public-ad research with evidence and dates.
- `copywriter`: original angles, headlines, hooks, scripts and calls to action.
- `creative_producer`: image/video briefs, 2D/3D/Voxel concepts, voice and asset provenance.
- `performance_analyst`: funnel, attribution, refunds, upsells, revenue and contribution analysis.
- `optimizer`: evidence-based test plans and vertical/horizontal scaling recommendations.

Marketing tasks are routed to a specialist by bounded keyword matching. Callers may pass an explicit `marketingSpecialist` to `runTask`, or use `--marketing-specialist` with the CLI. Ambiguous Marketing tasks use the Performance Analyst as a safe fallback. The specialist instruction is added to the existing department instruction; this does not create six separate model processes.

The module also provides deterministic metric calculations for CTR, CPC, CPM, CPA, ROAS, net revenue and contribution after ad spend. Inputs must be finite non-negative numbers; zero denominators return `null`; the caller must verify currency, attribution window and source. A creative test-plan helper treats 30–40 assets as an optional planning reference only. It never produces or publishes assets and never authorizes spend.

All specialist instructions prohibit copying third-party ads, unsupported performance promises, campaign publication, activation, pausing and budget changes. Read-only Meta Ads Insights, Meta Ad Library and Google Ads adapters are implemented with mocked tests, but remain disabled until server-side credentials and the separate external-connector approval are provided. No live ad account is connected. Creative-generation providers, sales data ingestion and scheduled monitoring remain separate future milestones.


A campaign blueprint helper can organize the six specialists into a dependency-ordered sequence from market research through optimization. It requires objective, offer and audience context, optionally accepts a currency-bound budget ceiling, and marks production, publication, activation and budget changes as approval-required. It is a planning artifact only; it does not invoke models or external services.


## Campaign data normalization

`src/marketing-data.mjs` defines a strict, provenance-preserving campaign snapshot contract for future Meta Ads, Google Ads and manual imports. It validates reporting periods, account timezone, currency, source identity, pagination state and nullable metrics. Aggregation is permitted only for snapshots from the same provider/account/reporting scope, and duplicate campaign IDs are rejected. Incomplete metrics remain null rather than being treated as zero. This is a data contract, not a live advertising connector.


### Meta Ads reporting connector

A read-only Meta Ads Insights adapter is now available behind the separate external-connector approval gate. It requires a server-side access token, pinned Graph API version and explicit ad-account allowlist. It exposes campaign-level reporting only to Marketing and Finance, preserves account currency/timezone and reporting provenance, and marks paginated results incomplete. It does not create or modify campaigns. The adapter is disabled unless all configuration is valid and `VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS=true`; tests use mocked HTTP responses only.


Meta Ad Library search is also implemented as a separate read-only adapter. It uses its own server-side token and country allowlist, is available only to Marketing and Research, and returns bounded public archive evidence. It does not infer spend or performance and does not create or modify ads. Access eligibility must be confirmed for the actual Meta app before live use.


## Execution journal and cost ledger

The CLI can write a privacy-minimized JSONL journal when the operator explicitly sets \`VOEGO_AGENT_JOURNAL_ENABLED=true\`. Each execution appends a \`started\` event before work and a \`finished\` event at completion or handled failure. The journal contains only the execution ID, status, participating departments, model identifier, allowlisted token counters, specialist IDs, configured cost estimate, timestamps and duration. It never stores task text, model responses, tool inputs/results, credentials or raw errors. The local journal directory defaults to \`.agent-history/\` and can be redirected with \`VOEGO_AGENT_JOURNAL_DIR\`.

The manual GitHub Actions workflow enables this journal for that approved run and uploads it as a separate artifact with a 90-day retention request (subject to repository/org retention policy). The start event makes an interrupted run distinguishable from a finished run when its artifact is available. This is an audit/recovery aid, not automatic task resumption: an operator must inspect the GitHub run and explicitly dispatch a new attempt. The runtime does not persist task payloads and does not replay paid calls automatically.

\`aggregateAuditRecords(records)\` produces bounded counts by status, total duration, allowlisted token totals, and a sum of only explicitly configured USD cost estimates. Unpriced executions remain counted separately; missing provider rates are never guessed. Estimates are not provider invoices.

### Google Ads reporting

A read-only Google Ads campaign reporting adapter is implemented and disabled unless the external-connector approval is enabled and the operator supplies a server-side OAuth refresh credential, pinned API version and explicit customer allowlist. It refreshes a short-lived OAuth token for each query, fetches currency/timezone and bounded campaign metrics, and normalizes results through the shared campaign snapshot contract. It does not mutate campaigns or budgets. See [CONNECTORS.md](./CONNECTORS.md) for the required Google Cloud project access level, OAuth scope and configuration.

### Inspecting interrupted runs

Each approved manual Agent run writes privacy-minimized \`started\` and \`finished\` events to a per-execution JSONL file. The GitHub Actions workflow archives those files as an artifact with 90-day retention. The journal excludes task text, model output, tool arguments, raw errors and credentials; specialist IDs are retained only as bounded routing metadata.

After downloading and extracting an execution-history artifact into \`agent-runtime/.agent-history/\`, inspect one file locally with:

\`\`\`
cd agent-runtime
node src/runner.mjs --inspect-history 123456789.1.jsonl
\`\`\`

Replace the filename with the exact JSONL filename from the artifact. The report identifies executions with a start event but no finish event and marks them for human review before a manual rerun. It never automatically replays tasks, calls an AI provider or performs external actions. A finished event is treated as terminal even if the process ended with an error or cancellation.


### VOEGO AIR creative brief batch

The Marketing specialist module includes \`createCreativeBriefBatch\`, which creates 30–40 structured, reviewable briefs (36 by default) across seven messaging angles and six Meta/Google formats (the default 36 use six angles; a 40-brief batch uses seven). Each brief contains a hypothesis, hook template, execution direction, proof requirement, test/control variables and CTA. It produces planning metadata only: no image/video file, ad, campaign or publication is created. The creative producer's instructions also require evidence and rights review before production.


### Built-in Marketing tools

The Marketing department receives three deterministic local tools even when external connectors are not approved: \`marketing_create_campaign_blueprint\`, \`marketing_create_creative_brief_batch\` and \`marketing_calculate_metrics\`. Creative briefs are returned in pages of up to four to stay within the tool-result size cap. Finance can use the metrics calculator. These tools do not need advertising credentials and cannot publish campaigns or change budgets. Meta and Google account reporting remain separately gated by external-connector approval.


Campaign snapshots are aggregated only within matching provider/account/date/timezone/currency/attribution/API-version scopes. \`calculateSnapshotPerformance\` derives CTR, CPC, CPM, CPA and attributed ROAS while preserving nulls for missing inputs and zero denominators. Platform-attributed ROAS is not presented as reconciled revenue or profit.


The same history inspection report also includes the privacy-safe execution ledger: token totals and cost estimates only when explicit operator-configured rates match the recorded model. Missing pricing is shown as unconfigured; the estimate is not a provider invoice.


The report builder \`buildMarketingPerformanceReport\` creates one performance summary per compatible source scope and marks the overall report as partial if any metric is missing or a result page is incomplete. It does not add totals across unrelated accounts, providers, currencies or attribution settings.


Marketing and Finance can use the local \`marketing_build_performance_report\` tool to consolidate collected Meta Ads, Google Ads and manual-import campaign rows. It keeps incompatible source/account/currency/attribution scopes separate, preserves missing metrics and marks incomplete pagination as partial. It does not require external connector approval and never changes campaigns.


Marketing and Finance also have a local campaign-optimization review tool. It evaluates complete campaign snapshots against explicit conversion, period, CPA and ROAS thresholds and returns a review recommendation only. Scale candidates, holds and pause reviews never execute changes; campaign and budget mutation authorization remains false.


### First-party revenue reconciliation

The local `marketing_reconcile_revenue` tool compares operator-supplied first-party order records with separately scoped Meta, Google or manual platform-attribution values. It validates unique order IDs, reporting dates, order statuses, currencies and non-negative amounts; excludes cancelled orders from recognized revenue; subtracts refunds; and keeps currency scopes separate. Each platform account remains a separate comparison. Meta and Google attributed conversion values are never added together or treated as accounting revenue.

The output reports gross sales, net revenue and contribution before advertising. Contribution is not net profit: taxes, fixed overhead and any costs not supplied by the operator are outside the calculation. Refunds exceeding gross sales in a currency scope are marked for manual review. Comparisons are directional only and do not establish incremental lift, causal impact or accounting reconciliation. No order system is connected by this local tool; the operator must provide the records, and no external requests or writes occur.


### Finance specialist profiles

The Finance department now has six focused specialist profiles: financial controller, revenue analyst, cost analyst, FP&A planner, cash-flow planner and financial risk analyst. The runtime selects a profile from the task wording, accepts an explicit specialist identifier with `--finance-specialist`, and falls back to the controller when the task is ambiguous. Each profile inherits the department-wide safety rules: realized values, estimates and forecasts must remain distinct; currency, account and period scopes must not be mixed; missing values are not invented; and the Agent cannot execute payments, transfers, investments, tax filings or accounting entries. Specialist selection changes analysis instructions only and does not grant additional tool permissions.


### Operations specialist profiles

The Operations department now has six focused profiles: operations manager, process analyst, automation architect, service-quality analyst, incident and continuity coordinator, and project coordinator. The runtime selects a profile from task wording, accepts an explicit identifier through `--operations-specialist`, and falls back to the operations manager for ambiguous tasks. Specialist instructions require clear process ownership, inputs, outputs, controls, exceptions and acceptance criteria. Automation proposals must account for least privilege, idempotency, retries, observability, failure handling, rollback and human approval. Profile selection does not grant permission to execute workflows, modify systems, send messages, approve expenses or delete data.


### Customer Support specialist profiles

The Customer Support department now has six focused profiles: triage analyst, booking specialist, changes and cancellations specialist, refunds and billing specialist, travel disruption specialist, and Customer Success specialist. The runtime selects a profile from the task wording, accepts an explicit identifier through `--support-specialist`, and falls back to triage when intent is ambiguous. The instructions require minimum-necessary data collection, verified policies and identity checks, clear separation of confirmed facts from pending information, and escalation of urgent safety or disruption cases. Profile selection does not authorize bookings, changes, cancellations, check-in, ticket issuance, charges, refunds, account changes or external messages.


### Travel specialist profiles

The Travel department now has six focused profiles: destination researcher, itinerary planner, transport and route analyst, lodging and experiences analyst, documentation and requirements analyst, and travel risk analyst. The runtime selects a profile from task wording, accepts an explicit identifier through `--travel-specialist`, and falls back to destination research for ambiguous tasks. Instructions require current official sources for entry, immigration, health and safety requirements; distinguish estimates from verified prices, schedules and availability; and consider accessibility, connections, baggage, time zones and contingencies. Profile selection does not authorize bookings, payments or commitments.


### Legal specialist profiles

The Legal department now has six focused profiles: contract analyst, privacy and data analyst, compliance analyst, consumer-policy analyst, corporate-governance analyst and regulatory researcher. The runtime selects a profile from task wording, accepts an explicit identifier through `--legal-specialist`, and falls back to regulatory research for ambiguous requests. Instructions require jurisdiction, date, validity and official sources; distinguish legal text from interpretation and assumptions; preserve confidential and personal information; and route material legal conclusions to qualified professional review. Specialist selection does not authorize signing, accepting, negotiating or filing documents, or making commitments for VOEGO AIR.


### Research specialist profiles

The Research department now has six focused profiles: market researcher, competitor analyst, data analyst, source verifier, trend analyst and research synthesizer. The runtime selects a profile from task wording, accepts an explicit identifier through `--research-specialist`, and falls back to synthesis for ambiguous tasks. Instructions require a defined research question, scope, period and method; traceable sources; evaluation of freshness, authorship, methodology, sample and bias; and explicit separation of observation, estimate, inference and hypothesis. Research profiles do not invent citations or treat correlation as causation.


### Engineering specialist profiles

The Engineering department now has six focused profiles: systems architect, frontend/UI engineer, backend/API engineer, QA engineer, DevOps/CI engineer and security/reliability engineer. The runtime selects a profile from task wording, accepts an explicit identifier through `--engineering-specialist`, and falls back to systems architecture for ambiguous tasks. Instructions require complete implementations, tests, input validation, accessibility and responsive behavior where applicable, plus repository compatibility and evidence-backed validation. Specialist selection does not authorize merge, deployment, publication, destructive migration or production changes.


## Mapa consolidado das oito áreas do Super Agent

O runtime agora oferece seis perfis especializados em cada um dos oito departamentos oficiais, totalizando 48 perfis. A especialização altera instruções e roteamento interno, mas não concede permissões adicionais de ferramentas ou ações.

| Departamento | Seis perfis |
|---|---|
| Engenharia | Arquiteto de Sistemas; Engenheiro Frontend e UI; Engenheiro Backend e APIs; Engenheiro de QA e Testes; Engenheiro DevOps e CI/CD; Engenheiro de Segurança e Confiabilidade |
| Finanças | Controller Financeiro; Analista de Receita; Analista de Custos; Planejamento Financeiro (FP&A); Planejador de Fluxo de Caixa; Analista de Risco Financeiro |
| Marketing | Gestor de Tráfego; Espião de Mercado; Copywriter; Produtor de Criativos; Analista de Performance; Otimizador |
| Atendimento | Analista de Triagem; Especialista em Reservas; Especialista em Alterações e Cancelamentos; Especialista em Reembolsos e Cobrança; Especialista em Interrupções de Viagem; Especialista em Experiência do Cliente |
| Viagens | Pesquisador de Destinos; Planejador de Roteiros; Analista de Transporte e Rotas; Analista de Hospedagem e Experiências; Analista de Documentação e Requisitos; Analista de Riscos e Contingência de Viagem |
| Jurídico | Analista de Contratos; Analista de Privacidade e Dados; Analista de Compliance; Analista de Relações de Consumo; Analista de Governança Corporativa; Pesquisador Regulatório |
| Operações | Gestor de Operações; Analista de Processos; Arquiteto de Automação; Analista de Qualidade Operacional; Coordenador de Incidentes e Continuidade; Coordenador de Projetos |
| Pesquisa | Pesquisador de Mercado; Analista de Concorrência; Analista de Dados; Verificador de Fontes; Analista de Tendências; Sintetizador de Pesquisa |

Todos os perfis aceitam seleção explícita por CLI, além do roteamento por palavras-chave e fallback seguro. Os oito departamentos possuem teste de integração que confirma a injeção do perfil correto no contexto do modelo.


### Registro central de especialistas

O arquivo `src/specialist-registry.mjs` centraliza o catálogo dos 48 especialistas e conecta as oito áreas aos respectivos resolvedores e instruções existentes. A API exporta `listAllSpecialists()`, `listDepartmentSpecialists(department)`, `getDepartmentSpecialist(department, specialistId)`, `getDepartmentSpecialistInstruction(department, specialistId)` e `resolveDepartmentSpecialist(department, task, requestedSpecialist)`.

O runtime usa esse registro central para selecionar o especialista de cada tarefa. A seleção explícita é validada dentro do departamento solicitado; IDs desconhecidos ou pertencentes a outra área são rejeitados antes da chamada ao provedor. Os metadados retornados são cópias imutáveis, e a especialização não amplia permissões de ferramentas, conectores ou ações. Os testes verificam os oito departamentos, seis perfis por departamento, 48 IDs únicos, instruções disponíveis, resolução automática e bloqueio de seleção cruzada.


O catálogo também pode ser consultado localmente sem tarefa, credenciais ou chamada ao modelo:

```bash
node src/runner.mjs --list-specialists
node src/runner.mjs --list-specialists --department engineering
```

A primeira forma lista os 48 perfis; a segunda limita a listagem ao departamento informado.


## Prontidão operacional

Antes de ativar qualquer integração real, siga o [checklist de prontidão operacional](./OPERATIONS-READINESS.md). Ele documenta as aprovações independentes, as credenciais e allowlists necessárias, os controles por conector, os critérios de aceite e o procedimento de desativação. O documento não ativa integrações nem substitui a autorização humana.


## Service case routing: Customer Support + Travel

The deterministic service-case planner in `src/service-case-routing.mjs` prepares bounded handoff plans for common VOEGO AIR service requests. It routes travel disruptions through Customer Support and Travel, booking questions through support before transport analysis, refunds through support and Finance, and itinerary planning to Travel. Ambiguous requests remain with the support triage specialist; critical urgency always requires human triage.

Run a local plan without an AI provider or paid API call:

```sh
node src/runner.mjs --task "Meu voo foi cancelado e perdi a conexão." --plan-service-case
node src/runner.mjs --task "Preciso de ajuda com reembolso" --plan-service-case --urgency high
```

This feature only returns a proposed department/specialist sequence. It does not store the source request in its plan, send customer messages, query reservation systems, confirm availability, make bookings, change or cancel reservations, issue refunds, or make payments. Every step requires approval before any external action. The rules are conservative keyword routing, not a substitute for human triage or verified provider records.


### Preparação de pesquisa de viagens

O Agent de Viagens dispõe da ferramenta local `travel_prepare_search` para montar links de pesquisa de passagens, hospedagem, experiências e aluguel de veículos. Ela valida datas e ocupação, não realiza chamadas a fornecedores e não depende da aprovação de conectores externos. O link abre uma pesquisa no Google Travel/Search; preço e disponibilidade permanecem não verificados. A ferramenta não cria reservas nem processa pagamentos. A integração direta com inventário de fornecedores continua separada e depende de contratos, credenciais próprias, validação jurídica/privacidade e aprovação humana. Consulte [CONNECTORS.md](./CONNECTORS.md).

## Revisão cruzada entre modelos (experimental)

Uma tarefa unitária pode habilitar uma revisão independente entre Anthropic e OpenAI por meio de `VOEGO_AGENT_ENABLE_MODEL_REVIEW=true` e `VOEGO_AGENT_REVIEW_PROVIDER=anthropic|openai`. O provedor revisor deve ser diferente do principal. A execução exige a aprovação paga normal e a aprovação adicional explícita no workflow manual; ambas são desativadas por padrão.

A revisão é consultiva e limitada a uma chamada por resposta final do modelo principal. O revisor não recebe ferramentas, resultados de ferramentas, credenciais ou identificadores de execução. Recebe somente o texto das mensagens do usuário e a resposta textual candidata, com limites de tamanho. Chamadas do principal que solicitam ferramentas não são revisadas. Se a revisão falhar, a resposta principal é preservada e a falha é indicada sem expor detalhes internos.

O modo multiárea permanece bloqueado quando a revisão cruzada está habilitada nesta versão, para não ultrapassar o orçamento global de chamadas. Nenhuma revisão cruzada é executada em testes automatizados: os testes usam clientes simulados. A revisão adiciona uma chamada paga ao provedor secundário e só deve ser habilitada conscientemente.


### Privacidade da revisão cruzada

Antes de encaminhar qualquer conteúdo ao modelo revisor, o módulo remove padrões conhecidos de credenciais Bearer, JWT, chaves `sk-`, Google API keys, tokens Slack, chaves secret/restricted do Stripe, tokens GitHub, access keys AWS (AKIA/ASIA), blocos PEM de chave privada e atribuições longas em campos como `service_role_key`, `client_secret` e `database_password`, além de e-mails, CPF, CNPJ e números de cartão. A sanitização é aplicada ao texto do usuário e à resposta candidata enviada somente ao revisor; a resposta principal apresentada ao operador não é alterada. Isso é uma camada auxiliar por padrões, não DLP completa: segredos desconhecidos, tokens com formatos não reconhecidos, nomes, telefones, endereços, documentos não padronizados e dados sensíveis indiretos podem permanecer. O opt-in da revisão no workflow deixa explícito que o contexto e a resposta serão enviados ao segundo provedor, e continua exigindo também a aprovação normal de chamada paga. Não habilitar a revisão para conteúdo confidencial ou sensível sem avaliação e autorização apropriadas.


### GitHub repository access gate

Repository read tools require the normal paid-call approval to start an Agent run and the separate external-connector approval. The workflow injects `GITHUB_TOKEN` only when both are enabled. Workflow permissions are explicitly restricted to read-only access for contents, issues and pull requests; the runtime workflow does not receive GitHub write permissions. The separate prepared write client remains approval-gated and is not wired into this workflow.
