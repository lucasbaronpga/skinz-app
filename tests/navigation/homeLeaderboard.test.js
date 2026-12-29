import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { getHomeLeaderboardState } from "../../src/utils/homeLeaderboard.js"

const homeScreen = readFileSync(
  new URL("../../src/pages/HomeScreen.jsx", import.meta.url),
  "utf8"
)

describe("Home-Leaderboard", () => {
  it("zeigt beim Laden keinen leeren Datenzustand", () => {
    assert.equal(
      getHomeLeaderboardState({ loading: true, error: "", rows: [] }),
      "loading"
    )
  })

  it("behandelt Fehler getrennt von einer leeren Rangliste", () => {
    assert.equal(
      getHomeLeaderboardState({
        loading: false,
        error: "request failed",
        rows: [],
      }),
      "error"
    )
    assert.equal(
      getHomeLeaderboardState({ loading: false, error: "", rows: [] }),
      "empty"
    )
  })

  it("zeigt Datenzustand, sobald mindestens eine Zeile vorhanden ist", () => {
    assert.equal(
      getHomeLeaderboardState({
        loading: false,
        error: "",
        rows: [{ position: 1 }],
      }),
      "data"
    )
  })

  it("bietet beim Ladefehler eine Wiederholen-Aktion und behält nur eine Startaktion", () => {
    assert.match(homeScreen, /Leaderboard konnte nicht geladen werden/)
    assert.match(homeScreen, /onClick=\{reloadBoard\}/)
    assert.match(homeScreen, /Runde starten/)
    assert.doesNotMatch(homeScreen, /Erste Runde starten/)
  })
})
