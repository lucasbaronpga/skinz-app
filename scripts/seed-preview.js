import { randomUUID } from "node:crypto"
import path from "node:path"
import { pathToFileURL } from "node:url"
import bcrypt from "bcryptjs"
import { neon, neonConfig } from "@neondatabase/serverless"

const TEST_DATABASE_ENV = "SKINZ_NEON_TEST_DATABASE_URL"
const ALLOWED_TEST_HOST =
  "ep-polished-bonus-a2fswpdu-pooler.eu-central-1.aws.neon.tech"
const PRODUCTION_HOST =
  "ep-weathered-mouse-a2s1gfzo-pooler.eu-central-1.aws.neon.tech"
const EXPECTED_DATABASE_USER = "skinz_runtime_v2"
const EXPECTED_DATABASE_NAME = "neondb"
const BCRYPT_ROUNDS = 12
const MINIMUM_PASSWORD_LENGTH = 12

const DEMO_USERS = Object.freeze([
  {
    displayName: "Demo Adler",
    shortName: "DAD",
    email: "demo.adler@example.test",
    handicapIndex: 12.4,
    passwordVariable: "SKINZ_PREVIEW_PASSWORD_ADLER",
  },
  {
    displayName: "Demo Birdie",
    shortName: "DBI",
    email: "demo.birdie@example.test",
    handicapIndex: 21.7,
    passwordVariable: "SKINZ_PREVIEW_PASSWORD_BIRDIE",
  },
  {
    displayName: "Demo Eagle",
    shortName: "DEG",
    email: "demo.eagle@example.test",
    handicapIndex: 8.6,
    passwordVariable: "SKINZ_PREVIEW_PASSWORD_EAGLE",
  },
  {
    displayName: "Demo Albatros",
    shortName: "DAL",
    email: "demo.albatros@example.test",
    handicapIndex: 36.0,
    passwordVariable: "SKINZ_PREVIEW_PASSWORD_ALBATROS",
  },
])

const DEMO_CLUB = Object.freeze({
  name: "Skinz Preview Test Club",
  location: "Preview Test Branch",
  state: "TEST",
  country: "Deutschland",
})

const DEMO_COURSE = Object.freeze({
  name: "Skinz Preview Nine",
  holeCount: 9,
  pars: [4, 4, 3, 5, 4, 4, 5, 3, 4],
  handicapIndexes: [1, 2, 3, 4, 5, 6, 7, 8, 9],
})

const DEMO_TEE = Object.freeze({
  name: "Preview Demo Tee",
  color: "gold",
  ratingCategory: "demo",
  courseRating: 40.0,
  slopeRating: 100,
  lengthsMeters: [330, 340, 145, 470, 320, 155, 360, 480, 330],
})

export const PREVIEW_SEED_COUNTS = Object.freeze({
  users: DEMO_USERS.length,
  golfClubs: 1,
  golfCourses: 1,
  golfCourseHoles: DEMO_COURSE.holeCount,
  golfCourseTees: 1,
  golfCourseTeeHoles: DEMO_COURSE.holeCount,
})

export class PreviewSeedError extends Error {}

function fail(message) {
  throw new PreviewSeedError(message)
}

export function buildPreviewSeedData({ idFactory = randomUUID } = {}) {
  const clubId = idFactory()
  const courseId = idFactory()
  const teeId = idFactory()
  const holes = DEMO_COURSE.pars.map((par, index) => ({
    id: idFactory(),
    holeNumber: index + 1,
    par,
    handicapIndex: DEMO_COURSE.handicapIndexes[index],
    lengthMeters: DEMO_TEE.lengthsMeters[index],
  }))

  const users = DEMO_USERS.map((user) => {
    const id = idFactory()

    return {
      id,
      ...user,
      role: "user",
      status: "active",
      emailVerified: true,
      approvedBy: id,
    }
  })

  return {
    club: { id: clubId, ...DEMO_CLUB },
    course: { id: courseId, clubId, ...DEMO_COURSE },
    holes: holes.map(({ lengthMeters: _lengthMeters, ...hole }) => hole),
    tee: { id: teeId, courseId, ...DEMO_TEE },
    teeHoles: holes.map((hole) => ({
      teeId,
      holeId: hole.id,
      lengthMeters: hole.lengthMeters,
    })),
    users: users.map(({ passwordVariable: _passwordVariable, ...user }) => user),
  }
}

