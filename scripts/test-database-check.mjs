import fs from "node:fs"
import assert from "node:assert/strict"

const file = "api/internal/database-check.js"
let source = fs.readFileSync(file, "utf8")

const authImport =
  'import { requireAdmin } from "../../lib/auth.js"'

const dbImport =
  'import { getSql } from "../../lib/database.js"'

assert.ok(source.includes(authImport))
assert.ok(source.includes(dbImport))

source = source.replace(
  authImport,
  "const requireAdmin = globalThis.__testRequireAdmin"
)

source = source.replace(
  dbImport,
  "const getSql = globalThis.__testGetSql"
)

const moduleUrl =
  "data:text/javascript;base64," +
  Buffer.from(source).toString("base64")

let session = null
let databaseUser = "skinz_runtime_v2"
let databaseName = "neondb"
let sqlCalls = 0

globalThis.__testRequireAdmin = async () => session?.role === "admin" ? session : null

globalThis.__testGetSql = () => {
  return async () => {
    sqlCalls++

    return [{
      database_name: databaseName,
      database_user: databaseUser
    }]
  }
}

const { default: handler } = await import(moduleUrl)

function responseMock() {
  return {
    statusCode: 200,
    headers: {},
    body: null,

    setHeader(name, value) {
      this.headers[name] = value
      return this
    },

    status(code) {
      this.statusCode = code
      return this
    },

    json(body) {
      this.body = body
      return this
    }
  }
}

async function test(name, environment, method, user, expected) {
  process.env.VERCEL_ENV = environment
  session = user

  const before = sqlCalls
  const response = responseMock()

  await handler({ method }, response)

  assert.equal(
    response.statusCode,
    expected,
    `${name}: HTTP-Status`
  )

  assert.equal(
    response.headers["Cache-Control"],
    "no-store"
  )

  if (expected === 200) {
    assert.equal(response.body.databaseIdentityValid, true)
  }

  if (expected === 403 || expected === 404 || expected === 405) {
    assert.equal(
      sqlCalls,
      before,
      `${name}: unerlaubter Datenbankzugriff`
    )
  }

  console.log(`PASS ${name}: HTTP ${expected}`)
}

try {
  await test(
    "Production gesperrt",
    "production",
    "GET",
    { role: "admin" },
    404
  )

  await test(
    "POST gesperrt",
    "preview",
    "POST",
    { role: "admin" },
    405
  )

  await test(
    "Ohne Anmeldung",
    "preview",
    "GET",
    null,
    403
  )

  await test(
    "Normaler Spieler",
    "preview",
    "GET",
    { role: "user" },
    403
  )

  await test(
    "Administrator",
    "preview",
    "GET",
    { role: "admin" },
    200
  )

  databaseUser = "wrong_user"

  await test(
    "Falsche Datenbankrolle",
    "preview",
    "GET",
    { role: "admin" },
    503
  )

  console.log("\nSKINZ A6 SECURITY TESTS: 6/6 PASS")
} finally {
  delete process.env.VERCEL_ENV
  delete globalThis.__testRequireAdmin
  delete globalThis.__testGetSql
}


