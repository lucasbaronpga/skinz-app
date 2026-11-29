import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { buildFlightConfig, toPublicFlight } from "../../lib/flights.js"
import { toLiveState } from "../../lib/liveMatch.js"
import {
  SEGMENTS,
  SegmentError,
  getAvailableSegments,
  getSegmentLabel,
  normalizeSegment,
  rankHandicapIndexes,
  sliceCourseSnapshot,
  toDisplayHole,
} from "../../lib/roundSegment.js"

// Echte Daten aus der Recherche (Par und Stroke Index auf der 18-Loch-Karte).
const WESTPFALZ = {
  pars: [4, 4, 3, 5, 4, 5, 4, 3, 4, 4, 3, 5, 4, 4, 3, 5, 4, 4],
  si: [11, 5, 13, 1, 15, 7, 3, 9, 17, 4, 18, 16, 2, 6, 12, 8, 10, 14],
}
const KATHARINENHOF = {
  pars: [4, 4, 3, 3, 4, 4, 5, 4, 4, 4, 3, 3, 4, 5, 4, 5, 4, 4],
  si: [5, 7, 11, 15, 17, 1, 13, 3, 9, 10, 12, 18, 14, 4, 8, 2, 6, 16],
}

function snapshot(course = WESTPFALZ, extra = {}) {
  return {
    id: "course-1",
    clubName: "Erster Golfclub Westpfalz",
    name: "18 Loch",
    holeCount: 18,
    par: course.pars.reduce((total, par) => total + par, 0),
    pars: [...course.pars],
    handicapIndexes: [...course.si],
    tees: [{ id: "gelb", name: "Gelb", lengths: Array.from({ length: 18 }, (_, index) => 100 + index) }],
    ...extra,
  }
}

function isPermutation(values, size) {
  return [...values].sort((first, second) => first - second).every((value, index) => value === index + 1) && values.length === size
}

describe("Runde wählen", () => {
  it("lässt auf 18-Loch-Plätzen ganze Runde, Front und Back Nine zu", () => {
    assert.deepEqual(getAvailableSegments({ gameMode: "classic", courseHoleCount: 18 }), ["full", "front", "back"])
    assert.deepEqual(getAvailableSegments({ gameMode: "professional", courseHoleCount: 18 }), ["full", "front", "back"])
  })

  it("kennt auf 9-Loch-Plätzen nur die ganze Runde", () => {
    assert.deepEqual(getAvailableSegments({ gameMode: "classic", courseHoleCount: 9 }), ["full"])
  })

  it("spielt Wolffn nur über 18 Löcher", () => {
    assert.deepEqual(getAvailableSegments({ gameMode: "wolffn", courseHoleCount: 18 }), ["full"])
    assert.deepEqual(getAvailableSegments({ gameMode: "wolffn", courseHoleCount: 9 }), [])
  })

  it("nimmt ohne Angabe die ganze Runde", () => {
    assert.equal(normalizeSegment({ gameMode: "classic", courseHoleCount: 18 }), "full")
    assert.equal(normalizeSegment({ segment: null, gameMode: "classic", courseHoleCount: 9 }), "full")
  })

  it("übernimmt Front und Back bei Classic und Professional", () => {
    assert.equal(normalizeSegment({ segment: "front", gameMode: "classic", courseHoleCount: 18 }), "front")
    assert.equal(normalizeSegment({ segment: "back", gameMode: "professional", courseHoleCount: 18 }), "back")
  })

  it("lehnt Wolffn mit Front oder Back und auf 9-Loch-Plätzen ab", () => {
    assert.throws(() => normalizeSegment({ segment: "front", gameMode: "wolffn", courseHoleCount: 18 }), SegmentError)
    assert.throws(() => normalizeSegment({ segment: "back", gameMode: "wolffn", courseHoleCount: 18 }), /18 Löcher/)
    assert.throws(() => normalizeSegment({ segment: "full", gameMode: "wolffn", courseHoleCount: 9 }), SegmentError)
  })

  it("lehnt Front oder Back auf 9-Loch-Plätzen und unbekannte Werte ab", () => {
    assert.throws(() => normalizeSegment({ segment: "front", gameMode: "classic", courseHoleCount: 9 }), /nur 9 Löcher/)
    assert.throws(() => normalizeSegment({ segment: "mitte", gameMode: "classic", courseHoleCount: 18 }), SegmentError)
    assert.throws(() => normalizeSegment({ segment: "constructor", gameMode: "classic", courseHoleCount: 18 }), SegmentError)
  })

  it("beschriftet die Runden mit englischen Golfbegriffen", () => {
    assert.equal(getSegmentLabel("front"), "Front Nine")
    assert.equal(getSegmentLabel("back"), "Back Nine")
    assert.equal(getSegmentLabel("full"), null)
    assert.equal(getSegmentLabel(undefined), null)
  })
})

