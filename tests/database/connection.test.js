import assert from "node:assert/strict"
import test from "node:test"

const databaseModuleUrl = new URL("../../lib/database.js", import.meta.url)
let moduleCounter = 0

async function loadFreshDatabaseModule() {
  const url = new URL(databaseModuleUrl)
  url.searchParams.set("test", String(++moduleCounter))
  return import(url.href)
}

function restoreEnvironment(environment) {
  for (const [name, value] of Object.entries(environment)) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
}

test("runtime and migration clients use separate environment variables and caches", async () => {
  const originalEnvironment = {
    DATABASE_URL: process.env.DATABASE_URL,
    DATABASE_MIGRATION_URL: process.env.DATABASE_MIGRATION_URL,
  }

  try {
    process.env.DATABASE_URL =
      "postgresql://test:test@runtime.example.invalid/skinz"
    delete process.env.DATABASE_MIGRATION_URL

    const runtimeDatabase = await loadFreshDatabaseModule()
    const runtimeClient = runtimeDatabase.getSql()

    assert.equal(typeof runtimeClient, "function")
    assert.strictEqual(runtimeDatabase.getSql(), runtimeClient)
    assert.throws(runtimeDatabase.getMigrationSql, {
      message: runtimeDatabase.MIGRATION_DATABASE_URL_MISSING_MESSAGE,
    })

    delete process.env.DATABASE_URL
    process.env.DATABASE_MIGRATION_URL =
      "postgresql://test:test@migration.example.invalid/skinz"

    const migrationDatabase = await loadFreshDatabaseModule()
    const migrationClient = migrationDatabase.getMigrationSql()

    assert.equal(typeof migrationClient, "function")
    assert.strictEqual(migrationDatabase.getMigrationSql(), migrationClient)
    assert.throws(migrationDatabase.getSql, /DATABASE_URL ist nicht gesetzt/)

    process.env.DATABASE_URL =
      "postgresql://test:test@runtime.example.invalid/skinz"
    const isolatedDatabase = await loadFreshDatabaseModule()
    assert.notStrictEqual(
      isolatedDatabase.getSql(),
      isolatedDatabase.getMigrationSql()
    )
  } finally {
    restoreEnvironment(originalEnvironment)
  }
})
