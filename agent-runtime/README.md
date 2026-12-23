# VOEGO AIR Autonomous Engineering Agent

Durable engineering agent built with Vercel eve. It works on the canonical VOEGO AIR repository through GitHub tools, opens focused pull requests, and runs a weekly maintenance cycle. It must not merge pull requests or deploy the production website without explicit approval.

## AI model providers

The agent can use the existing Gemini model or call Anthropic Claude directly.

- Default: `google/gemini-helium` (the existing configuration).
- Claude: set `VOEGO_AI_PROVIDER=anthropic` and provide `ANTHROPIC_API_KEY` through the runtime's secret manager.
- If `VOEGO_AI_PROVIDER` is unset or has another value, the existing Gemini selection remains active.
- The Claude integration uses Eve's direct Anthropic model helper, so the Claude request does not need to pass through AI Gateway.

Never put `ANTHROPIC_API_KEY` in source code, a committed `.env` file, browser code, GitHub Pages, logs, pull requests, or chat. Configure it only as a server-side secret in the eventual Agent runtime. Anthropic API usage may incur charges according to the account's pricing and limits.

This provider-selection change does not create an Anthropic account, issue an API key, deploy the Agent, or activate Claude by itself. The Agent's runtime still needs to be migrated to the project's GitHub-first hosting strategy before production activation; this branch does not authorize a Vercel deployment.

## Managed connections

The GitHub connector is named `github/voego-air`. Create and attach it once from a terminal logged into the Vercel team:

```sh
cd agent-runtime
vercel link --project voego-air-agent
vercel connect create github --name voego-air
vercel connect attach github/voego-air
```

The GitHub App installation must be granted access only to `jamesalifhh-cmyk/VOEGO-AIR` and the repository/pull-request permissions the agent needs.

Supabase uses Vercel Connect with first-use provisioning enabled. On its first tool call, Vercel Connect may request authorization for the existing project `iktcdnqwpkurwnmodfqc`.

ChatGPT MCP connections are separate from Vercel Connect. They do not automatically become credentials for this deployed agent.

## Commands

- `npm install`
- `npm run typecheck`
- `npm run build`
- `npm run dev`

## Safety

The agent creates branches and pull requests. Production merges, production deployments, destructive database changes, and affiliate/commission work remain gated by human approval and project sequencing.
