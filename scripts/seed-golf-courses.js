import { randomUUID } from "node:crypto"

/**
 * Legt die Golfplätze für Skinz an (nur 18-Loch-Plätze, die 9-Loch-Runden
 * Front 9 und Back 9 leitet die App daraus ab).
 *
 *   node scripts/seed-golf-courses.js --check                      nur Daten prüfen (ohne Datenbank)
 *   node --env-file=.env.local scripts/seed-golf-courses.js        Probelauf: zeigt, was angelegt würde
 *   node --env-file=.env.local scripts/seed-golf-courses.js --execute   legt die Plätze an
 *
 * Bereits vorhandene Clubs und Plätze (gleicher Name) werden nie verändert.
 * Der A-Kurs des Golfpark Weiherhof wird aus der Datenbank gelesen und für
 * die Kurse A+B und A+C als vordere Neun verwendet.
 *
 * Quellen: Scorekarten der Clubs, recherchiert am 28.11.2026. Vor dem Spielen
 * um echtes Geld einmal mit der gedruckten Scorekarte vergleichen.
 */

const args = new Set(process.argv.slice(2))
const CHECK_ONLY = args.has("--check")
const EXECUTE = args.has("--execute")

const WEIHERHOF = { name: "Golfpark Weiherhof", location: "Wadern", state: "Saarland" }

const NINE_B = {
  par: [4, 3, 5, 3, 5, 3, 4, 5, 4],
  si18Front: [9, 11, 1, 15, 7, 17, 5, 13, 3],
  si18Back: [10, 12, 2, 16, 8, 18, 6, 14, 4],
}
const NINE_C = {
  par: [4, 4, 5, 4, 4, 3, 4, 5, 3],
  si18Back: [8, 14, 6, 18, 2, 16, 12, 4, 10],
}

/** Vollständig bekannte 18-Loch-Plätze. */
const FULL_COURSES = [
  {
    club: { name: "Erster Golfclub Westpfalz" },
    name: "18 Loch",
    expectedPar: 72,
    par: [4, 4, 3, 5, 4, 5, 4, 3, 4, 4, 3, 5, 4, 4, 3, 5, 4, 4],
    si: [11, 5, 13, 1, 15, 7, 3, 9, 17, 4, 18, 16, 2, 6, 12, 8, 10, 14],
  },
  {
    club: { name: "Golfclub Katharinenhof" },
    name: "18 Loch",
    expectedPar: 71,
    par: [4, 4, 3, 3, 4, 4, 5, 4, 4, 4, 3, 3, 4, 5, 4, 5, 4, 4],
    si: [5, 7, 11, 15, 17, 1, 13, 3, 9, 10, 12, 18, 14, 4, 8, 2, 6, 16],
  },
  {
    club: { name: "Golfclub Trier" },
    name: "18 Loch (Platz A + B)",
    expectedPar: 72,
    par: [4, 5, 4, 3, 4, 4, 4, 3, 5, 4, 3, 4, 4, 3, 5, 4, 4, 5],
    si: [1, 13, 7, 17, 5, 3, 9, 15, 11, 14, 18, 12, 16, 8, 10, 6, 4, 2],
  },
  {
    club: { name: "Golfpark Bostalsee" },
    name: "18 Loch",
    expectedPar: 71,
    par: [5, 4, 4, 4, 3, 5, 3, 4, 4, 4, 4, 3, 4, 5, 3, 4, 4, 4],
    si: [3, 15, 7, 11, 13, 1, 17, 5, 9, 8, 6, 12, 10, 2, 18, 14, 16, 4],
  },
  {
    club: WEIHERHOF,
    name: "Kurs B+C",
    expectedPar: 72,
    par: [...NINE_B.par, ...NINE_C.par],
    si: [...NINE_B.si18Front, ...NINE_C.si18Back],
  },
]

/** Kurse mit dem A-Kurs als vorderen Neun (Par und SI kommen aus der Datenbank). */
const A_COURSES = [
  { club: WEIHERHOF, name: "Kurs A+B", expectedPar: 71, backPar: NINE_B.par, backSi: NINE_B.si18Back },
  { club: WEIHERHOF, name: "Kurs A+C", expectedPar: 71, backPar: NINE_C.par, backSi: NINE_C.si18Back },
]

/** Stammdaten des A-Kurses laut Datenbank, in der Prüfung ohne Datenbank nur eine Teststruktur. */
const A_KURS_EXPECTED_PAR = 35

function isPermutation(values, size) {
  return (
    values.length === size &&
    [...values].sort((first, second) => first - second).every((value, index) => value === index + 1)
  )
}

