import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { describeHoleOutcome } from "../../src/utils/matchHistory.js"

function hole(holeNumber, extra = {}) {
  return { holeNumber, hasTie: false, winnerLabel: null, skinzAwarded: 0, carryoverAfter: 0, ...extra }
}

const HOLES = [
  hole(1, { winnerLabel: "Lucas", skinzAwarded: 1 }),
  hole(2, { hasTie: true, carryoverAfter: 1 }),
  hole(3, { hasTie: true, carryoverAfter: 2 }),
  hole(4, { winnerLabel: "Max", skinzAwarded: 3 }),
]

describe("Lochnummern im Archiv", () => {
  it("zeigt wie bisher Löcher 2–4, wenn die Runde bei Loch 1 beginnt", () => {
    assert.deepEqual(describeHoleOutcome(HOLES, 3, 9), { title: "Max", detail: "3 Skinz · Löcher 2–4" })
    assert.deepEqual(describeHoleOutcome(HOLES, 3, 9, 1), { title: "Max", detail: "3 Skinz · Löcher 2–4" })
  })

  it("zählt bei der Back Nine ab Loch 10", () => {
    assert.deepEqual(describeHoleOutcome(HOLES, 3, 9, 10), { title: "Max", detail: "3 Skinz · Löcher 11–13" })
    assert.deepEqual(describeHoleOutcome(HOLES, 0, 9, 10), { title: "Lucas", detail: "1 Skin" })
  })

  it("erkennt das letzte Loch unabhängig von der Anzeige", () => {
    const last = [hole(9, { hasTie: true })]

    assert.equal(describeHoleOutcome(last, 0, 9, 10).detail, "Offene Skinz an die Besten verteilt")
  })
})
