# VOEGO AIR Autonomous Engineering Agent

Durable engineering agent built with Vercel eve. It works on the canonical VOEGO AIR repository through GitHub tools, opens focused pull requests, and runs a weekly maintenance cycle. It must not merge pull requests or deploy the production website without explicit approval.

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
