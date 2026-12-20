import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"
import { MAX_AGE_MS, MAX_ENTRIES, clearCache, getCacheSize, makeCacheKey, readCache, writeCache } from "../../src/utils/apiCache.js"

afterEach(() => clearCache())

describe("Zwischenspeicher", () => {
  it("liefert gespeicherte Werte und undefined, wenn nichts vorliegt", () => {
    const key = makeCacheKey("u1", "/api/stats/me")

    assert.equal(readCache(key), undefined)
    writeCache(key, { stats: 1 })
    assert.deepEqual(readCache(key), { stats: 1 })
  })

  it("trennt Benutzer: nach einem Kontowechsel erscheinen keine fremden Daten", () => {
    writeCache(makeCacheKey("lucas", "/api/matches"), { matches: ["lucas"] })

    assert.equal(readCache(makeCacheKey("max", "/api/matches")), undefined)
    assert.equal(readCache(makeCacheKey(undefined, "/api/matches")), undefined)
    assert.equal(makeCacheKey(undefined, "x"), "anonymous|x")
  })

  it("kann auch null speichern und unterscheidet es von 'nichts gespeichert'", () => {
    const key = makeCacheKey("u1", "live")

    writeCache(key, { match: null })

    assert.deepEqual(readCache(key), { match: null })
  })

  it("verwirft Einträge nach der Höchstdauer", () => {
    const key = makeCacheKey("u1", "alt")

    writeCache(key, "daten", 1000)

    assert.equal(readCache(key, 1000 + MAX_AGE_MS), "daten")
    assert.equal(readCache(key, 1000 + MAX_AGE_MS + 1), undefined)
    assert.equal(readCache(key, 1000), undefined, "abgelaufener Eintrag wurde gelöscht")
  })

  it("begrenzt die Größe und wirft die ältesten Einträge zuerst raus", () => {
    for (let index = 0; index < MAX_ENTRIES + 5; index += 1) writeCache(`k${index}`, index)

    assert.equal(getCacheSize(), MAX_ENTRIES)
    assert.equal(readCache("k0"), undefined)
    assert.equal(readCache("k4"), undefined)
    assert.equal(readCache("k5"), 5)
    assert.equal(readCache(`k${MAX_ENTRIES + 4}`), MAX_ENTRIES + 4)
  })

  it("ersetzt vorhandene Einträge und ignoriert leere Schlüssel", () => {
    writeCache("a", 1)
    writeCache("a", 2)
    writeCache(null, 3)

    assert.equal(readCache("a"), 2)
    assert.equal(getCacheSize(), 1)
    assert.equal(readCache(null), undefined)
  })

  it("leert alles", () => {
    writeCache("a", 1)
    writeCache("b", 2)
    clearCache()

    assert.equal(getCacheSize(), 0)
  })
})
