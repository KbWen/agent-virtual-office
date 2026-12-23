// Which waiting agent the narrow bar shows (AC-24). `items` is the strip's list, blocked first.

// The first one until the user picks another; a picked agent that stopped waiting gives way.
export function shownWaiting(items, pickedId) {
  if (!items.length) return null
  const index = Math.max(0, items.findIndex((item) => item.id === pickedId))
  return { index, item: items[index] }
}

export function nextWaitingId(items, currentId) {
  const current = shownWaiting(items, currentId)
  return current ? items[(current.index + 1) % items.length].id : null
}

// setSelectedAgent toggles, so an already selected agent is left alone.
export function openWaiting(store, id) {
  const state = store.getState()
  if (state.selectedAgent !== id) state.setSelectedAgent(id)
}
