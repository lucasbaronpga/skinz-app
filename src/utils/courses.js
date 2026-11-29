/**
 * Macht aus der Antwort von /api/golf-courses ({ golfClubs: [{ golfCourses }] })
 * eine flache Liste spielbarer Plätze. Fehlende Club-Angaben werden aus dem
 * Club übernommen.
 */
export function flattenGolfClubs(payload) {
  const clubs = Array.isArray(payload?.golfClubs) ? payload.golfClubs : []

  return clubs.flatMap((club) =>
    (Array.isArray(club?.golfCourses) ? club.golfCourses : []).map((course) => ({
      ...course,
      clubId: course?.clubId ?? course?.golfClubId ?? club?.id ?? null,
      clubName: course?.clubName || club?.name || course?.name || "",
      location: course?.location || club?.location || null,
      state: course?.state || club?.state || null,
      country: course?.country || club?.country || null,
    }))
  )
}

/**
 * Gruppiert die Plätze nach Golfclub, damit die Auswahl pro Club nur eine
 * Zeile zeigt. Clubs sind alphabetisch sortiert, die Plätze eines Clubs nach
 * Lochzahl (18 vor 9) und Name.
 */
export function groupCoursesByClub(courses) {
  const clubs = new Map()

  ;(Array.isArray(courses) ? courses : []).forEach((course) => {
    const name = String(course?.clubName || course?.name || "").trim()
    const key = String(course?.clubId || name)
    const club = clubs.get(key) ?? { key, name, location: null, courses: [] }

    if (!club.location && course?.location) club.location = course.location

    club.courses.push(course)
    clubs.set(key, club)
  })

  return [...clubs.values()]
    .map((club) => ({
      ...club,
      courses: [...club.courses].sort(
        (first, second) =>
          Number(second.holeCount) - Number(first.holeCount) ||
          String(first.name).localeCompare(String(second.name), "de", { numeric: true })
      ),
    }))
    .sort((first, second) => first.name.localeCompare(second.name, "de"))
}

/** Zweite Zeile einer Club-Auswahl: Ort und Anzahl der Kurse bzw. Löcher. */
export function describeClub(club) {
  const parts = []

  if (club.location) parts.push(club.location)

  if (club.courses.length === 1) parts.push(`${club.courses[0].holeCount} Löcher`)
  else parts.push(`${club.courses.length} Kurse`)

  return parts.join(" · ")
}

/** Beschriftung eines Platzes im Dropdown, z. B. "Kurs A+B · 18 Löcher · Par 71". */
export function getCourseOptionLabel(course) {
  const name = String(course?.name ?? "").trim()
  // "18 Loch" nennt die Lochzahl schon, dann kein zweites Mal "18 Löcher".
  const base = /\d+\s*Loch/i.test(name) ? name : `${name} · ${course?.holeCount} Löcher`

  return course?.par ? `${base} · Par ${course.par}` : base
}
