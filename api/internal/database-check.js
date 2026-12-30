import { requireAdmin } from "../../lib/auth.js"
import { getSql } from "../../lib/database.js"

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store")

  // Ausschliesslich Preview
  if (process.env.VERCEL_ENV !== "preview") {
    return response.status(404).json({ error: "Not found" })
  }

  // Nur GET
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET")
    return response.status(405).json({ error: "Method not allowed" })
  }

  try {
    // Administratorberechtigung explizit pruefen
    const session = await requireAdmin(request)

    if (!session) {
      return response.status(403).json({
        error: "Access denied"
      })
    }

    const sql = getSql()

    const rows = await sql`
      SELECT
        current_database() AS database_name,
        current_user AS database_user
    `

    const row = rows[0]

    const valid =
      row?.database_name === "neondb" &&
      row?.database_user === "skinz_runtime_v2"

    return response.status(valid ? 200 : 503).json({
      environment: "preview",
      databaseIdentityValid: valid
    })
  } catch {
    return response.status(503).json({
      error: "Diagnostic unavailable"
    })
  }
}