describe("Platz zuschneiden", () => {
  it("lässt die ganze Runde unverändert und ergänzt nur die Angaben zur Runde", () => {
    const original = snapshot()
    const full = sliceCourseSnapshot(original, SEGMENTS.FULL)

    assert.deepEqual(full.pars, WESTPFALZ.pars)
    assert.deepEqual(full.handicapIndexes, WESTPFALZ.si)
    assert.equal(full.holeCount, 18)
    assert.equal(full.par, 72)
    assert.deepEqual([full.segment, full.firstHole, full.courseHoleCount], ["full", 1, 18])
  })

  it("schneidet die Front Nine aus (Loch 1–9, Par 36)", () => {
    const front = sliceCourseSnapshot(snapshot(), SEGMENTS.FRONT)

    assert.deepEqual(front.pars, [4, 4, 3, 5, 4, 5, 4, 3, 4])
    assert.equal(front.par, 36)
    assert.equal(front.holeCount, 9)
    assert.deepEqual([front.segment, front.firstHole, front.courseHoleCount], ["front", 1, 18])
  })

  it("schneidet die Back Nine aus (Loch 10–18, Par 36)", () => {
    const back = sliceCourseSnapshot(snapshot(), SEGMENTS.BACK)

    assert.deepEqual(back.pars, [4, 3, 5, 4, 4, 3, 5, 4, 4])
    assert.equal(back.par, 36)
    assert.equal(back.holeCount, 9)
    assert.deepEqual([back.segment, back.firstHole, back.courseHoleCount], ["back", 10, 18])
  })

  it("rechnet den Stroke Index auf 1–9 um und trifft die Werte der Recherche", () => {
    const westFront = sliceCourseSnapshot(snapshot(WESTPFALZ), "front").handicapIndexes
    const westBack = sliceCourseSnapshot(snapshot(WESTPFALZ), "back").handicapIndexes
    const katBack = sliceCourseSnapshot(snapshot(KATHARINENHOF), "back").handicapIndexes

    assert.deepEqual(westFront, [6, 3, 7, 1, 8, 4, 2, 5, 9])
    assert.deepEqual(westBack, [2, 9, 8, 1, 3, 6, 4, 5, 7])
    assert.deepEqual(katBack, [5, 6, 9, 7, 2, 4, 1, 3, 8])
    ;[westFront, westBack, katBack].forEach((values) => assert.ok(isPermutation(values, 9)))
  })

  it("schneidet auch die Abschlagslängen zu", () => {
    const back = sliceCourseSnapshot(snapshot(), "back")

    assert.deepEqual(back.tees[0].lengths, [109, 110, 111, 112, 113, 114, 115, 116, 117])
    assert.equal(back.tees[0].name, "Gelb")
  })

  it("lässt den ursprünglichen Platz unverändert", () => {
    const original = snapshot()
    const copy = JSON.parse(JSON.stringify(original))

    sliceCourseSnapshot(original, "back")
    sliceCourseSnapshot(original, "front")

    assert.deepEqual(original, copy)
  })

  it("zeigt bei fehlendem Stroke Index keinen erfundenen an", () => {
    const withGaps = snapshot(WESTPFALZ, { handicapIndexes: WESTPFALZ.si.map((value, index) => (index === 3 ? null : value)) })

    assert.deepEqual(sliceCourseSnapshot(withGaps, "front").handicapIndexes, new Array(9).fill(null))
    assert.deepEqual(rankHandicapIndexes([3, null, 1]), [null, null, null])
  })

  it("kommt ohne Abschläge aus", () => {
    const noTees = snapshot(WESTPFALZ, { tees: undefined })

    assert.deepEqual(sliceCourseSnapshot(noTees, "back").tees, [])
  })

  it("zählt die Lochnummern der Back Nine ab 10", () => {
    assert.equal(toDisplayHole(1, 10), 10)
    assert.equal(toDisplayHole(9, 10), 18)
    assert.equal(toDisplayHole(4, 1), 4)
    assert.equal(toDisplayHole(4), 4)
    assert.equal(toDisplayHole(3, undefined), 3)
  })
})

