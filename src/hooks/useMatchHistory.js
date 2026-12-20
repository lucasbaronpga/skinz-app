import useApi from "./useApi"

const NO_MATCHES = Object.freeze([])

/** Lädt alle Matches des Nutzers von /api/matches (mit Zwischenspeicher, siehe useApi). */
export default function useMatchHistory() {
  const { data, error, loading, reload } = useApi("/api/matches")

  return {
    loading,
    matches: Array.isArray(data?.matches) ? data.matches : NO_MATCHES,
    error,
    reload,
  }
}
