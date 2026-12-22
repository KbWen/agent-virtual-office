// AVO-246: the browser tab title says how many agents are waiting on the user.
// Write-only by rule: nothing under src/ may read the page title back (tests/noTitleStatusChannel).
import { attentionStripState } from '../components/controlPanelLabels.js'

// Must equal the <title> text in index.html (asserted in tests/tabTitle.test.js).
export const TAB_BASE_TITLE = 'Agent Virtual Office — AI Agent Activity Visualizer'

export function tabTitleFor(count, base) {
  return count > 0 ? `⚠ ${count} · ${base}` : base
}

// Keeps the title in step with the "Waiting on you" strip's list. Returns a stop function that
// restores the base title. An offline status API means the list is stale, so it is not counted.
export function startTabTitle(store, doc = globalThis.document) {
  if (!doc) return () => {} // no page (server render, unit tests)
  let written = null
  const write = (title) => {
    if (title === written) return
    written = title
    doc.title = title
  }
  const sync = (s) => {
    const count = s.integrationHealth?.state === 'offline'
      ? 0
      : attentionStripState({ agents: s.agents, externalStatus: s.externalStatus }).count
    write(tabTitleFor(count, TAB_BASE_TITLE))
  }
  sync(store.getState())
  const unsubscribe = store.subscribe(sync)
  return () => {
    unsubscribe()
    write(TAB_BASE_TITLE)
  }
}
