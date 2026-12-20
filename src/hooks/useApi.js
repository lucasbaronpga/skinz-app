import { useCallback, useEffect, useMemo, useState } from "react"
import { useAuth } from "../context/AuthContext"
import { apiRequest, getErrorMessage } from "../utils/api.js"
import { makeCacheKey, readCache, writeCache } from "../utils/apiCache.js"

/**
 * Lädt eine GET-Ressource. Bei leerem Pfad wird nichts geladen.
 * Beim erneuten Öffnen erscheinen sofort die zuletzt geladenen Daten
 * (loading bleibt false), im Hintergrund wird aktualisiert.
 */
export default function useApi(path) {
  const { user } = useAuth()
  const cacheKey = path ? makeCacheKey(user?.id, path) : null
  const cached = useMemo(() => readCache(cacheKey), [cacheKey])
  const [state, setState] = useState({ key: null, data: null, error: "" })

  const load = useCallback(
    (signal) =>
      apiRequest(path, { signal })
        .then((data) => {
          writeCache(cacheKey, data)
          setState({ key: cacheKey, data, error: "" })
        })
        .catch((error) => {
          if (error?.name === "AbortError") return

          // Schlägt die Aktualisierung fehl, bleiben vorhandene Daten stehen.
          const fallback = readCache(cacheKey) ?? null

          setState({ key: cacheKey, data: fallback, error: fallback ? "" : getErrorMessage(error) })
        }),
    [cacheKey, path]
  )

  useEffect(() => {
    if (!path) return undefined

    const controller = new AbortController()

    load(controller.signal)

    return () => controller.abort()
  }, [load, path])

  const isCurrent = state.key === cacheKey

  return {
    data: isCurrent ? state.data : cached ?? null,
    error: isCurrent ? state.error : "",
    loading: Boolean(path) && !isCurrent && cached === undefined,
    reload: () => load(),
    setData: (data) => {
      writeCache(cacheKey, data)
      setState({ key: cacheKey, data, error: "" })
    },
  }
}
