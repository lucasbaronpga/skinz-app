/**
 * Kleiner Zwischenspeicher für GET-Antworten ("stale-while-revalidate"):
 * Beim erneuten Öffnen einer Seite erscheinen sofort die zuletzt geladenen
 * Daten, im Hintergrund wird aktualisiert. Der Speicher lebt nur im
 * Arbeitsspeicher (weg beim Neuladen) und ist pro Benutzer getrennt.
 */

export const MAX_AGE_MS = 10 * 60 * 1000
export const MAX_ENTRIES = 60

const store = new Map()

/** Schlüssel je Benutzer, damit nach einem Kontowechsel nie fremde Daten erscheinen. */
export function makeCacheKey(userId, name) {
  return `${userId ?? "anonymous"}|${name}`
}

/** Liefert den gespeicherten Wert oder undefined, wenn nichts (Gültiges) vorliegt. */
export function readCache(key, now = Date.now()) {
  if (!key) return undefined

  const entry = store.get(key)

  if (!entry) return undefined

  if (now - entry.savedAt > MAX_AGE_MS) {
    store.delete(key)

    return undefined
  }

  return entry.value
}

export function writeCache(key, value, now = Date.now()) {
  if (!key) return

  store.delete(key)
  store.set(key, { value, savedAt: now })

  // Älteste Einträge zuerst verwerfen (Map behält die Einfügereihenfolge).
  while (store.size > MAX_ENTRIES) {
    store.delete(store.keys().next().value)
  }
}

/** Verwirft alles, z. B. nach einer Änderung auf dem Server. */
export function clearCache() {
  store.clear()
}

export function getCacheSize() {
  return store.size
}
