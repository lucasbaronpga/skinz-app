import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import test from "node:test"
import {
  buildPreviewSeedData,
  PREVIEW_SEED_COUNTS,
  PreviewSeedError,
  runPreviewSeed,
} from "../../scripts/seed-preview.js"

const TEST_HOST =
  "ep-polished-bonus-a2fswpdu-pooler.eu-central-1.aws.neon.tech"
const TEST_PASSWORDS = [
  randomBytes(24).toString("base64url"),
  randomBytes(24).toString("base64url"),
  randomBytes(24).toString("base64url"),
  randomBytes(24).toString("base64url"),
]

function buildTestConnection({
  user = "skinz_runtime_v2",
  password = randomBytes(24).toString("base64url"),
  host = TEST_HOST,
  database = "neondb",
  parameters = "sslmode=require&channel_binding=require",
} = {}) {
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}/${database}?${parameters}`
}

const TEST_CONNECTION = buildTestConnection()

function createEnvironment(overrides = {}) {
  return {
    NODE_ENV: "development",
    SKINZ_NEON_TEST_DATABASE_URL: TEST_CONNECTION,
    SKINZ_PREVIEW_PASSWORD_ADLER: TEST_PASSWORDS[0],
    SKINZ_PREVIEW_PASSWORD_BIRDIE: TEST_PASSWORDS[1],
    SKINZ_PREVIEW_PASSWORD_EAGLE: TEST_PASSWORDS[2],
    SKINZ_PREVIEW_PASSWORD_ALBATROS: TEST_PASSWORDS[3],
    ...overrides,
  }
}

function createMockSql({
  identityRows = [
    { database_name: "neondb", database_user: "skinz_runtime_v2" },
  ],
  existingRows = [
    { users_exist: false, club_exists: false, course_exists: false },
  ],
} = {}) {
  const calls = []

  const sql = (strings, ...values) => {
    const text = strings.join("?")
    const type = /^\s*SELECT\b/i.test(text) ? "select" : "built"
    calls.push({ type, text, values })

    if (type === "select" && text.includes("current_database() AS database_name")) {
      return Promise.resolve(identityRows)
    }
    if (type === "select" && text.includes("users_exist")) {
      return Promise.resolve(existingRows)
    }

    return { text, values }
  }

  sql.transaction = async (queries) => {
    calls.push({ type: "transaction", queries })
    return []
  }

  return { sql, calls }
}

function deterministicIds() {
  let nextId = 1
  return () =>
    `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`
}

function createExecuteOptions({ mockSql = createMockSql(), ...overrides } = {}) {
  const { sql, calls } = mockSql
  const createdUrls = []
  const transportConfig = { useSecureWebSocket: false, fetchFunction: null }
  const options = {
    execute: true,
    environment: createEnvironment(),
    createSqlClient: (url) => {
      createdUrls.push(url)
      return sql
    },
    passwordHasher: async (_password, _rounds) => "mock-bcrypt-hash",
    transportConfig,
    idFactory: deterministicIds(),
    ...overrides,
  }

  return { options, sql, calls, createdUrls, transportConfig }
}

test("dry-run validates and reports the plan without creating a client", async () => {
  let clientCalls = 0
  let hashCalls = 0

  const result = await runPreviewSeed({
    environment: {},
    createSqlClient: () => {
      clientCalls += 1
      throw new Error("must not be called")
    },
    passwordHasher: async () => {
      hashCalls += 1
    },
  })

  assert.deepEqual(result, { mode: "dry-run", summary: PREVIEW_SEED_COUNTS })
  assert.equal(clientCalls, 0)
  assert.equal(hashCalls, 0)
})

test("missing dedicated test URL fails without using any fallback", async (t) => {
  for (const fallbackName of [
    "DATABASE_URL",
    "DATABASE_MIGRATION_URL",
    "SKINZ_RUNTIME_DATABASE_URL",
  ]) {
    await t.test(`does not fall back to ${fallbackName}`, async () => {
      let clientCalls = 0
      const environment = createEnvironment({
        [fallbackName]: TEST_CONNECTION,
      })
      delete environment.SKINZ_NEON_TEST_DATABASE_URL

      await assert.rejects(
        runPreviewSeed({
          execute: true,
          environment,
          createSqlClient: () => {
            clientCalls += 1
            return createMockSql().sql
          },
        }),
        (error) => {
          assert.ok(error instanceof PreviewSeedError)
          assert.match(error.message, /SKINZ_NEON_TEST_DATABASE_URL/)
          return true
        }
      )
      assert.equal(clientCalls, 0)
    })
  }
})

for (const [label, url] of [
  [
    "production host",
    buildTestConnection({
      host: "ep-weathered-mouse-a2s1gfzo-pooler.eu-central-1.aws.neon.tech",
      parameters: "sslmode=require",
    }),
  ],
  [
    "wrong database",
    buildTestConnection({ database: "otherdb", parameters: "sslmode=require" }),
  ],
  [
    "wrong user",
    buildTestConnection({ user: "other_role", parameters: "sslmode=require" }),
  ],
  [
    "SSL disabled",
    buildTestConnection({ parameters: "sslmode=disable" }),
  ],
  [
    "missing SSL mode",
    buildTestConnection({ parameters: "channel_binding=require" }),
  ],
  [
    "unknown query parameter",
    buildTestConnection({ parameters: "sslmode=require&options=unsafe" }),
  ],
  ["malformed URL", "not-a-valid-postgresql-url"],
]) {
  test(`execute rejects ${label} before creating a client`, async () => {
    let clientCalls = 0
    const environment = createEnvironment({
      SKINZ_NEON_TEST_DATABASE_URL: url,
    })

    await assert.rejects(
      runPreviewSeed({
        execute: true,
        environment,
        createSqlClient: () => {
          clientCalls += 1
          return createMockSql().sql
        },
      }),
      PreviewSeedError
    )
    assert.equal(clientCalls, 0)
  })
}

test("execute rejects disabled TLS certificate validation before connecting", async () => {
  let clientCalls = 0

  await assert.rejects(
    runPreviewSeed({
      execute: true,
      environment: createEnvironment({ NODE_TLS_REJECT_UNAUTHORIZED: "0" }),
      createSqlClient: () => {
        clientCalls += 1
        return createMockSql().sql
      },
    }),
    /Zertifikatsprüfung ist deaktiviert/
  )

  assert.equal(clientCalls, 0)
})

test("execute refuses a Production environment even with the test endpoint", async () => {
  let clientCalls = 0

  await assert.rejects(
    runPreviewSeed({
      execute: true,
      environment: createEnvironment({
        NODE_ENV: "production",
        VERCEL_ENV: "production",
      }),
      createSqlClient: () => {
        clientCalls += 1
        return createMockSql().sql
      },
    }),
    /Production-Umgebung/
  )

  assert.equal(clientCalls, 0)
})

test("seed data contains four synthetic users, one club, one course and valid holes", () => {
  const data = buildPreviewSeedData({ idFactory: deterministicIds() })

  assert.equal(data.users.length, 4)
  assert.equal(PREVIEW_SEED_COUNTS.users, 4)
  assert.equal(PREVIEW_SEED_COUNTS.golfClubs, 1)
  assert.equal(PREVIEW_SEED_COUNTS.golfCourses, 1)
  assert.equal(data.club.name, "Skinz Preview Test Club")
  assert.equal(data.course.name, "Skinz Preview Nine")
  assert.equal(data.course.holeCount, 9)
  assert.equal(data.holes.length, 9)
  assert.equal(data.teeHoles.length, 9)
  assert.equal(data.tee.courseId, data.course.id)
  assert.ok(
    data.teeHoles.every(
      (teeHole) =>
        teeHole.teeId === data.tee.id &&
        data.holes.some((hole) => hole.id === teeHole.holeId) &&
        teeHole.lengthMeters >= 1 &&
        teeHole.lengthMeters <= 1000
    )
  )
  assert.deepEqual(data.holes.map((hole) => hole.holeNumber), [1, 2, 3, 4, 5, 6, 7, 8, 9])
  assert.deepEqual(data.holes.map((hole) => hole.handicapIndex), [1, 2, 3, 4, 5, 6, 7, 8, 9])
  assert.ok(data.holes.every((hole) => hole.par >= 3 && hole.par <= 6))
  assert.equal(
    data.holes.reduce((total, hole) => total + hole.par, 0),
    36
  )
})

test("all demo emails use the reserved example.test domain", () => {
  const data = buildPreviewSeedData({ idFactory: deterministicIds() })

  assert.equal(data.users.length, 4)
  assert.ok(data.users.every((user) => user.email.endsWith("@example.test")))
  assert.equal(new Set(data.users.map((user) => user.email)).size, 4)
  assert.equal(new Set(data.users.map((user) => user.shortName)).size, 4)
})

test("demo accounts are active, verified users approved by their own seeded IDs", () => {
  const data = buildPreviewSeedData({ idFactory: deterministicIds() })

  assert.ok(
    data.users.every(
      (user) =>
        user.role === "user" &&
        user.status === "active" &&
        user.emailVerified &&
        user.approvedBy === user.id
    )
  )
  assert.ok(data.users.every((user) => !("password" in user)))
})

test("any existing demo data aborts before a write transaction", async (t) => {
  for (const existingRows of [
    [{ users_exist: true, club_exists: false, course_exists: false }],
    [{ users_exist: false, club_exists: true, course_exists: false }],
    [{ users_exist: false, club_exists: false, course_exists: true }],
  ]) {
    await t.test(JSON.stringify(existingRows[0]), async () => {
      const { sql, calls } = createMockSql({ existingRows })

      await assert.rejects(
        runPreviewSeed({
          execute: true,
          environment: createEnvironment(),
          createSqlClient: () => sql,
          passwordHasher: async () => "mock-bcrypt-hash",
          transportConfig: {},
          idFactory: deterministicIds(),
        }),
        /existiert bereits/
      )
      assert.equal(calls.some((call) => call.type === "transaction"), false)
      assert.equal(
        calls.some((call) => call.type === "built"),
        false
      )
    })
  }
})

test("server-reported database identity is checked before collision checks and writes", async () => {
  const mockSql = createMockSql({
    identityRows: [
      { database_name: "wrongdb", database_user: "skinz_runtime_v2" },
    ],
  })
  const { options, calls } = createExecuteOptions({ mockSql })

  await assert.rejects(runPreviewSeed(options), /Testidentität/)
  assert.equal(calls.filter((call) => call.type === "select").length, 1)
  assert.equal(calls.some((call) => call.type === "transaction"), false)
})

test("all writes use one Neon transaction and only insert new rows", async () => {
  const hashedPasswords = []
  const { options, calls, createdUrls, transportConfig } =
    createExecuteOptions({
      passwordHasher: async (password, rounds) => {
        hashedPasswords.push({ password, rounds })
        return `mock-bcrypt-hash-${hashedPasswords.length}`
      },
    })
  const result = await runPreviewSeed(options)
  const transactions = calls.filter((call) => call.type === "transaction")

  assert.equal(result.mode, "executed")
  assert.equal(createdUrls.length, 1)
  const parsedUrl = new URL(createdUrls[0])
  assert.equal(parsedUrl.hostname, TEST_HOST)
  assert.equal(parsedUrl.username, "skinz_runtime_v2")
  assert.equal(parsedUrl.pathname, "/neondb")
  assert.equal(parsedUrl.searchParams.get("sslmode"), "require")
  assert.equal(transportConfig.useSecureWebSocket, true)
  assert.equal(transportConfig.fetchFunction, globalThis.fetch)
  assert.equal(hashedPasswords.length, 4)
  assert.ok(hashedPasswords.every((entry) => entry.rounds === 12))
  assert.equal(transactions.length, 1)
  assert.equal(transactions[0].queries.length, 25)
  assert.ok(
    transactions[0].queries.every((query) =>
      /^\s*INSERT INTO\b/i.test(query.text)
    )
  )
  assert.ok(
    calls
      .filter((call) => call.type === "select")
      .every((call) => /^\s*SELECT\b/i.test(call.text))
  )
  const queriesAsText = JSON.stringify(transactions)
  assert.ok(TEST_PASSWORDS.every((password) => !queriesAsText.includes(password)))
})

test("database failures are sanitized and never include URL credentials", async () => {
  const secret = randomBytes(32).toString("base64url")
  const { options } = createExecuteOptions({
    environment: createEnvironment({
      SKINZ_NEON_TEST_DATABASE_URL: buildTestConnection({ password: secret }),
    }),
    createSqlClient: () => {
      const sql = () => Promise.reject(new Error(secret))
      sql.transaction = async () => {
        throw new Error(secret)
      }
      return sql
    },
  })

  await assert.rejects(runPreviewSeed(options), (error) => {
    assert.ok(error instanceof PreviewSeedError)
    assert.equal(error.message.includes(secret), false)
    assert.doesNotMatch(error.message, /postgresql:\/\//)
    return true
  })
})