function validatePreviewSeedData(data) {
  const ids = [
    data.club.id,
    data.course.id,
    data.tee.id,
    ...data.holes.map((hole) => hole.id),
    ...data.users.map((user) => user.id),
  ]
  const userEmails = data.users.map((user) => user.email)
  const shortNames = data.users.map((user) => user.shortName)
  const holeIds = new Set(data.holes.map((hole) => hole.id))

  if (
    data.users.length !== PREVIEW_SEED_COUNTS.users ||
    data.holes.length !== PREVIEW_SEED_COUNTS.golfCourseHoles ||
    data.teeHoles.length !== PREVIEW_SEED_COUNTS.golfCourseTeeHoles ||
    data.course.holeCount !== PREVIEW_SEED_COUNTS.golfCourseHoles
  ) {
    fail("Der lokale Preview-Datensatz hat einen unerwarteten Umfang.")
  }
  if (
    ids.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) ||
    new Set(ids).size !== ids.length
  ) {
    fail("Die Preview-Datensätze benötigen eindeutige zufällige UUIDs.")
  }
  if (
    userEmails.some((email) => !email.endsWith("@example.test")) ||
    new Set(userEmails).size !== data.users.length ||
    new Set(shortNames).size !== data.users.length ||
    shortNames.some((shortName) => !/^[A-Z0-9]{2,4}$/.test(shortName))
  ) {
    fail("Demo-E-Mail-Adressen oder Benutzernamen sind nicht eindeutig synthetisch.")
  }
  if (
    data.holes.some(
      (hole, index) =>
        hole.holeNumber !== index + 1 ||
        hole.handicapIndex !== index + 1 ||
        !Number.isInteger(hole.par) ||
        hole.par < 3 ||
        hole.par > 6
    ) ||
    data.holes.reduce((total, hole) => total + hole.par, 0) !== 36
  ) {
    fail("Die lokalen Golfplatz-Lochdaten sind inkonsistent.")
  }
  if (
    data.tee.courseId !== data.course.id ||
    data.tee.courseRating < 40 ||
    data.tee.courseRating > 100 ||
    data.tee.slopeRating < 55 ||
    data.tee.slopeRating > 155 ||
    data.teeHoles.some(
      (teeHole) =>
        teeHole.teeId !== data.tee.id ||
        !holeIds.has(teeHole.holeId) ||
        !Number.isInteger(teeHole.lengthMeters) ||
        teeHole.lengthMeters < 1 ||
        teeHole.lengthMeters > 1000
    ) ||
    new Set(data.teeHoles.map((teeHole) => teeHole.holeId)).size !==
      data.holes.length
  ) {
    fail("Die lokalen Tee-Daten sind inkonsistent.")
  }
  if (
    data.users.some(
      (user) =>
        user.role !== "user" ||
        user.status !== "active" ||
        !user.emailVerified ||
        user.approvedBy !== user.id ||
        "password" in user
    )
  ) {
    fail("Demo-Konten sind nicht im erwarteten sicheren Zustand.")
  }
}

function validateTestConnection(environment) {
  const connectionString = environment[TEST_DATABASE_ENV]?.trim()
  if (!connectionString) {
    fail(`${TEST_DATABASE_ENV} ist nicht gesetzt.`)
  }

  if (
    environment.NODE_ENV === "production" ||
    environment.VERCEL_ENV === "production"
  ) {
    fail("Preview-Seeding ist in einer Production-Umgebung nicht zulässig.")
  }

  if (environment.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    fail("TLS-Zertifikatsprüfung ist deaktiviert; Seed-Vorgang abgebrochen.")
  }

  let url
  try {
    url = new URL(connectionString)
  } catch {
    fail("Die Testverbindung hat ein ungültiges URL-Format.")
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    fail("Die Testverbindung muss das PostgreSQL-Protokoll verwenden.")
  }
  if (url.hostname === PRODUCTION_HOST || url.hostname !== ALLOWED_TEST_HOST) {
    fail("Der Datenbank-Host ist nicht für Preview-Seeding freigegeben.")
  }
  if (url.username !== EXPECTED_DATABASE_USER) {
    fail("Die Testverbindung verwendet nicht die freigegebene Datenbankrolle.")
  }
  let databaseName
  try {
    databaseName = decodeURIComponent(url.pathname.slice(1))
  } catch {
    fail("Die Testverbindung enthält einen ungültigen Datenbanknamen.")
  }
  if (databaseName !== EXPECTED_DATABASE_NAME) {
    fail("Die Testverbindung verwendet nicht die freigegebene Datenbank.")
  }
  if (!url.password || (url.port && url.port !== "5432")) {
    fail("Die Testverbindung enthält eine ungültige Verbindungsadresse.")
  }
  if (url.hash) {
    fail("Fragmente sind in der Testverbindung nicht zulässig.")
  }

  const parameters = [...url.searchParams.entries()]
  const parameterValues = new Map()
  for (const [name, value] of parameters) {
    if (!["sslmode", "channel_binding"].includes(name)) {
      fail("Die Testverbindung enthält einen nicht freigegebenen URL-Parameter.")
    }

    if (parameterValues.has(name)) {
      fail("Doppelte URL-Parameter sind in der Testverbindung nicht zulässig.")
    }
    parameterValues.set(name, value)
  }

  if (parameterValues.get("sslmode") !== "require") {
    fail("Die Testverbindung muss SSL/TLS zwingend aktivieren.")
  }
  if (
    parameterValues.has("channel_binding") &&
    parameterValues.get("channel_binding") !== "require"
  ) {
    fail("Die Testverbindung enthält eine unsichere Channel-Binding-Konfiguration.")
  }

  return connectionString
}

