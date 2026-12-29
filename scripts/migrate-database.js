import { createHash } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import {
  getMigrationSql,
  MIGRATION_DATABASE_URL_MISSING_MESSAGE,
} from "../lib/database.js"

const currentDirectory = path.dirname(fileURLToPath(import.meta.url))
const migrationsDirectory = path.resolve(currentDirectory, "../database/migrations")
const migrationFilePattern = /^\d{3}_[a-z0-9_]+\.sql$/

class MigrationAuthorizationError extends Error {}

function createChecksum(content) {
  return createHash("sha256").update(content, "utf8").digest("hex")
}

function splitSqlStatements(content) {
  const statements = []
  let statement = ""
  let singleQuoted = false
  let doubleQuoted = false
  let lineComment = false
  let blockComment = false
  let dollarQuoteTag = null

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index]
    const nextCharacter = content[index + 1]

    if (lineComment) {
      statement += character
      if (character === "\n") lineComment = false
      continue
    }

    if (blockComment) {
      statement += character
      if (character === "*" && nextCharacter === "/") {
        statement += nextCharacter
        index += 1
        blockComment = false
      }
      continue
    }

    if (!singleQuoted && !doubleQuoted && !dollarQuoteTag) {
      if (character === "-" && nextCharacter === "-") {
        statement += character + nextCharacter
        index += 1
        lineComment = true
        continue
      }

      if (character === "/" && nextCharacter === "*") {
        statement += character + nextCharacter
        index += 1
        blockComment = true
        continue
      }

      if (character === "$") {
        const remainingContent = content.slice(index)
        const dollarQuoteMatch = remainingContent.match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/)

        if (dollarQuoteMatch) {
          dollarQuoteTag = dollarQuoteMatch[0]
          statement += dollarQuoteTag
          index += dollarQuoteTag.length - 1
          continue
        }
      }
    } else if (dollarQuoteTag && content.startsWith(dollarQuoteTag, index)) {
      statement += dollarQuoteTag
      index += dollarQuoteTag.length - 1
      dollarQuoteTag = null
      continue
    }

    if (!doubleQuoted && !dollarQuoteTag && character === "'") {
      statement += character

      if (singleQuoted && nextCharacter === "'") {
        statement += nextCharacter
        index += 1
      } else {
        singleQuoted = !singleQuoted
      }
      continue
    }

    if (!singleQuoted && !dollarQuoteTag && character === '"') {
      statement += character

      if (doubleQuoted && nextCharacter === '"') {
        statement += nextCharacter
        index += 1
      } else {
        doubleQuoted = !doubleQuoted
      }
      continue
    }

    if (
      character === ";" &&
      !singleQuoted &&
      !doubleQuoted &&
      !dollarQuoteTag
    ) {
      const normalizedStatement = statement.trim()
      if (normalizedStatement) statements.push(normalizedStatement)
      statement = ""
      continue
    }

    statement += character
  }

  const finalStatement = statement.trim()
  if (finalStatement) statements.push(finalStatement)

  if (singleQuoted || doubleQuoted || blockComment || dollarQuoteTag) {
    throw new Error("Die SQL-Migration enthaelt einen nicht abgeschlossenen Ausdruck.")
  }

  return statements
}

async function getMigrationFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })

  return entries
    .filter((entry) => entry.isFile() && migrationFilePattern.test(entry.name))
    .map((entry) => entry.name)
    .sort((first, second) => first.localeCompare(second))
}

async function verifyMigrationPermissions(sql) {
  const rows = await sql`
    SELECT
      current_user AS role_name,
      current_schema() AS schema_name,
      COALESCE(
        has_schema_privilege(current_user, current_schema(), 'USAGE'),
        FALSE
      ) AS can_use_schema,
      COALESCE(
        has_schema_privilege(current_user, current_schema(), 'CREATE'),
        FALSE
      ) AS can_create_in_schema,
      NOT EXISTS (
        SELECT 1
        FROM pg_class AS relation
        JOIN pg_namespace AS namespace
          ON namespace.oid = relation.relnamespace
        WHERE namespace.nspname = current_schema()
          AND relation.relkind IN ('r', 'p', 'S')
          AND NOT pg_has_role(current_user, relation.relowner, 'USAGE')
      ) AS can_alter_existing_relations
  `
  const role = rows[0]

  if (
    !role ||
    role.role_name === "skinz_runtime_v2" ||
    !role.schema_name ||
    role.can_use_schema !== true ||
    role.can_create_in_schema !== true ||
    role.can_alter_existing_relations !== true
  ) {
    throw new MigrationAuthorizationError(
      "Migrationen abgebrochen: Die Datenbankrolle ist nicht für Schemaänderungen autorisiert. Erforderlich sind USAGE und CREATE im aktiven Schema sowie Eigentümer- oder geerbte Eigentümerrechte auf vorhandenen Tabellen und Sequenzen. skinz_runtime_v2 ist nicht zulässig."
    )
  }

  return role
}

async function ensureMigrationTable(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      migration_name TEXT NOT NULL UNIQUE,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
}

async function getAppliedMigrations(sql) {
  const rows = await sql`
    SELECT migration_name, checksum
    FROM schema_migrations
    ORDER BY migration_name
  `

  return new Map(rows.map((row) => [row.migration_name, row.checksum]))
}

