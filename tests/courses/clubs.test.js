import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { describeClub, flattenGolfClubs, getCourseOptionLabel, groupCoursesByClub } from "../../src/utils/courses.js"

const PAYLOAD = {
  golfClubs: [
    {
      id: "club-weiherhof",
      name: "Golfpark Weiherhof",
      location: "Wadern",
      golfCourses: [
        { id: "c1", name: "A-Kurs", holeCount: 9, par: 35 },
        { id: "c2", name: "Kurs B+C", holeCount: 18, par: 72 },
        { id: "c3", name: "Kurs A+B", holeCount: 18, par: 71 },
        { id: "c4", name: "Kurs A+C", holeCount: 18, par: 71 },
      ],
    },
    {
      id: "club-westpfalz",
      name: "Erster Golfclub Westpfalz",
      golfCourses: [{ id: "c5", name: "18 Loch", holeCount: 18, par: 72 }],
    },
    { id: "club-trier", name: "Golfclub Trier", golfCourses: [{ id: "c6", name: "18 Loch (Platz A + B)", holeCount: 18, par: 72 }] },
  ],
}

describe("Clubs gruppieren", () => {
  const courses = flattenGolfClubs(PAYLOAD)
  const clubs = groupCoursesByClub(courses)

  it("ergänzt die Club-ID an jedem Platz", () => {
    assert.deepEqual(courses.map((course) => course.clubId), [
      "club-weiherhof", "club-weiherhof", "club-weiherhof", "club-weiherhof", "club-westpfalz", "club-trier",
    ])
  })

  it("zeigt pro Club genau einen Eintrag, alphabetisch sortiert", () => {
    assert.deepEqual(clubs.map((club) => club.name), ["Erster Golfclub Westpfalz", "Golfclub Trier", "Golfpark Weiherhof"])
  })

  it("sortiert die Plätze eines Clubs: 18 Loch zuerst, dann nach Name", () => {
    const weiherhof = clubs.find((club) => club.key === "club-weiherhof")

    assert.deepEqual(weiherhof.courses.map((course) => course.name), ["Kurs A+B", "Kurs A+C", "Kurs B+C", "A-Kurs"])
  })

  it("übernimmt den Ort des Clubs", () => {
    assert.equal(clubs.find((club) => club.key === "club-weiherhof").location, "Wadern")
    assert.equal(clubs.find((club) => club.key === "club-trier").location, null)
  })

  it("gruppiert nach Name, wenn keine Club-ID vorliegt", () => {
    const grouped = groupCoursesByClub([
      { id: "a", name: "18 Loch", clubName: "Club X", holeCount: 18 },
      { id: "b", name: "9 Loch", clubName: "Club X", holeCount: 9 },
      { id: "c", name: "18 Loch", clubName: "Club Y", holeCount: 18 },
    ])

    assert.deepEqual(grouped.map((club) => [club.name, club.courses.length]), [["Club X", 2], ["Club Y", 1]])
  })

  it("liefert bei fehlenden Daten eine leere Liste", () => {
    assert.deepEqual(groupCoursesByClub(undefined), [])
    assert.deepEqual(groupCoursesByClub([]), [])
  })
})

describe("Beschriftungen", () => {
  const clubs = groupCoursesByClub(flattenGolfClubs(PAYLOAD))

  it("beschreibt einen Club mit mehreren Kursen und einen mit einem Platz", () => {
    assert.equal(describeClub(clubs.find((club) => club.key === "club-weiherhof")), "Wadern · 4 Kurse")
    assert.equal(describeClub(clubs.find((club) => club.key === "club-westpfalz")), "18 Löcher")
  })

  it("nennt die Lochzahl im Dropdown nur einmal", () => {
    assert.equal(getCourseOptionLabel({ name: "18 Loch", holeCount: 18, par: 72 }), "18 Loch · Par 72")
    assert.equal(getCourseOptionLabel({ name: "18 Loch (Platz A + B)", holeCount: 18, par: 72 }), "18 Loch (Platz A + B) · Par 72")
    assert.equal(getCourseOptionLabel({ name: "A-Kurs", holeCount: 9, par: 35 }), "A-Kurs · 9 Löcher · Par 35")
    assert.equal(getCourseOptionLabel({ name: "Kurs A+B", holeCount: 18, par: 71 }), "Kurs A+B · 18 Löcher · Par 71")
  })

  it("lässt das Par weg, wenn es fehlt", () => {
    assert.equal(getCourseOptionLabel({ name: "Kurs A+B", holeCount: 18 }), "Kurs A+B · 18 Löcher")
  })
})