function readDemoPasswords(environment) {
  const passwords = DEMO_USERS.map((user) => {
    const password = environment[user.passwordVariable]
    if (typeof password !== "string" || password.length < MINIMUM_PASSWORD_LENGTH) {
      fail(`${user.passwordVariable} muss ein Testpasswort mit mindestens 12 Zeichen enthalten.`)
    }
    if (Buffer.byteLength(password, "utf8") > 72) {
      fail(`${user.passwordVariable} überschreitet die sichere Passwortlänge.`)
    }
    return password
  })

  if (new Set(passwords).size !== passwords.length) {
    fail("Für jedes Demo-Konto muss ein eigenes Testpasswort bereitgestellt werden.")
  }

  return passwords
}

function configureSecureTransport(transportConfig, environment) {
  if (typeof globalThis.fetch !== "function") {
    fail("Eine TLS-fähige Node.js-Fetch-Implementierung ist nicht verfügbar.")
  }

  if (environment.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    fail("TLS-Zertifikatsprüfung ist deaktiviert; Seed-Vorgang abgebrochen.")
  }

  transportConfig.useSecureWebSocket = true
  transportConfig.fetchFunction = globalThis.fetch
}

async function checkExistingSeedData(sql, data) {
  const rows = await sql`
    SELECT
      EXISTS (
        SELECT 1
        FROM users
        WHERE email = ANY(${data.users.map((user) => user.email)}::text[])
           OR short_name = ANY(${data.users.map((user) => user.shortName)}::text[])
      ) AS users_exist,
      EXISTS (
        SELECT 1
        FROM golf_clubs
        WHERE LOWER(BTRIM(name)) = LOWER(BTRIM(${data.club.name}))
          AND LOWER(BTRIM(COALESCE(location, ''))) =
              LOWER(BTRIM(${data.club.location}))
      ) AS club_exists,
      EXISTS (
        SELECT 1
        FROM golf_courses
        WHERE LOWER(BTRIM(name)) = LOWER(BTRIM(${data.course.name}))
      ) AS course_exists
  `

  const result = rows[0]
  if (!result || typeof result.users_exist !== "boolean" ||
      typeof result.club_exists !== "boolean" ||
      typeof result.course_exists !== "boolean") {
    fail("Vorhandene Seed-Daten konnten nicht sicher geprüft werden.")
  }
  if (result.users_exist || result.club_exists || result.course_exists) {
    fail("Mindestens ein Preview-Datensatz existiert bereits; es wurde nichts geändert.")
  }
}

