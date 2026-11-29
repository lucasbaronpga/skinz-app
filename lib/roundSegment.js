/**
 * Runde auf einem Platz: ganzer Platz, Front Nine (Loch 1–9) oder Back Nine
 * (Loch 10–18). Gewählt wird beim Anlegen des Flights. Aus dem Platz wird dann
 * ein Snapshot mit nur den gespielten Löchern gebildet. Spiel-Engine, Live
 * Scoring und Archiv rechnen damit wie mit einem 9-Loch-Platz. Die echte
 * Lochnummer steht in `firstHole`, damit die Anzeige "Loch 10" zeigen kann.
 *
 * Diese Datei läuft auf dem Server und im Browser (keine Node-Importe).
 */

export const SEGMENTS = Object.freeze({ FULL: "full", FRONT: "front", BACK: "back" })

const NINE = 9
const FULL_ROUND_HOLES = 18

export class SegmentError extends Error {
  constructor(message) {
    super(message)
    this.name = "SegmentError"
  }
}

/** Englischer Golfbegriff für die Anzeige, null bei ganzer Runde. */
export function getSegmentLabel(segment) {
  if (segment === SEGMENTS.FRONT) return "Front Nine"
  if (segment === SEGMENTS.BACK) return "Back Nine"

  return null
}

/** Welche Runden auf einem Platz mit dieser Lochzahl und in diesem Spielmodus möglich sind. */
export function getAvailableSegments({ gameMode, courseHoleCount }) {
  if (gameMode === "wolffn") {
    return courseHoleCount === FULL_ROUND_HOLES ? [SEGMENTS.FULL] : []
  }

  return courseHoleCount === FULL_ROUND_HOLES
    ? [SEGMENTS.FULL, SEGMENTS.FRONT, SEGMENTS.BACK]
    : [SEGMENTS.FULL]
}

/**
 * Prüft die gewünschte Runde. Wolffn wird nur über 18 Löcher gespielt,
 * Plätze mit 9 Löchern kennen nur die ganze Runde.
 */
export function normalizeSegment({ segment, gameMode, courseHoleCount }) {
  const value = segment ?? SEGMENTS.FULL

  if (!Object.values(SEGMENTS).includes(value)) {
    throw new SegmentError("Die gewählte Runde ist ungültig.")
  }

  if (gameMode === "wolffn" && (courseHoleCount !== FULL_ROUND_HOLES || value !== SEGMENTS.FULL)) {
    throw new SegmentError("Wolffn wird über 18 Löcher gespielt.")
  }

  if (courseHoleCount !== FULL_ROUND_HOLES && value !== SEGMENTS.FULL) {
    throw new SegmentError("Dieser Platz hat nur 9 Löcher.")
  }

  return value
}

/** Rechnet den Stroke Index einer Platzhälfte auf 1 bis 9 um (Reihenfolge bleibt erhalten). */
export function rankHandicapIndexes(values) {
  const isMissing = (value) => value === null || value === undefined || value === "" || !Number.isFinite(Number(value))

  // Fehlt auch nur ein Wert, wird kein Index erfunden: Dann bleiben alle leer.
  if (!Array.isArray(values) || values.some(isMissing)) {
    return Array.isArray(values) ? values.map(() => null) : []
  }

  const numbers = values.map(Number)
  const sorted = [...numbers].sort((first, second) => first - second)

  return numbers.map((value) => sorted.indexOf(value) + 1)
}

/**
 * Baut den Snapshot der gespielten Löcher. Ohne Ausschnitt (ganzer Platz) bleiben
 * alle Werte unverändert, es kommen nur die Angaben zur Runde dazu.
 */
export function sliceCourseSnapshot(snapshot, segment) {
  const courseHoleCount = Number(snapshot.holeCount)
  const base = { ...snapshot, courseHoleCount, segment, firstHole: 1 }

  if (segment === SEGMENTS.FULL) return base

  const start = segment === SEGMENTS.BACK ? NINE : 0
  const take = (values) => (Array.isArray(values) ? values.slice(start, start + NINE) : [])
  const pars = take(snapshot.pars).map(Number)

  return {
    ...base,
    holeCount: NINE,
    firstHole: start + 1,
    par: pars.reduce((total, value) => total + value, 0),
    pars,
    handicapIndexes: rankHandicapIndexes(take(snapshot.handicapIndexes)),
    tees: (Array.isArray(snapshot.tees) ? snapshot.tees : []).map((tee) => ({
      ...tee,
      lengths: take(tee.lengths),
    })),
  }
}

/** Anzeige der Lochnummer: bei Back Nine zählt das erste gespielte Loch als Loch 10. */
export function toDisplayHole(matchHoleNumber, firstHole = 1) {
  return Number(matchHoleNumber) + (Number(firstHole) || 1) - 1
}
