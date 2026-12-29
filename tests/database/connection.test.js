import assert from "node:assert/strict"
import test from "node:test"
import {
  createDatabaseClients,
  MIGRATION_DATABASE_URL_MISSING_MESSAGE,
  RUNTIME_DATABASE_URL_MISSING_MESSAGE,
} from "../../lib/database.js"

const productionRuntimeUrl =
  "postgresql://skinz_runtime_v2:mock-password@ep-weathered-mouse-a2s1gfzo-pooler.eu-central-1.aws.neon.tech/neondb"
const previewRuntimeUrl =
  "postgresql://skinz_runtime_v2:mock-password@ep-polished-bonus-a2fswpdu-pooler.eu-central-1.aws.neon.tech/neondb"

function createMockClientFactory() {
  const urls = []
  const createSqlClient = (url) => {
    urls.push(url)
    const client = async () => []

    client.query = async () => []
    client.transaction = async () => []
    return client
  }

  return { createSqlClient, urls }
}

test("runtime uses SKINZ_RUNTIME_DATABASE_URL exclusively", () => {
  const runtimeUrl = "postgresql://runtime:mock@runtime.example.invalid/skinz"
  const { createSqlClient, urls } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "development",
      SKINZ_RUNTIME_DATABASE_URL: runtimeUrl,
      DATABASE_URL: "postgresql://legacy:mock@legacy.example.invalid/skinz",
      SKINZ_ALLOW_LEGACY_DATABASE: "true",
    },
    createSqlClient,
  })

  const sql = database.getSql()

  assert.equal(typeof sql, "function")
  assert.deepEqual(urls, [runtimeUrl])
  assert.strictEqual(database.getSql(), sql)
})

test("module setup and client selection do not execute SQL", () => {
  let factoryCalls = 0
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "development",
      SKINZ_RUNTIME_DATABASE_URL:
        "postgresql://runtime:mock@runtime.example.invalid/skinz",
    },
    createSqlClient: () => {
      factoryCalls += 1
      return async () => []
    },
  })

  assert.equal(factoryCalls, 0)
  database.getSql()
  assert.equal(factoryCalls, 1)
})

test("missing production runtime URL fails without falling back", () => {
  const { createSqlClient, urls } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      DATABASE_URL: "postgresql://legacy:mock@legacy.example.invalid/skinz",
    },
    createSqlClient,
  })

  assert.throws(database.getSql, {
    message: RUNTIME_DATABASE_URL_MISSING_MESSAGE,
  })
  assert.deepEqual(urls, [])
})

test("preview uses the test endpoint when NODE_ENV is production", () => {
  const { createSqlClient, urls } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      VERCEL_ENV: "preview",
      SKINZ_RUNTIME_DATABASE_URL: previewRuntimeUrl,
    },
    createSqlClient,
  })

  database.getSql()
  assert.deepEqual(urls, [previewRuntimeUrl])
})

test("preview rejects the production endpoint", () => {
  const { createSqlClient, urls } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      VERCEL_ENV: "preview",
      SKINZ_RUNTIME_DATABASE_URL: productionRuntimeUrl,
    },
    createSqlClient,
  })

  assert.throws(database.getSql, /Preview-konfiguration \(host\)/)
  assert.deepEqual(urls, [])
})

test(
  "preview does not fall back to DATABASE_URL when its runtime URL is missing",
  () => {
    const { createSqlClient, urls } = createMockClientFactory()
    const database = createDatabaseClients({
      environment: {
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        DATABASE_URL: productionRuntimeUrl,
      },
      createSqlClient,
    })

    assert.throws(database.getSql, {
      message: RUNTIME_DATABASE_URL_MISSING_MESSAGE,
    })
    assert.deepEqual(urls, [])
  }
)

test("explicit local legacy mode uses DATABASE_URL", () => {
  const legacyUrl = "postgresql://legacy:mock@legacy.example.invalid/skinz"
  const { createSqlClient, urls } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "development",
      DATABASE_URL: legacyUrl,
      SKINZ_ALLOW_LEGACY_DATABASE: "true",
    },
    createSqlClient,
  })

  database.getSql()
  assert.deepEqual(urls, [legacyUrl])
})

test("production rejects the legacy flag even when the new URL is configured", () => {
  const { createSqlClient, urls } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      SKINZ_RUNTIME_DATABASE_URL: productionRuntimeUrl,
      SKINZ_ALLOW_LEGACY_DATABASE: "true",
    },
    createSqlClient,
  })

  assert.throws(database.getSql, /ausschließlich in lokaler Entwicklung/)
  assert.deepEqual(urls, [])
})

test("legacy mode is rejected outside local development", () => {
  const { createSqlClient, urls } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://legacy:mock@legacy.example.invalid/skinz",
      SKINZ_ALLOW_LEGACY_DATABASE: "true",
    },
    createSqlClient,
  })

  assert.throws(database.getSql, /ausschließlich in lokaler Entwicklung/)
  assert.deepEqual(urls, [])
})

