# Preview test data seeding

## Purpose and scope

`scripts/seed-preview.js` prepares only synthetic base data for the isolated
Neon branch `skinz-security-test`. It creates:

- Four active, verified demo users with unique `example.test` addresses.
- One fictional golf club and one nine-hole course with nine holes.
- One fictional tee and its nine hole-length mappings.

The script does not seed flights, rounds, live scores, push subscriptions, or
admin accounts. Those should be created later through the corresponding app
flows when those scenarios are explicitly approved for testing. The script
does not send email or call external APIs.

The `users` fields follow the current migrations: emails are normalized,
short names are unique, passwords are bcrypt hashes, and active/verified
accounts have consistent approval fields. Each seeded user approves only its
own synthetic account.

## Dry-run

Running the script without arguments performs local validation and prints the
planned row counts. It does not read connection or password environment
variables, create a Neon client, open a database connection, or write data:

```text
node scripts/seed-preview.js
```

Expected plan: 4 users, 1 club, 1 course, 9 holes, 1 tee, and 9 tee-hole
mappings.

## Execute mode

Actual writes require the separately approved command:

```text
node scripts/seed-preview.js --execute
```

Do not run it until the test target and credentials have been independently
verified and execution has been explicitly approved. The script has no
fallback to `DATABASE_URL`, `DATABASE_MIGRATION_URL`, or
`SKINZ_RUNTIME_DATABASE_URL`.

The only accepted connection variable is `SKINZ_NEON_TEST_DATABASE_URL`. It
must identify the allowlisted `skinz-security-test` host
`ep-polished-bonus-a2fswpdu-pooler.eu-central-1.aws.neon.tech`, role
`skinz_runtime_v2`, database `neondb`, and `sslmode=require`. The optional
`channel_binding` parameter is accepted only with the value `require`; all
other or repeated URL parameters are rejected. The Production endpoint and
Production environment markers are rejected. The connection is also checked
once for its server-reported database and role before any seed lookup or write.

Neon transport is forced to secure WebSocket/Fetch mode. Node's default TLS
certificate verification is retained; execution aborts if
`NODE_TLS_REJECT_UNAUTHORIZED=0`. Do not replace the Fetch implementation or
add URL options that disable certificate verification.

## Password provisioning

Execute mode requires four distinct password values supplied through a
protected local secret manager or equivalent secure environment injection:

- `SKINZ_PREVIEW_PASSWORD_ADLER`
- `SKINZ_PREVIEW_PASSWORD_BIRDIE`
- `SKINZ_PREVIEW_PASSWORD_EAGLE`
- `SKINZ_PREVIEW_PASSWORD_ALBATROS`

Each password must be at least 12 characters and no more than 72 UTF-8 bytes.
Values are never printed; only bcrypt hashes are sent in the transaction.
Do not put passwords in source control, command history, logs, or this
document. Do not use any Production or real user password.

## Collision handling and writes

Before writing, the script checks for existing demo emails/short names, the
demo club identity, and the demo course name. If any are present or the
database identity check cannot be verified, it aborts without writing. It
never updates or deletes existing records. All inserts are sent through one
Neon transaction; any failed insert rolls the entire batch back. The script
contains no `UPDATE`, `DELETE`, `TRUNCATE`, `DROP`, or migration operation.

Database errors are suppressed in CLI output so connection details and
credentials are not exposed. The schema must already be migrated; this script
does not create or alter schema objects. Its data work needs `SELECT` on
`users`, `golf_clubs`, and `golf_courses`, plus `INSERT` on those tables and
`golf_course_holes`, `golf_course_tees`, and `golf_course_tee_holes`. It does
not require migration or schema-owner privileges.

## Isolation limits and branch removal

The host allowlist, database/role checks, and test-only connection variable
reduce accidental targeting, but they do not prove the Neon branch mapping
independently. Before a future execute, verify out-of-band that the allowlisted
endpoint still belongs to `skinz-security-test`; do not rely only on a local
environment variable. Keep its credentials separate from all Production and
migration credentials.

There is deliberately no cleanup mode. To remove the data, use the approved
Neon process to delete the isolated test branch only after verifying its
identity and confirming that its contents are disposable. Never use the
project-wide cleanup script for this purpose.
