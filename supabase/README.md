# Supabase — VOEGO AIR

## Project snapshot

- Project ref: `iktcdnqwpkurwnmodfqc`
- Region: `sa-east-1`
- PostgreSQL: 17.12
- Schema generated from the live `public` schema on 2026-12-24.
- Generated type definitions: `database.types.ts`.

## Public tables

- `destinations`
- `articles`
- `offers`
- `site_settings`
- `newsletter_subscribers`

All five tables were observed with Row Level Security enabled during the read-only audit. Keep the publishable browser key separate from all service-role credentials. Public website queries must be restricted by the RLS policies and should select only the fields needed by the page.

## Remote migration history observed on 2026-12-24

| Version | Name |
|---|---|
| 20261221093259 | voego_air_content_cms |
| 20261221093536 | optimize_voego_admin_rls |
| 20261222135152 | create_newsletter_subscribers |
| 20261222223707 | optimize_aal2_rls_policy_jwt_evaluation |
| 20261222225157 | enforce_unique_content_slugs_and_newsletter_emails |
| 20261223040035 | enforce_content_integrity_checks |
| 20261223040315 | combine_admin_role_and_aal2_policies |
| 20261223040330 | correct_site_settings_admin_aal2_policies |
| 20261223041519 | secure_admin_reads_and_optimize_rls_jwt |

**Important:** these are version identifiers and names read from the remote migration history, not reconstructed SQL migration files. The SQL bodies were not available through the connected read-only migration listing, so no fake or guessed migration files are included. Before adopting Supabase CLI migration workflows, recover the exact migration SQL from the original source/control history and reconcile it with the live database.

## Operational safeguards

- Never commit `service_role`, database passwords, access tokens, or provider secrets.
- Do not apply schema changes from this documentation.
- Keep RLS enabled and review policies before adding new public queries.
- The generated types must be refreshed whenever the live schema changes.
