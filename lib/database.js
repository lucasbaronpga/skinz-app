import { neon } from "@neondatabase/serverless"

export const MIGRATION_DATABASE_URL_MISSING_MESSAGE =
  "DATABASE_MIGRATION_URL ist nicht gesetzt. Migrationen wurden nicht gestartet."

export const RUNTIME_DATABASE_URL_MISSING_MESSAGE =
  "SKINZ_RUNTIME_DATABASE_URL ist nicht gesetzt. In Production ist kein Legacy-Fallback erlaubt."

const LEGACY_DATABASE_CONFIGURATION_MESSAGE =
  "SKINZ_ALLOW_LEGACY_DATABASE=true ist ausschließlich in lokaler Entwicklung zulässig."
const EXPECTED_RUNTIME_IDENTITIES = {
  production: {
    user: "skinz_runtime_v2",
    database: "neondb",
    host: "ep-weathered-mouse-a2s1gfzo-pooler.eu-central-1.aws.neon.tech",
  },
  preview: {
    user: "skinz_runtime_v2",
    database: "neondb",
    host: "ep-polished-bonus-a2fswpdu-pooler.eu-central-1.aws.neon.tech",
  },
}

function getDeploymentTarget(environment) {
  if (environment.VERCEL_ENV !== undefined) {
    if (
      ["production", "preview", "development"].includes(environment.VERCEL_ENV)
    ) {
      return environment.VERCEL_ENV
    }

    throw new Error("VERCEL_ENV enthält eine nicht unterstützte Umgebung.")
  }

  return environment.NODE_ENV === "production" ? "production" : "development"
}

function isLocalDevelopment(environment) {
  return (
    environment.NODE_ENV === "development" &&
    (environment.VERCEL_ENV === undefined ||
      environment.VERCEL_ENV === "development")
  )
}

function validateRuntimeUrl(databaseUrl, deploymentTarget) {
  const expectedIdentity = EXPECTED_RUNTIME_IDENTITIES[deploymentTarget]
  const targetName =
    deploymentTarget === "preview" ? "Preview-" : "Produktions"
  let parsedUrl

  try {
    parsedUrl = new URL(databaseUrl)
    if (
      parsedUrl.protocol !== "postgres:" &&
      parsedUrl.protocol !== "postgresql:"
    ) {
      throw new Error()
    }

    const user = decodeURIComponent(parsedUrl.username)
    const database = decodeURIComponent(parsedUrl.pathname.slice(1))

    if (user !== expectedIdentity.user) {
      throw new Error("user")
    }
    if (database !== expectedIdentity.database) {
      throw new Error("database")
    }
    if (parsedUrl.hostname !== expectedIdentity.host) {
      throw new Error("host")
    }
  } catch (error) {
    const field = error instanceof Error ? error.message : ""
    const fieldName = ["user", "database", "host"].includes(field)
      ? field
      : "connection"
    throw new Error(
      `SKINZ_RUNTIME_DATABASE_URL hat nicht die erwartete ${targetName}konfiguration (${fieldName}).`
    )
  }
}

function getRuntimeDatabaseUrl(environment) {
  const runtimeUrl = environment.SKINZ_RUNTIME_DATABASE_URL?.trim()
  const legacySetting = environment.SKINZ_ALLOW_LEGACY_DATABASE
  const deploymentTarget = getDeploymentTarget(environment)
  const production = deploymentTarget === "production"

  if (legacySetting !== undefined && !["true", "false"].includes(legacySetting)) {
    throw new Error(
      "SKINZ_ALLOW_LEGACY_DATABASE muss exakt true oder false sein."
    )
  }

  if (production && legacySetting === "true") {
    throw new Error(LEGACY_DATABASE_CONFIGURATION_MESSAGE)
  }

  if (runtimeUrl) {
    if (deploymentTarget === "production" || deploymentTarget === "preview") {
      validateRuntimeUrl(runtimeUrl, deploymentTarget)
    }
    return runtimeUrl
  }

  if (production) throw new Error(RUNTIME_DATABASE_URL_MISSING_MESSAGE)

  if (legacySetting !== "true" || !isLocalDevelopment(environment)) {
    if (legacySetting === "true") {
      throw new Error(LEGACY_DATABASE_CONFIGURATION_MESSAGE)
    }
    throw new Error(RUNTIME_DATABASE_URL_MISSING_MESSAGE)
  }

  const legacyUrl = environment.DATABASE_URL?.trim()
  if (!legacyUrl) {
    throw new Error(
      "DATABASE_URL fehlt. Der lokale Legacy-Modus wurde ausdrücklich aktiviert, aber es ist keine Legacy-Verbindung konfiguriert."
    )
  }

  return legacyUrl
}

function createSqlClientSafely(databaseUrl, createSqlClient, errorMessage) {
  try {
    return createSqlClient(databaseUrl)
  } catch {
    throw new Error(errorMessage)
  }
}

export function createDatabaseClients({
  environment = process.env,
  createSqlClient = neon,
} = {}) {
  let runtimeSqlClient = null
  let migrationSqlClient = null

  return {
    getSql() {
      if (!runtimeSqlClient) {
        const databaseUrl = getRuntimeDatabaseUrl(environment)
        runtimeSqlClient = createSqlClientSafely(
          databaseUrl,
          createSqlClient,
          "Der Runtime-Datenbankclient konnte nicht initialisiert werden."
        )
      }

      return runtimeSqlClient
    },

    getMigrationSql() {
      if (!migrationSqlClient) {
        const migrationUrl = environment.DATABASE_MIGRATION_URL?.trim()
        if (!migrationUrl) {
          throw new Error(MIGRATION_DATABASE_URL_MISSING_MESSAGE)
        }
        migrationSqlClient = createSqlClientSafely(
          migrationUrl,
          createSqlClient,
          "Der Migrations-Datenbankclient konnte nicht initialisiert werden."
        )
      }

      return migrationSqlClient
    },
  }
}

const databaseClients = createDatabaseClients()

export const getSql = databaseClients.getSql
export const getMigrationSql = databaseClients.getMigrationSql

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