/** Gibt eine Liste von Fehlermeldungen zurück (leer = in Ordnung). */
function validateCourse({ name, par, si, expectedPar }) {
  const errors = []

  if (par.length !== 18 || si.length !== 18) errors.push(`${name}: braucht genau 18 Löcher`)
  if (par.some((value) => !Number.isInteger(value) || value < 3 || value > 6)) errors.push(`${name}: ungültiges Par`)

  const total = par.reduce((sum, value) => sum + value, 0)

  if (total !== expectedPar) errors.push(`${name}: Par ${total} statt ${expectedPar}`)
  if (!isPermutation(si, 18)) errors.push(`${name}: Stroke Index ist keine Folge 1 bis 18`)

  return errors
}

/**
 * Bringt die Stroke Indizes des A-Kurses auf die 18er-Skala der vorderen Neun.
 * Erlaubt sind zwei Schreibweisen in der Datenbank:
 *   - 18er-Skala: genau die ungeraden Zahlen 1, 3, ..., 17 (bleiben unverändert)
 *   - 9er-Skala:  die Folge 1 bis 9 (wird zu 2n-1 umgerechnet)
 * Alles andere liefert null, dann wird A+B/A+C nicht angelegt.
 */
export function toEighteenScale(values) {
  if (isPermutation(values, 9)) return values.map((value) => 2 * value - 1)

  const odds = [1, 3, 5, 7, 9, 11, 13, 15, 17]

  if (values.length === 9 && [...values].sort((first, second) => first - second).every((value, index) => value === odds[index])) {
    return [...values]
  }

  return null
}

/** Baut die 18 Löcher eines A-Kurs-Platzes aus den 9 A-Löchern und den hinteren Neun. */
function buildFromA(aHoles, { backPar, backSi }) {
  return {
    par: [...aHoles.par, ...backPar],
    si: [...aHoles.si, ...backSi],
  }
}

function describe(course, holes) {
  const front = holes.par.slice(0, 9).reduce((sum, value) => sum + value, 0)
  const back = holes.par.slice(9).reduce((sum, value) => sum + value, 0)

  return { Club: course.club.name, Platz: course.name, Par: front + back, "Front/Back": `${front}/${back}` }
}

async function loadAKurs(sql) {
  const rows = await sql`
    SELECT h.hole_number, h.par, h.handicap_index
    FROM golf_courses AS c
    JOIN golf_clubs AS gc ON gc.id = c.golf_club_id
    JOIN golf_course_holes AS h ON h.golf_course_id = c.id
    WHERE gc.name ILIKE '%weiherhof%'
      AND c.name ILIKE 'A-Kurs'
    ORDER BY h.hole_number
  `
  const holes = { par: rows.map((row) => Number(row.par)), si: rows.map((row) => Number(row.handicap_index)) }
  const problems = []
  const si18 = rows.length === 9 ? toEighteenScale(holes.si) : null

  if (rows.length !== 9) problems.push(`A-Kurs hat ${rows.length} statt 9 Löchern in der Datenbank`)
  else {
    if (holes.par.reduce((sum, value) => sum + value, 0) !== A_KURS_EXPECTED_PAR) problems.push("A-Kurs hat nicht Par 35")
    if (!si18) problems.push("Der Stroke Index des A-Kurses ist weder die Folge 1–9 noch die ungeraden Zahlen 1–17")
    else holes.si = si18
  }

  return { holes, problems }
}

function checkOffline() {
  // Die tatsächlichen Werte des A-Kurses aus der Datenbank (Stand 29.11.2026, 18er-Skala).
  const realA = { par: [5, 3, 4, 5, 3, 4, 4, 4, 3], si: [1, 7, 3, 5, 17, 15, 9, 13, 11] }
  const ninePointA = { par: realA.par, si: [1, 4, 2, 3, 9, 8, 5, 7, 6] }
  const problems = []

  FULL_COURSES.forEach((course) => problems.push(...validateCourse(course)))

  for (const [label, aKurs] of [["18er-Skala", realA], ["9er-Skala", ninePointA]]) {
    const si18 = toEighteenScale(aKurs.si)

    if (!si18) {
      problems.push(`A-Kurs (${label}) wird nicht erkannt`)
      continue
    }

    A_COURSES.forEach((course) => {
      problems.push(...validateCourse({ ...course, ...buildFromA({ par: aKurs.par, si: si18 }, course) }))
    })
  }

  // Ungültige Werte dürfen nicht durchgehen.
  const mustFail = [[1, 7, 3, 5, 17, 15, 9, 13, 12], [1, 2, 3, 4, 5, 6, 7, 8, 8], [2, 4, 6, 8, 10, 12, 14, 16, 18], [1, 7, 3]]

  mustFail.forEach((values) => {
    if (toEighteenScale(values)) problems.push(`Ungültiger A-Kurs-Index wurde akzeptiert: ${values.join(",")}`)
  })

  return problems
}