function buildInsertQueries(sql, data, passwordHashes) {
  const queries = [
    sql`
      INSERT INTO golf_clubs (id, name, location, state, country, is_active)
      VALUES (
        ${data.club.id}, ${data.club.name}, ${data.club.location},
        ${data.club.state}, ${data.club.country}, TRUE
      )
    `,
    sql`
      INSERT INTO golf_courses (id, golf_club_id, name, hole_count, is_active)
      VALUES (
        ${data.course.id}, ${data.course.clubId}, ${data.course.name},
        ${data.course.holeCount}, TRUE
      )
    `,
  ]

  for (const hole of data.holes) {
    queries.push(sql`
      INSERT INTO golf_course_holes (id, golf_course_id, hole_number, par, handicap_index)
      VALUES (
        ${hole.id}, ${data.course.id}, ${hole.holeNumber},
        ${hole.par}, ${hole.handicapIndex}
      )
    `)
  }

  queries.push(sql`
    INSERT INTO golf_course_tees (
      id, golf_course_id, name, color, rating_category,
      course_rating, slope_rating, display_order, is_active
    )
    VALUES (
      ${data.tee.id}, ${data.course.id}, ${data.tee.name}, ${data.tee.color},
      ${data.tee.ratingCategory}, ${data.tee.courseRating}, ${data.tee.slopeRating},
      1, TRUE
    )
  `)

  for (const teeHole of data.teeHoles) {
    queries.push(sql`
      INSERT INTO golf_course_tee_holes (
        golf_course_tee_id, golf_course_hole_id, length_meters
      )
      VALUES (${teeHole.teeId}, ${teeHole.holeId}, ${teeHole.lengthMeters})
    `)
  }

  for (const [index, user] of data.users.entries()) {
    queries.push(sql`
      INSERT INTO users (
        id, email, password_hash, display_name, short_name, role, status,
        handicap_index, home_club_id, email_verified_at, approved_at, approved_by
      )
      VALUES (
        ${user.id}, ${user.email}, ${passwordHashes[index]}, ${user.displayName},
        ${user.shortName}, 'user', 'active', ${user.handicapIndex}, ${data.club.id},
        NOW(), NOW(), ${user.approvedBy}
      )
    `)
  }

  return queries
}

function getSummary() {
  return { ...PREVIEW_SEED_COUNTS }
}

export async function runPreviewSeed({
  execute = false,
  environment = process.env,
  createSqlClient = neon,
  passwordHasher = bcrypt.hash,
  transportConfig = neonConfig,
  idFactory = randomUUID,
} = {}) {
  const data = buildPreviewSeedData({ idFactory })
  validatePreviewSeedData(data)
  const summary = getSummary()

  if (!execute) {
    return { mode: "dry-run", summary }
  }

  const connectionString = validateTestConnection(environment)
  const passwords = readDemoPasswords(environment)

  let passwordHashes
  try {
    passwordHashes = await Promise.all(
      passwords.map((password) => passwordHasher(password, BCRYPT_ROUNDS))
    )
  } catch {
    fail("Testpasswörter konnten nicht sicher verarbeitet werden.")
  }

  configureSecureTransport(transportConfig, environment)

  let sql
  try {
    sql = createSqlClient(connectionString)
  } catch {
    fail("Der Preview-Datenbankclient konnte nicht initialisiert werden.")
  }

  try {
    const identityRows = await sql`
      SELECT current_database() AS database_name, current_user AS database_user
    `
    if (
      identityRows[0]?.database_name !== EXPECTED_DATABASE_NAME ||
      identityRows[0]?.database_user !== EXPECTED_DATABASE_USER
    ) {
      fail("Die verbundene Datenbank hat nicht die freigegebene Testidentität.")
    }

    await checkExistingSeedData(sql, data)
    const queries = buildInsertQueries(sql, data, passwordHashes)
    await sql.transaction(queries)
  } catch (error) {
    if (error instanceof PreviewSeedError) throw error
    fail("Preview-Seeding fehlgeschlagen; technische Details wurden unterdrückt.")
  }

  return { mode: "executed", summary }
}

function parseArguments(argumentsList) {
  if (argumentsList.length === 0) return { execute: false }
  if (argumentsList.length === 1 && argumentsList[0] === "--execute") {
    return { execute: true }
  }

  fail("Erlaubt ist ausschließlich die Option --execute.")
}

function logSummary(result) {
  console.log(
    result.mode === "dry-run"
      ? "Dry-Run: Es wurde keine Datenbankverbindung hergestellt."
      : "Preview-Testdaten wurden in einer Transaktion angelegt."
  )
  console.log(
    `Geplant: ${result.summary.users} Spieler, ${result.summary.golfClubs} Golfclub, ` +
      `${result.summary.golfCourses} Golfplatz, ${result.summary.golfCourseHoles} Löcher, ` +
      `${result.summary.golfCourseTees} Tee und ${result.summary.golfCourseTeeHoles} Tee-Loch-Zuordnungen.`
  )
}

async function main() {
  try {
    const options = parseArguments(process.argv.slice(2))
    const result = await runPreviewSeed(options)
    logSummary(result)
  } catch (error) {
    console.error("Preview-Seeding abgebrochen.")
    console.error(
      error instanceof PreviewSeedError
        ? error.message
        : "Technische Details wurden unterdrückt."
    )
    process.exitCode = 1
  }
}

const isMainModule =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url

if (isMainModule) {
  await main()
}
