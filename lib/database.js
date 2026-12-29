import { neon } from "@neondatabase/serverless"

export const MIGRATION_DATABASE_URL_MISSING_MESSAGE =
  "DATABASE_MIGRATION_URL ist nicht gesetzt. Migrationen wurden nicht gestartet."

function getDatabaseUrl(environmentVariable) {
  const databaseUrl = process.env[environmentVariable]

  if (!databaseUrl || !databaseUrl.trim()) {
    if (environmentVariable === "DATABASE_MIGRATION_URL") {
      throw new Error(MIGRATION_DATABASE_URL_MISSING_MESSAGE)
    }

    throw new Error(`${environmentVariable} ist nicht gesetzt.`)
  }

  return databaseUrl
}

let sqlClient = null
let migrationSqlClient = null

export function getSql() {
  if (!sqlClient) {
    sqlClient = neon(getDatabaseUrl("DATABASE_URL"))
  }

  return sqlClient
}

export function getMigrationSql() {
  if (!migrationSqlClient) {
    migrationSqlClient = neon(getDatabaseUrl("DATABASE_MIGRATION_URL"))
  }

  return migrationSqlClient
}

export async function checkDatabaseConnection() {
  const sql = getSql()
  const rows = await sql`
    SELECT
      current_database() AS database_name,
      current_user AS database_user,
      version() AS database_version,
      NOW() AS checked_at
  `

  return rows[0]
}
