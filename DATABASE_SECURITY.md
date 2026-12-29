# Database connection security

## Application runtime

Vercel Functions must use `SKINZ_RUNTIME_DATABASE_URL`, configured as a
Production-only secret for the restricted `skinz_runtime_v2` role. Production
fails closed if the variable is missing, malformed, or points to a different
database user, database, or host. The required production identity is:

- Role: `skinz_runtime_v2`
- Database: `neondb`
- Host: `ep-weathered-mouse-a2s1gfzo-pooler.eu-central-1.aws.neon.tech`

Before a production client is created, the configured URL's user, database,
and host are checked against the required identity. Validation errors never
include the URL or its credentials. The app does not issue a separate identity
query on every API request. Importing the database module does not create a
client or connect to PostgreSQL.

Production must not use `DATABASE_URL` as a runtime fallback. In particular,
the application must never automatically connect to `neondb_owner`.

## Local legacy mode

`DATABASE_URL` is accepted for normal application operations only when both
conditions are explicit:

- `NODE_ENV=development`
- `SKINZ_ALLOW_LEGACY_DATABASE=true`

This opt-in is not enabled by default and is rejected in Production, Vercel
Preview, and other non-local environments. If
`SKINZ_RUNTIME_DATABASE_URL` is present, it takes precedence; the legacy URL is
not used. Put local credentials only in the ignored `.env.local` file and
never commit or print connection URLs.

## Migration credentials

`DATABASE_MIGRATION_URL` is reserved for the migration runner and must use a
separately authorized migration role. The runner uses only this variable and
fails when it is missing; neither `SKINZ_RUNTIME_DATABASE_URL` nor
`DATABASE_URL` can substitute for it. Do not configure migration credentials
as Vercel Function runtime secrets.

`npm run db:migrate` loads `.env.local` and applies migrations only when
explicitly invoked. `npm run db:migrate:check` uses only
`DATABASE_MIGRATION_URL` and read-only queries. It checks schema privileges,
reads migration history if `schema_migrations` exists, and reports applied,
pending, checksum-mismatched, or unrecognized migrations. If the history
table is missing, it reports that status is unverifiable and does not create
the table. Checksum mismatches, missing history, and unrecognized applied
migrations produce a non-zero exit status.

## Safe cutover and recovery

1. Configure `SKINZ_RUNTIME_DATABASE_URL` for the intended Production
   deployment using the `skinz_runtime_v2` role and verify its target is
   `neondb` on the expected Neon pooler host. Do not copy the URL into logs,
   issue text, or committed files.
2. Deploy only through the separately approved production process. This
   repository change does not modify Vercel, Neon, or production data.
3. Confirm application health and expected database access through the
   approved operational monitoring. Do not run migration commands as part of
   a runtime cutover.
4. If the runtime variable is absent or identity validation fails, the
   application remains fail-closed. Correct the dedicated runtime secret or
   use an approved application rollback only after verifying that the
   rollback version cannot connect as `neondb_owner`. There is deliberately no
   automatic fallback to `DATABASE_URL`.

Application startup and builds do not run migrations. Invoke
`npm run db:migrate` only as an intentional, separately reviewed operation.