for (const [field, expectedMessage, runtimeUrl] of [
  [
    "Benutzer",
    "user",
    "postgresql://wrong_role:mock-password@ep-weathered-mouse-a2s1gfzo-pooler.eu-central-1.aws.neon.tech/neondb",
  ],
  [
    "Host",
    "host",
    "postgresql://skinz_runtime_v2:mock-password@wrong.example.invalid/neondb",
  ],
  [
    "Datenbank",
    "database",
    "postgresql://skinz_runtime_v2:mock-password@ep-weathered-mouse-a2s1gfzo-pooler.eu-central-1.aws.neon.tech/wrong_db",
  ],
]) {
  test(`production rejects an unexpected database ${field}`, () => {
    const { createSqlClient, urls } = createMockClientFactory()
    const database = createDatabaseClients({
      environment: {
        NODE_ENV: "production",
        VERCEL_ENV: "production",
        SKINZ_RUNTIME_DATABASE_URL: runtimeUrl,
      },
      createSqlClient,
    })

    assert.throws(database.getSql, new RegExp(expectedMessage))
    assert.deepEqual(urls, [])
  })
}

test("production validates the configured identity before creating a client", () => {
  const { createSqlClient, urls } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      SKINZ_RUNTIME_DATABASE_URL: productionRuntimeUrl,
    },
    createSqlClient,
  })

  database.getSql()
  assert.deepEqual(urls, [productionRuntimeUrl])
})

test("production rejects the preview endpoint", () => {
  const { createSqlClient, urls } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      SKINZ_RUNTIME_DATABASE_URL: previewRuntimeUrl,
    },
    createSqlClient,
  })

  assert.throws(database.getSql, /Produktionskonfiguration \(host\)/)
  assert.deepEqual(urls, [])
})

test("malformed production URL errors do not include credentials", () => {
  const secret = "mock-secret-that-must-not-leak"
  const connectionString = `not-a-url-${secret}`
  const { createSqlClient } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      SKINZ_RUNTIME_DATABASE_URL: connectionString,
    },
    createSqlClient,
  })

  assert.throws(database.getSql, (error) => {
    assert.match(error.message, /SKINZ_RUNTIME_DATABASE_URL/)
    assert.doesNotMatch(error.message, /mock-secret-that-must-not-leak/)
    assert.doesNotMatch(error.message, /not-a-url/)
    return true
  })
})

test("production identity errors do not expose connection secrets", () => {
  const secret = "mock-secret-that-must-not-leak"
  const connectionString = `postgresql://wrong_role:${secret}@ep-weathered-mouse-a2s1gfzo-pooler.eu-central-1.aws.neon.tech/neondb`
  const { createSqlClient } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      SKINZ_RUNTIME_DATABASE_URL: connectionString,
    },
    createSqlClient,
  })

  assert.throws(database.getSql, (error) => {
    assert.match(error.message, /user/)
    assert.doesNotMatch(error.message, /mock-secret-that-must-not-leak/)
    assert.doesNotMatch(error.message, /postgresql:\/\//)
    return true
  })
})

test("runtime client initialization errors do not expose connection secrets", () => {
  const secret = "mock-secret-that-must-not-leak"
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      SKINZ_RUNTIME_DATABASE_URL: productionRuntimeUrl.replace(
        "mock-password",
        secret
      ),
    },
    createSqlClient: (url) => {
      throw new Error(url)
    },
  })

  assert.throws(database.getSql, (error) => {
    assert.match(error.message, /Runtime-Datenbankclient/)
    assert.doesNotMatch(error.message, /mock-secret-that-must-not-leak/)
    assert.doesNotMatch(error.message, /postgresql:\/\//)
    return true
  })
})

test("migration client uses only DATABASE_MIGRATION_URL", () => {
  const migrationUrl =
    "postgresql://migration:mock@migration.example.invalid/skinz"
  const { createSqlClient, urls } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      SKINZ_RUNTIME_DATABASE_URL: productionRuntimeUrl,
      DATABASE_URL: "postgresql://legacy:mock@legacy.example.invalid/skinz",
      DATABASE_MIGRATION_URL: migrationUrl,
    },
    createSqlClient,
  })

  database.getMigrationSql()

  assert.deepEqual(urls, [migrationUrl])
})

test("migration client does not fall back to either runtime variable", () => {
  const { createSqlClient, urls } = createMockClientFactory()
  const database = createDatabaseClients({
    environment: {
      NODE_ENV: "production",
      SKINZ_RUNTIME_DATABASE_URL: productionRuntimeUrl,
      DATABASE_URL: "postgresql://legacy:mock@legacy.example.invalid/skinz",
    },
    createSqlClient,
  })

  assert.throws(database.getMigrationSql, {
    message: MIGRATION_DATABASE_URL_MISSING_MESSAGE,
  })
  assert.deepEqual(urls, [])
})
