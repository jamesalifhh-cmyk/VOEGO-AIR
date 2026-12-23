# VOEGO AIR Autonomous Engineering Agent

Durable engineering agent built with Vercel eve. It works on the canonical VOEGO AIR repository through GitHub tools, opens focused pull requests, and runs a weekly maintenance cycle. It must not merge pull requests or deploy the production website without explicit approval.

## Required managed connections

- GitHub Connect connector named `github/voego-air`, installed with access only to `jamesalifhh-cmyk/VOEGO-AIR` and required pull-request permissions.
- Supabase Connect authorization for project `iktcdnqwpkurwnmodfqc`.

ChatGPT MCP connections are separate from Vercel Connect. They do not automatically become credentials for this deployed agent.

## Commands

- `npm install`
- `npm run typecheck`
- `npm run build`
- `npm run dev`

## Safety

The agent creates branches and pull requests. Production merges, production deployments, destructive database changes, and affiliate/commission work remain gated by human approval and project sequencing.
