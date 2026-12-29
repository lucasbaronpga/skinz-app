# Database connection security

`DATABASE_URL` is the runtime connection used by Vercel Functions and normal application database operations. `DATABASE_MIGRATION_URL` is reserved for the migration runner and must use a separately authorized migration role.

For local work, configure both variables in the ignored `.env.local` file using credentials from the appropriate Neon roles. Do not commit the file or place migration credentials in Vercel Function environments. `npm run db:migrate` loads `.env.local`; it aborts if `DATABASE_MIGRATION_URL` is missing and never falls back to `DATABASE_URL`.

`npm run db:migrate:check` uses only read-only queries through `DATABASE_MIGRATION_URL`. It checks schema privileges, reads the migration history if `schema_migrations` exists, and reports applied, pending, checksum-mismatched, or unrecognized migrations. If the history table is missing, it reports that the status is unverifiable and does not create the table. Checksum mismatches, missing history, and unrecognized applied migrations produce a non-zero exit status.

The migration runner verifies schema privileges and ownership access before applying migrations. Application startup and the build do not run migrations; invoke `npm run db:migrate` only as an intentional, separately reviewed operation.