export async function checkMigrations({
  sql = getMigrationSql(),
  migrationDirectory = migrationsDirectory,
} = {}) {
  const permissions = await verifyMigrationPermissions(sql)
  const migrationFiles = await getMigrationFiles(migrationDirectory)
  const tableRows = await sql`
    SELECT to_regclass('schema_migrations') AS migration_table
  `
  const trackingTableExists = Boolean(tableRows[0]?.migration_table)

  if (!trackingTableExists) {
    return {
      permissions,
      trackingTableExists: false,
      applied: [],
      pending: [],
      unverified: migrationFiles,
      checksumMismatches: [],
      unexpectedApplied: [],
      hasErrors: true,
    }
  }

  const appliedMigrations = await getAppliedMigrations(sql)
  const applied = []
  const pending = []
  const checksumMismatches = []
  const localMigrationNames = new Set(migrationFiles)

  for (const migrationName of migrationFiles) {
    const migrationPath = path.join(migrationDirectory, migrationName)
    const migrationSql = await readFile(migrationPath, "utf8")
    const localChecksum = createChecksum(migrationSql)
    const storedChecksum = appliedMigrations.get(migrationName)

    if (!appliedMigrations.has(migrationName)) {
      pending.push(migrationName)
    } else if (storedChecksum !== localChecksum) {
      checksumMismatches.push(migrationName)
    } else {
      applied.push(migrationName)
    }
  }

  const unexpectedApplied = [...appliedMigrations.keys()].filter(
    (migrationName) => !localMigrationNames.has(migrationName)
  )

  return {
    permissions,
    trackingTableExists: true,
    applied,
    pending,
    unverified: [],
    checksumMismatches,
    unexpectedApplied,
    hasErrors:
      checksumMismatches.length > 0 || unexpectedApplied.length > 0,
  }
}

async function applyMigration(sql, migrationName, migrationSql, checksum) {
  const statements = splitSqlStatements(migrationSql)

  if (statements.length === 0) {
    throw new Error(`Migration ${migrationName} enthaelt keine SQL-Anweisungen.`)
  }

  const transactionQueries = statements.map((statement) => sql.query(statement))
  transactionQueries.push(
    sql`
      INSERT INTO schema_migrations (migration_name, checksum)
      VALUES (${migrationName}, ${checksum})
    `
  )

  await sql.transaction(transactionQueries)
}

export async function runMigrations({
  sql = getMigrationSql(),
  migrationDirectory = migrationsDirectory,
} = {}) {
  await verifyMigrationPermissions(sql)
  const migrationFiles = await getMigrationFiles(migrationDirectory)

  if (migrationFiles.length === 0) {
    console.log("No migration files found.")
    return
  }

  await ensureMigrationTable(sql)
  const appliedMigrations = await getAppliedMigrations(sql)
  let appliedCount = 0

  for (const migrationName of migrationFiles) {
    const migrationPath = path.join(migrationDirectory, migrationName)
    const migrationSql = await readFile(migrationPath, "utf8")
    const checksum = createChecksum(migrationSql)
    const storedChecksum = appliedMigrations.get(migrationName)

    if (storedChecksum) {
      if (storedChecksum !== checksum) {
        throw new Error(
          `Migration ${migrationName} wurde nach ihrer Ausfuehrung veraendert.`
        )
      }

      console.log(`Skipped: ${migrationName}`)
      continue
    }

    await applyMigration(sql, migrationName, migrationSql, checksum)
    appliedCount += 1
    console.log(`Applied: ${migrationName}`)
  }

  console.log(
    appliedCount > 0
      ? `Database migration complete. Applied: ${appliedCount}`
      : "Database schema is already up to date."
  )
}

function getMode(argumentsList) {
  if (argumentsList.length === 0) return "migrate"
  if (argumentsList.length === 1 && argumentsList[0] === "--check") {
    return "check"
  }

  throw new Error("Unbekannte Option. Erlaubt ist ausschließlich --check.")
}

function logMigrationCheck(status) {
  console.log("Migration permissions: authorized.")

  if (!status.trackingTableExists) {
    console.log(
      "schema_migrations fehlt; angewandte und ausstehende Migrationen sind nicht verifizierbar. Es wurde keine Tabelle erstellt."
    )
    for (const migrationName of status.unverified) {
      console.log(`Unverified: ${migrationName}`)
    }

    return
  }

  console.log(`Applied migrations: ${status.applied.length}`)
  console.log(`Pending migrations: ${status.pending.length}`)
  console.log(`Checksum mismatches: ${status.checksumMismatches.length}`)
  console.log(`Unexpected applied migrations: ${status.unexpectedApplied.length}`)

  for (const migrationName of status.applied) {
    console.log(`Applied: ${migrationName}`)
  }

  for (const migrationName of status.checksumMismatches) {
    console.error(`Checksum mismatch: ${migrationName}`)
  }

  for (const migrationName of status.unexpectedApplied) {
    console.error(`Applied migration missing from local files: ${migrationName}`)
  }

  for (const migrationName of status.pending) {
    console.log(`Pending: ${migrationName}`)
  }
}

async function main() {
  try {
    const mode = getMode(process.argv.slice(2))

    if (mode === "check") {
      const status = await checkMigrations()
      logMigrationCheck(status)
      if (status.hasErrors) process.exitCode = 1
      return
    }

    await runMigrations()
  } catch (error) {
    console.error("Database migration failed.")

    if (
      error instanceof MigrationAuthorizationError ||
      (error instanceof Error &&
        error.message === MIGRATION_DATABASE_URL_MISSING_MESSAGE)
    ) {
      console.error(error.message)
    } else {
      console.error(
        "Migration details were suppressed to protect database credentials."
      )
    }

    process.exitCode = 1
  }
}

const isMainModule =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url

if (isMainModule) {
  await main()
}
