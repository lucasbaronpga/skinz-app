import assert from "node:assert/strict"
import { afterEach, beforeEach, describe, it } from "node:test"
import { ApiError, apiRequest } from "../../src/utils/api.js"
import { clearCache, readCache, writeCache } from "../../src/utils/apiCache.js"

const originalFetch = globalThis.fetch

function mockFetch({ ok = true, status = 200, body = { ok: true } } = {}) {
  globalThis.fetch = async () => ({ ok, status, json: async () => body })
}

beforeEach(() => {
  clearCache()
  writeCache("lucas|/api/stats/me", { profile: "alt" })
})

afterEach(() => {
  globalThis.fetch = originalFetch
  clearCache()
})

describe("Zwischenspeicher und Änderungen", () => {
  it("lässt den Speicher bei Lesezugriffen unverändert", async () => {
    mockFetch()
    await apiRequest("/api/stats/me")
    await apiRequest("/api/stats/me", { method: "GET" })

    assert.deepEqual(readCache("lucas|/api/stats/me"), { profile: "alt" })
  })

  it("leert den Speicher nach jeder erfolgreichen Änderung", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "post"]) {
      writeCache("lucas|/api/stats/me", { profile: "alt" })
      mockFetch()
      await apiRequest("/api/stats/profile", { method, body: { x: 1 } })

      assert.equal(readCache("lucas|/api/stats/me"), undefined, method)
    }
  })

  it("behält den Speicher, wenn die Änderung scheitert", async () => {
    mockFetch({ ok: false, status: 409, body: { error: "Nicht möglich." } })

    await assert.rejects(apiRequest("/api/live/score", { method: "POST", body: {} }), (error) => {
      assert.ok(error instanceof ApiError)
      assert.equal(error.status, 409)

      return true
    })
    assert.deepEqual(readCache("lucas|/api/stats/me"), { profile: "alt" })
  })

  it("liefert die deutschen Fehlermeldungen des Servers unverändert", async () => {
    mockFetch({ ok: false, status: 401, body: { error: "Anmeldung erforderlich." } })

    await assert.rejects(apiRequest("/api/stats/me"), /Anmeldung erforderlich/)
  })
})