async function main() {
  const offlineProblems = checkOffline()

  if (offlineProblems.length > 0) {
    console.error("Fehler in den Platzdaten:\n- " + offlineProblems.join("\n- "))
    process.exit(1)
  }

  console.log(`Platzdaten geprüft: ${FULL_COURSES.length + A_COURSES.length} Plätze, Par-Summen und Stroke Indizes stimmen.`)
  console.log("A+B und A+C sind mit den echten A-Kurs-Werten (18er-Skala) und der 9er-Skala geprüft.")

  if (CHECK_ONLY) return

  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL ist nicht gesetzt. Bitte mit --env-file=.env.local starten.")
    process.exit(1)
  }

  const { neon } = await import("@neondatabase/serverless")
  const sql = neon(process.env.DATABASE_URL)

  // Pflichtspalten ohne Standardwert, die dieses Skript nicht füllt, würden das Anlegen sonst mitten drin abbrechen.
  const provided = {
    golf_clubs: new Set(["id", "name", "location", "state", "country", "is_active"]),
    golf_courses: new Set(["id", "golf_club_id", "name", "hole_count", "is_active"]),
    golf_course_holes: new Set(["golf_course_id", "hole_number", "par", "handicap_index"]),
  }
  const requiredColumns = await sql`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('golf_clubs', 'golf_courses', 'golf_course_holes')
      AND is_nullable = 'NO'
      AND column_default IS NULL
      AND is_identity = 'NO'
  `
  const missing = requiredColumns.filter((row) => !provided[row.table_name].has(row.column_name))

  if (missing.length > 0) {
    console.error("Die Tabellen verlangen Spalten, die dieses Skript nicht kennt:")
    console.table(missing)
    console.error("Abbruch, es wurde nichts verändert. Bitte diese Ausgabe an Copilot schicken.")
    process.exit(1)
  }

  const { holes: aHoles, problems: aProblems } = await loadAKurs(sql)
  const courses = [...FULL_COURSES]

  if (aProblems.length > 0) {
    console.warn("A-Kurs nicht verwendbar, A+B und A+C werden übersprungen:\n- " + aProblems.join("\n- "))
  } else {
    A_COURSES.forEach((course) => courses.push({ ...course, ...buildFromA(aHoles, course) }))
  }

  const dbProblems = courses.flatMap((course) => validateCourse(course))

  if (dbProblems.length > 0) {
    console.error("Fehler in den Platzdaten:\n- " + dbProblems.join("\n- "))
    process.exit(1)
  }

  const existingClubs = await sql`SELECT id, name FROM golf_clubs`
  const existingCourses = await sql`SELECT golf_club_id, name FROM golf_courses`
  const clubIds = new Map(existingClubs.map((club) => [club.name.toLowerCase(), String(club.id)]))
  const courseKeys = new Set(existingCourses.map((course) => `${course.golf_club_id}|${course.name.toLowerCase()}`))
  const statements = []
  const plan = []

  for (const course of courses) {
    const clubKey = course.club.name.toLowerCase()
    const weiherhofId = clubKey.includes("weiherhof")
      ? existingClubs.find((club) => club.name.toLowerCase().includes("weiherhof"))?.id
      : undefined
    let clubId = weiherhofId ? String(weiherhofId) : clubIds.get(clubKey)
    let clubIsNew = false

    if (!clubId) {
      clubId = randomUUID()
      clubIds.set(clubKey, clubId)
      clubIsNew = true
      statements.push(sql`
        INSERT INTO golf_clubs (id, name, location, state, country, is_active)
        VALUES (${clubId}, ${course.club.name}, ${course.club.location ?? null}, ${course.club.state ?? null}, 'Deutschland', TRUE)
      `)
    }

    const alreadyThere = courseKeys.has(`${clubId}|${course.name.toLowerCase()}`)

    plan.push({ ...describe(course, course), Club_neu: clubIsNew ? "ja" : "nein", Platz_Status: alreadyThere ? "vorhanden, übersprungen" : "neu" })

    if (alreadyThere) continue

    const courseId = randomUUID()

    courseKeys.add(`${clubId}|${course.name.toLowerCase()}`)
    statements.push(sql`
      INSERT INTO golf_courses (id, golf_club_id, name, hole_count, is_active)
      VALUES (${courseId}, ${clubId}, ${course.name}, 18, TRUE)
    `)
    statements.push(sql`
      INSERT INTO golf_course_holes (golf_course_id, hole_number, par, handicap_index)
      SELECT ${courseId}::uuid, hole_number, par, handicap_index
      FROM unnest(${Array.from({ length: 18 }, (_, index) => index + 1)}::int[], ${course.par}::int[], ${course.si}::int[])
        AS t(hole_number, par, handicap_index)
    `)
  }

  console.log("\nGeplant:")
  console.table(plan)

  if (statements.length === 0) {
    console.log("Nichts zu tun, alle Plätze sind schon vorhanden.")
    return
  }

  if (!EXECUTE) {
    console.log("Das war nur ein Probelauf. Zum Anlegen --execute anhängen.")
    return
  }

  await sql.transaction(statements)
  console.log(`Erledigt: ${statements.length} Anweisungen in einer Transaktion ausgeführt.`)
}

await main()