describe("Zugeschnittene Runde im Match", () => {
  const back = sliceCourseSnapshot(snapshot(), "back")

  it("liefert der Engine-Prüfung 9 Löcher mit den Pars der Back Nine", () => {
    const { config, database } = buildFlightConfig({ gameMode: "classic", stakeCents: 100 }, back.pars)

    assert.equal(config.holeCount, 9)
    assert.deepEqual(config.pars, [4, 3, 5, 4, 4, 3, 5, 4, 4])
    assert.equal(database.holeCount, 9)
  })

  it("zeigt Runde und erste Lochnummer im Flight", () => {
    const flight = toPublicFlight({
      match: {
        id: "f1", status: "open", match_code: "OPEN-f1", created_by_user_id: "a", golf_course_id: "c",
        game_mode: "classic", stake_amount: "1.00", hole_count: 9, oozle_enabled: false, oozle_value: null,
        course_snapshot: back, invite_token: "x".repeat(32), created_at: new Date(),
      },
      players: [{ user_id: "a", display_order: 1, display_name_snapshot: "A", invitation_status: "accepted" }],
      currentUserId: "a",
    })

    assert.deepEqual(
      [flight.course.segment, flight.course.firstHole, flight.course.courseHoleCount, flight.course.holeCount, flight.course.par],
      ["back", 10, 18, 9, 36]
    )
  })

  it("zeigt Runde und erste Lochnummer im Live-Zustand", () => {
    const state = toLiveState({
      match: {
        id: "m1", match_code: "SKZ-0001", status: "active", created_by_user_id: "a", game_mode: "classic",
        stake_amount: "1.00", hole_count: 9, oozle_enabled: false, course_snapshot: back, state_version: 1,
      },
      players: [{ user_id: "a", display_order: 1, display_name_snapshot: "A" }],
      inputs: [], legacy: false, result: null, currentUserId: "a",
    })

    assert.deepEqual([state.course.segment, state.course.firstHole, state.course.courseHoleCount], ["back", 10, 18])
    assert.deepEqual(state.course.pars, [4, 3, 5, 4, 4, 3, 5, 4, 4])
    assert.deepEqual(state.course.handicapIndexes, [2, 9, 8, 1, 3, 6, 4, 5, 7])
    assert.equal(state.course.lengths[0], 109)
  })

  it("behandelt alte Matches ohne Rundenangabe als ganze Runde", () => {
    const oldSnapshot = { name: "A-Kurs", pars: [4, 4, 3, 5, 4, 3, 4, 4, 4], handicapIndexes: [1, 2, 3, 4, 5, 6, 7, 8, 9], tees: [] }
    const state = toLiveState({
      match: {
        id: "m1", match_code: "SKZ-0002", status: "active", created_by_user_id: "a", game_mode: "classic",
        stake_amount: "1.00", hole_count: 9, oozle_enabled: false, course_snapshot: oldSnapshot, state_version: 1,
      },
      players: [{ user_id: "a", display_order: 1, display_name_snapshot: "A" }],
      inputs: [], legacy: false, result: null, currentUserId: "a",
    })

    assert.deepEqual([state.course.segment, state.course.firstHole, state.course.courseHoleCount], ["full", 1, 9])
  })
})
