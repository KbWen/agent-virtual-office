// Who needs a human, and in what order. Pure; shared by the bottom bar and the tab title.

// AVO-238: rows that need a human lead the bar, so they are not scrolled out of a narrow window.
const ROW_RANK = Object.freeze({ blocked: 0, 'awaiting-approval': 1 })
export const rowRank = (row) => ROW_RANK[row.status] ?? 2

// Persistent action strip: surface only honest human-action states. This mirrors the roster's
// team strip without importing UI code: blocked and awaiting-approval need attention; workflow
// phases and decorative events are intentionally excluded.
export function attentionStripState({ agents = [], externalStatus = {}, nameForId = (id) => id } = {}) {
  const rows = Array.isArray(agents) ? agents : Object.values(agents || {})
  const items = []
  for (const agent of rows) {
    const id = agent?.id
    if (!id) continue
    const status = externalStatus[id]?.status || agent.status
    if (status !== 'blocked' && status !== 'awaiting-approval') continue
    items.push({ id, status, name: nameForId(id) || id })
  }
  items.sort((a, b) => rowRank(a) - rowRank(b))  // blocked first, like the bar; stable
  return {
    count: items.length,
    items,
    names: items.map((item) => item.name),
  }
}
