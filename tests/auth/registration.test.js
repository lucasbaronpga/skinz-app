import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { getMissingRequirements, getRegistrationRequirements } from "../../src/utils/registration.js"

const VALID = {
  displayName: "Freund Eins",
  shortName: "FE",
  email: "freund@example.com",
  password: "ein-sicheres-passwort",
  passwordConfirmation: "ein-sicheres-passwort",
}

describe("Registrierung: Bedingungen", () => {
  it("meldet nichts Fehlendes bei gültigen Angaben", () => {
    assert.deepEqual(getMissingRequirements(VALID), [])
  })

  it("nennt jede fehlende Angabe einzeln", () => {
    const missing = getMissingRequirements({
      displayName: "F",
      shortName: "",
      email: "kaputt",
      password: "kurz",
      passwordConfirmation: "",
    }).map((entry) => entry.key)

    assert.deepEqual(missing, ["name", "shortName", "email", "password", "passwordConfirmation"])
  })

  it("verlangt mindestens 12 Zeichen und zählt mit", () => {
    const eleven = getRegistrationRequirements({ ...VALID, password: "a".repeat(11), passwordConfirmation: "a".repeat(11) })
    const twelve = getRegistrationRequirements({ ...VALID, password: "a".repeat(12), passwordConfirmation: "a".repeat(12) })
    const find = (list) => list.find((entry) => entry.key === "password")

    assert.equal(find(eleven).met, false)
    assert.match(find(eleven).label, /11\/12/)
    assert.equal(find(twelve).met, true)
  })

  it("erkennt abweichende Wiederholung und leere Passwörter", () => {
    assert.deepEqual(
      getMissingRequirements({ ...VALID, passwordConfirmation: "etwas-anderes-123" }).map((entry) => entry.key),
      ["passwordConfirmation"]
    )
    assert.ok(getMissingRequirements({ ...VALID, password: "", passwordConfirmation: "" }).length >= 2)
  })

  it("prüft das Kürzel wie der Server (2–4, nur A–Z und 0–9)", () => {
    ;["LB", "L1", "ABCD"].forEach((value) =>
      assert.deepEqual(getMissingRequirements({ ...VALID, shortName: value }), [], value)
    )
    ;["L", "ABCDE", "lb", "Ä1"].forEach((value) =>
      assert.deepEqual(getMissingRequirements({ ...VALID, shortName: value }).map((entry) => entry.key), ["shortName"], value)
    )
  })

  it("warnt bei Passwörtern über 72 Bytes", () => {
    const long = "ä".repeat(40)
    const keys = getMissingRequirements({ ...VALID, password: long, passwordConfirmation: long }).map((entry) => entry.key)

    assert.deepEqual(keys, ["passwordLength"])
  })

  it("ignoriert Leerzeichen um Name und E-Mail", () => {
    assert.deepEqual(getMissingRequirements({ ...VALID, displayName: "  Fr  ", email: " freund@example.com " }), [])
  })
})
