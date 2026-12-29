import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import { readFile, readdir } from "node:fs/promises"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import {
  checkMigrations,
  runMigrations,
} from "../../scripts/migrate-database.js"

const repositoryDirectory = fileURLToPath(new URL("../../", import.meta.url))
const migrationDirectory = path.join(repositoryDirectory, "database", "migrations")
const migrationScript = path.join(
  repositoryDirectory,
  "scripts",
  "migrate-database.js"
)

function createMockSql(
  role,
  { trackingTableExists = true, appliedMigrations = [] } = {}
) {
  const calls = []
  const sql = (strings, ...values) => {
    const statement = strings.join("?")
    calls.push({ type: "tag", statement, values })

    if (statement.includes("current_user AS role_name")) {
      return Promise.resolve([role])
    }

    if (statement.includes("to_regclass('schema_migrations')")) {
      return Promise.resolve([
        {
          migration_table: trackingTableExists
            ? "public.schema_migrations"
            : null,
        },
      ])
    }

    if (statement.includes("FROM schema_migrations")) {
      return Promise.resolve(appliedMigrations)
    }

    return Promise.resolve([])
  }

  sql.query = (statement) => {
    calls.push({ type: "query", statement })
    return { statement }
  }

  sql.transaction = async (queries) => {
    calls.push({ type: "transaction", queries })
    return []
  }

  return { sql, calls }
}

const authorizedRole = {
  role_name: "neondb_owner",
  schema_name: "public",
  can_use_schema: true,
  can_create_in_schema: true,
  can_alter_existing_relations: true,
}

test("migration runner fails without DATABASE_MIGRATION_URL and never falls back", () => {
  const runtimeOnlyUrl = "runtime-only-not-a-valid-connection-string"
  const environment = { ...process.env, DATABASE_URL: runtimeOnlyUrl }
  delete environment.DATABASE_MIGRATION_URL

  const result = spawnSync(process.execPath, [migrationScript, "--check"], {
    cwd: repositoryDirectory,
    env: environment,
    encoding: "utf8",
  })

  assert.equal(result.status, 1)
  assert.match(result.stderr, /DATABASE_MIGRATION_URL ist nicht gesetzt/)
  assert.doesNotMatch(
    `${result.stdout}\n${result.stderr}`,
    new RegExp(runtimeOnlyUrl)
  )
})

test("migration runner suppresses connection configuration errors", () => {
  const migrationValue = "migration-value-must-not-appear-in-logs"
  const environment = { ...process.env, DATABASE_MIGRATION_URL: migrationValue }

  const result = spawnSync(process.execPath, [migrationScript], {
    cwd: repositoryDirectory,
    env: environment,
    encoding: "utf8",
  })

  assert.equal(result.status, 1)
  assert.match(result.stderr, /details were suppressed/)
  assert.doesNotMatch(
    `${result.stdout}\n${result.stderr}`,
    new RegExp(migrationValue)
  )
})

function assertReadOnlyQueries(calls) {
  assert.ok(calls.length > 0)
  assert.ok(calls.every((call) => call.type === "tag"))

  for (const call of calls) {
    assert.match(call.statement.trim(), /^SELECT\b/i)
  }
}

async function getMigrationNames() {
  return (await readdir(migrationDirectory))
    .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
    .sort((first, second) => first.localeCompare(second))
}

test("check mode reports applied and pending migrations using only SELECT", async () => {
  const migrationNames = await getMigrationNames()
  const firstMigration = migrationNames[0]
  const migrationContents = await readFile(
    path.join(migrationDirectory, firstMigration),
    "utf8"
  )
  const checksum = createHash("sha256")
    .update(migrationContents, "utf8")
    .digest("hex")
  const { sql, calls } = createMockSql(authorizedRole, {
    appliedMigrations: [
      { migration_name: firstMigration, checksum },
    ],
  })

  const status = await checkMigrations({ sql, migrationDirectory })

  assert.equal(status.trackingTableExists, true)
  assert.deepEqual(status.applied, [firstMigration])
  assert.deepEqual(status.pending, migrationNames.slice(1))
  assert.deepEqual(status.checksumMismatches, [])
  assert.equal(status.hasErrors, false)
  assertReadOnlyQueries(calls)
})

test("check mode reports a missing migration table without creating it", async () => {
  const { sql, calls } = createMockSql(authorizedRole, {
    trackingTableExists: false,
  })

  const status = await checkMigrations({ sql, migrationDirectory })

  assert.equal(status.trackingTableExists, false)
  assert.deepEqual(status.applied, [])
  assert.deepEqual(status.pending, [])
  assert.equal(status.unverified.length, 9)
  assert.equal(status.hasErrors, true)
  assert.equal(
    calls.some(
      (call) =>
        call.type === "tag" &&
        call.statement.includes("SELECT migration_name, checksum")
    ),
    false
  )
  assertReadOnlyQueries(calls)
})

test("check mode reports checksum mismatches as an error using only SELECT", async () => {
  const migrationNames = await getMigrationNames()
  const firstMigration = migrationNames[0]
  const { sql, calls } = createMockSql(authorizedRole, {
    appliedMigrations: [
      { migration_name: firstMigration, checksum: "incorrect-checksum" },
    ],
  })

  const status = await checkMigrations({ sql, migrationDirectory })

  assert.deepEqual(status.checksumMismatches, [firstMigration])
  assert.deepEqual(status.pending, migrationNames.slice(1))
  assert.equal(status.hasErrors, true)
  assertReadOnlyQueries(calls)
})

test("migration runner rejects skinz_runtime_v2 before any schema change", async () => {
  const { sql, calls } = createMockSql({
    ...authorizedRole,
    role_name: "skinz_runtime_v2",
  })

  await assert.rejects(runMigrations({ sql }), /skinz_runtime_v2 ist nicht zulässig/)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].type, "tag")
  assert.match(calls[0].statement, /current_user AS role_name/)
})

test("migration runner requires schema DDL and existing-object ownership privileges", async () => {
  const { sql, calls } = createMockSql({
    ...authorizedRole,
    role_name: "custom_limited_role",
    can_create_in_schema: false,
  })

  await assert.rejects(runMigrations({ sql }), /nicht für Schemaänderungen autorisiert/)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].type, "tag")
})

test("migration runner checks permissions first and applies migrations in filename order", async () => {
  const { sql, calls } = createMockSql(authorizedRole)
  const originalLog = console.log
  console.log = () => {}

  try {
    await runMigrations({ sql, migrationDirectory })
  } finally {
    console.log = originalLog
  }

  const preflightIndex = calls.findIndex(
    (call) =>
      call.type === "tag" && call.statement.includes("current_user AS role_name")
  )
  const migrationTableIndex = calls.findIndex(
    (call) =>
      call.type === "tag" &&
      call.statement.includes("CREATE TABLE IF NOT EXISTS schema_migrations")
  )
  const appliedMigrations = calls
    .filter(
      (call) =>
        call.type === "tag" &&
        call.statement.includes("INSERT INTO schema_migrations")
    )
    .map((call) => call.values[0])
  const expectedMigrations = (await readdir(migrationDirectory))
    .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
    .sort((first, second) => first.localeCompare(second))

  assert.ok(preflightIndex >= 0)
  assert.ok(migrationTableIndex > preflightIndex)
  assert.deepEqual(appliedMigrations, expectedMigrations)
  assert.equal(
    calls.filter((call) => call.type === "transaction").length,
    expectedMigrations.length
  )
})
