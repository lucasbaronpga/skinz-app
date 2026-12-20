import { useEffect, useMemo, useState } from "react"
import { useAuth } from "../context/AuthContext"
import { apiRequest } from "../utils/api.js"
import { makeCacheKey, readCache, writeCache } from "../utils/apiCache.js"

const POLL_INTERVAL_MS = 20000

/**
 * Lädt das laufende oder pausierte Match des Nutzers und hält es aktuell.
 * Liegen schon Daten im Zwischenspeicher, erscheinen sie sofort (loading false).
 */
export default function useCurrentLiveMatch() {
  const { user } = useAuth()
  const cacheKey = makeCacheKey(user?.id, "live-current")
  const cached = useMemo(() => readCache(cacheKey), [cacheKey])
  const [state, setState] = useState({ key: null, match: null })

  useEffect(() => {
    let isCancelled = false

    function load() {
      apiRequest("/api/live/current")
        .then((data) => {
          const match = data.match ?? null

          writeCache(cacheKey, { match })

          if (!isCancelled) setState({ key: cacheKey, match })
        })
        .catch((error) => {
          if (isCancelled) return

          console.error("Current match failed.", error)
          setState((current) => ({ key: cacheKey, match: current.key === cacheKey ? current.match : null }))
        })
    }

    function handleVisibility() {
      if (document.visibilityState === "visible") load()
    }

    load()

    const timer = window.setInterval(handleVisibility, POLL_INTERVAL_MS)

    document.addEventListener("visibilitychange", handleVisibility)

    return () => {
      isCancelled = true
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [cacheKey])

  const isCurrent = state.key === cacheKey

  return {
    loading: !isCurrent && cached === undefined,
    match: isCurrent ? state.match : cached?.match ?? null,
  }
}
