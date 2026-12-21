# M&A Watch website

## Releasing website changes

Open a pull request and let the owner merge it after `verify` passes. Production
uses the successful GitHub Actions build of the merged `main` commit. Never
publish a development checkout. See [the release guide](ops/release/README.md)
for deployment status, retry and rollback.

The public publishing and private administration website for M&A Watch, a
student-led finance, law and markets society. The repository contains the
responsive public site, structured report and Markets PDF experiences,
application intake, role-gated administration, durable background work and
Cloudflare deployment configuration.

Placeholder editorial content and representative reports are included so the
workflows can be exercised before the team supplies launch copy. Production
email, malware scanning, PDF extraction, monitoring and backups are not
configured by this repository; they remain explicit launch tasks. Cookie-free
first-party aggregate analytics is implemented but remains disabled until it is
explicitly enabled in the hosted environment.

## Technology

- Next-compatible React application built with vinext
- Cloudflare Worker runtime through OpenAI Sites
- Cloudflare D1 for structured records and the durable job outbox
- Cloudflare R2 for private CVs, source PDFs and managed editorial images
- TypeScript, Drizzle migrations, ESLint and Node's test runner

Logical `DB` and `FILES` bindings are declared in `.openai/hosting.json`. Do not
add real Cloudflare resource identifiers or credentials to the repository.

## Local setup

Use Node.js 22.13 or newer.

```bash
cp .env.example .env.local
npm ci
npm run db:migrate:local
npm run dev
```

Local D1 and R2 state is created under ignored `.wrangler/` files. Checked-in
Drizzle migrations are the sole schema authority in every environment. Request
handling performs only a lightweight readiness check and idempotent settings
seed; it never creates or alters tables. Run `npm run db:migrate:local` after a
fresh checkout and whenever new migrations are pulled.

Useful checks:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run test:rendered
npm run test:runtime
```

`npm run verify` runs that complete sequence. The rendered and runtime tests require a
fresh `dist/` from `npm run build`. Runtime checks use temporary local D1 and
R2 storage and a loopback Wrangler server with synthetic data. They exercise
asset routing, health, report edits, pagination and CSV limits. They do not
contact live providers or verify hosted authentication.

### Publication editing rollout

Apply migration `0014_publication_edit_version.sql` before serving this build.
It adds an edit counter and a trigger. Keep the trigger when rebuilding the
publications table. The health endpoint checks for both on GET and HEAD.
Existing reports and schedules are preserved. Future article changes after
review return the report to draft and clear its schedule.

Save work and reopen any unpublished report tabs after the release. A stale
or missing version returns HTTP 409. Copy unsaved text before reloading an
outdated tab. Live reports still use their private draft and preview workflow.

### Job lookup and retention rollout

Apply migration `0015_job_lookup_and_retention.sql` before serving this build.
It adds four indexes and deletes nothing. It also renames the saves that were
current when a report was published to "Published version", so they are never
trimmed as autosaves. Readiness does not check for the indexes: without them
the site still works, only more slowly.

Retention clean-up ships switched off and only counts what it would remove.
Follow [the activation steps](docs/operations.md#retention-clean-up) before
setting `RETENTION_CLEANUP_ENABLED=true`.

## Required runtime decisions

Copy `.env.example` for local names only. Hosted values must be set through the
Sites environment controls and must never be committed.

| Variable | Purpose | Launch status |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Canonical public URL used by metadata and sitemap output | Set for each environment |
| `REQUIRE_PRODUCTION_SERVICES` | Makes health checks fail closed when launch integrations are absent | Set `true` only for accepted staging/production |
| `ANALYTICS_ENABLED` | Enables cookie-free first-party daily aggregate counters; any value other than exact `true` disables collection | Explicit approval required before production enforcement |
| `ADMIN_IDENTITY_HOSTS` | Comma-separated bare hostnames whose sign-in identity headers are trusted; required in any deployed environment | Set for each environment; include the canonical hostname |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile on the application form; both or neither (the secret is a secret) | Create the widget, then set both |
| `INITIAL_SUPER_USER_EMAIL` | The only identity allowed to create the first Super User when the user table is empty | Required before first admin sign-in |
| `MAINTENANCE_TOKEN` | Bearer secret for an external scheduler calling `POST /api/maintenance` | Required only for the HTTP scheduler path |
| `RETENTION_CLEANUP_ENABLED` | Deletes audit records, report autosaves and document jobs past the published retention policy; any value other than exact `true` only counts them | Leave unset until the policy page is live and the counts are reviewed |
| `MAINTENANCE_SCHEDULER_ENABLED` | Explicit assertion that one recurring maintenance scheduler is enabled and monitored | Set `true` only after provisioning and a successful test run |
| `MAINTENANCE_HEARTBEAT_URL` | HTTPS check-in destination for completed scheduled maintenance | Monitoring destination not configured |
| `MAINTENANCE_ALERT_WEBHOOK_URL`, `MAINTENANCE_ALERT_WEBHOOK_TOKEN` | Authenticated HTTPS incident destination for scheduler and aggregate job failures | Monitoring destination not configured |
| `RESEND_API_KEY`, `EMAIL_FROM` | Resend secret and verified sender for transactional email | Test delivery before enabling invitations |
| `EMAIL_REPLY_TO` | Optional monitored reply address for Resend | Check that replies reach the intended mailbox |
| `EMAIL_WEBHOOK_URL`, `EMAIL_WEBHOOK_TOKEN` | Optional custom transactional email adapter; a complete valid pair takes precedence over Resend | Provider not configured |
| `CLOUDMERSIVE_API_KEY` | Recommended direct advanced PDF malware scanning | Provider not configured |
| `MALWARE_SCAN_WEBHOOK_URL`, `MALWARE_SCAN_WEBHOOK_TOKEN` | PDF malware-scanning adapter | Provider not configured |
| `ADOBE_PDF_SERVICES_CLIENT_ID`, `ADOBE_PDF_SERVICES_CLIENT_SECRET`, `ADOBE_PDF_SERVICES_REGION` | Recommended direct Strategic/Legal extraction; choose `eu` for UK/EU processing | Provider not configured |
| `PARSER_WEBHOOK_URL`, `PARSER_WEBHOOK_TOKEN` | Optional custom extraction adapter; a complete secure pair takes precedence over Adobe | Provider not configured |

The first-admin bootstrap fails closed when `INITIAL_SUPER_USER_EMAIL` is absent
or does not match the signed-in identity. Set it before anyone visits the admin
area in a new environment.

A deployed environment is one with `REQUIRE_PRODUCTION_SERVICES=true` or an
HTTPS `NEXT_PUBLIC_SITE_URL` on a public host. There, an empty or malformed
`ADMIN_IDENTITY_HOSTS` signs everyone out and `/api/health` returns `503`
(`checks.identityHosts` is `ok` when required and valid, `not-required`
locally). Local `http://localhost` development keeps trusting every host when
the list is empty.

