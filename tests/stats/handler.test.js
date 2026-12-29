import assert from "node:assert/strict"
import { describe, it } from "node:test"
import handler from "../../api/stats/[action].js"
import { statsActions } from "../../lib/statsActions.js"

const PRIVATE_USER_ID = "00000000-0000-4000-8000-000000000001"
const VIEWER_ID = "00000000-0000-4000-8000-000000000002"
const MATCH_ROWS = [
  {
    id: "00000000-0000-4000-8000-000000000003",
    match_code: "SKZ-0001",
    completed_at: "2026-06-01T10:00:00.000Z",
    hole_count: 9,
    stake_amount: 2,
    season: 2026,
    user_id: PRIVATE_USER_ID,
    total_strokes: 40,
    total_to_par: 4,
    skinz_won: 3,
    total_winnings: 6,
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    match_code: "SKZ-0001",
    completed_at: "2026-06-01T10:00:00.000Z",
    hole_count: 9,
    stake_amount: 2,
    season: 2026,
    user_id: VIEWER_ID,
    total_strokes: 36,
    total_to_par: 0,
    skinz_won: 5,
    total_winnings: -6,
  },
]
const USER_ROWS = [
  {
    id: PRIVATE_USER_ID,
    display_name: "Private Player",
    short_name: "PP",
    status: "active",
    handicap_index: 12,
    home_club_id: null,
    home_club_name: null,
    profile_visibility: { showStats: false, showHandicap: true },
    avatar_color: "#006847",
  },
  {
    id: VIEWER_ID,
    display_name: "Viewer",
    short_name: "VW",
    status: "active",
    handicap_index: null,
    home_club_id: null,
    home_club_name: null,
    profile_visibility: { showStats: true },
    avatar_color: "#006847",
  },
]

async function statsSql(strings) {
  const query = strings.join(" ")

  if (query.includes("FROM matches AS m")) return MATCH_ROWS
  if (query.includes("FROM users AS u")) return USER_ROWS

  throw new Error(`Unexpected stats query: ${query}`)
}

function createResponse() {
  return {
    statusCode: null,
    headers: {},
    headersSent: false,
    setHeader(name, value) {
      this.headers[name] = value
    },
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      this.headersSent = true
      return this
    },
  }
}

async function call(action, method) {
  const response = createResponse()

  await handler({ method, query: { action }, headers: {}, body: {} }, response)

  return response
}

describe("Stats-Endpunkt (ohne Datenbank)", () => {
  it("antwortet bei unbekannten Aktionen mit 404 und setzt No-Store", async () => {
    const response = await call("valueOf", "GET")

    assert.equal(response.statusCode, 404)
    assert.match(response.headers["Cache-Control"], /no-store/)
  })

  it("antwortet bei falscher Methode mit 405", async () => {
    assert.equal((await call("profile", "GET")).statusCode, 405)
    assert.equal((await call("leaderboard", "POST")).statusCode, 405)
  })

  it("verlangt eine Anmeldung", async () => {
    for (const [action, method] of [["leaderboard", "GET"], ["me", "GET"], ["player", "GET"], ["clubs", "GET"], ["profile", "POST"]]) {
      assert.equal((await call(action, method)).statusCode, 401, action)
    }
  })
})

describe("Statistik-Sichtbarkeit", () => {
  it("lässt private Statistiken aus dem öffentlichen Leaderboard aus", async () => {
    const response = createResponse()

    await statsActions.leaderboard.handle(
      { query: { season: "2026" } },
      response,
      { sql: statsSql, userId: VIEWER_ID }
    )

    assert.equal(response.body.rows.some((row) => row.userId === PRIVATE_USER_ID), false)
    assert.equal(response.body.rows.some((row) => row.userId === VIEWER_ID), true)
  })

  it("verbirgt private Saison-, HCP- und Head-to-Head-Daten auf Spielerprofilen", async () => {
    const response = createResponse()

    await statsActions.player.handle(
      { query: { id: PRIVATE_USER_ID, season: "2026" } },
      response,
      { sql: statsSql, userId: VIEWER_ID }
    )

    assert.equal(response.body.profile.statsHidden, true)
    assert.equal(response.body.profile.skinzHandicap, null)
    assert.equal(response.body.stats, null)
    assert.equal(response.body.versusMe, null)
  })
})
