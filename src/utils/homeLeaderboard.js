export function getHomeLeaderboardState({ loading, error, rows }) {
  if (loading) return "loading"
  if (error) return "error"
  return rows.length === 0 ? "empty" : "data"
}