When `REQUIRE_PRODUCTION_SERVICES=true`, `/api/health` also requires a canonical
HTTPS URL whose hostname is in `ADMIN_IDENTITY_HOSTS`, Turnstile keys, an initial Super User, explicitly enabled first-party analytics,
transactional email, malware scanning and PDF parsing, plus maintenance heartbeat
and failure-alert destinations. It reports
only a coarse unavailable state publicly; missing setting labels are written to
protected runtime logs.

Application intake also requires the canonical HTTPS URL because administrator
summaries contain authenticated absolute links to the applicant records.
Administrators receive at most one summary email per hour listing that hour's
applications, instead of one email per application.

Analytics uses only the same-origin `POST /api/analytics` endpoint and the
`analytics_daily` D1 table. It stores daily low-cardinality counters, not event
rows: no cookies, third-party scripts, IP addresses, user agents, referrers,
raw URLs/searches, visitor identifiers, applicant identifiers or form values.
Maintenance deletes counters older than 400 days. Administrators can review the
aggregate report at `/admin/analytics`.

## Operations

- `GET` or `HEAD /api/health` checks D1 and private R2 readiness without exposing
  record or provider details.
- The [Cloudflare scheduler](ops/maintenance/worker.mjs) is deployed separately
  from the site. Its one-minute trigger checks site health by default; each
  maintenance run claims five jobs, or up to ten when `MAINTENANCE_JOB_LIMIT`
  is raised (see [operations](docs/operations.md)).
  Run `node --test ops/maintenance/scheduler.test.mjs` for offline checks.
  Store the same `MAINTENANCE_TOKEN` secret in the scheduler, site and GitHub.
- Set the GitHub Actions repository variable `EXTERNAL_MAINTENANCE_ACTIVE=true`
  to skip scheduled GitHub runs while keeping the manual fallback available.
  Configure the `MAINTENANCE_ENDPOINT` repository secret with the direct HTTPS
  URL ending in `/api/maintenance`. Keep only one recurring scheduler active.
- Check pending work before enabling `RUN_MAINTENANCE=true` on the separate
  Worker. It can send queued emails, publish due reports and remove expired
  data. Verify that `maintenance_state.last_completed_at` advances and review
  job outcomes before marking the hosted scheduler as ready.
- Background jobs use atomic claims, a five-minute lease, per-claim fencing
  tokens, bounded retries and a stable provider `Idempotency-Key`. Provider
  adapters must honour that key.
- `npm run verify:release` performs non-mutating HTTPS acceptance checks when
  `SMOKE_BASE_URL` points to a deployed candidate.

See [docs/operations.md](docs/operations.md) for integration contracts,
monitoring and recovery steps, and [docs/architecture.md](docs/architecture.md)
for the application boundaries. The product acceptance register is in
[docs/product-acceptance-checklist.md](docs/product-acceptance-checklist.md).
