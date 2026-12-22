import { describe, it, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useOfficeStore } from '../src/systems/store.js'

// AVO-216 — expanded feed list must be bounded by the viewport (above the bottom control bar), keeping
// today's 16rem cap. SSR can't click the toggle, so useState is stubbed to start expanded.
import { vi } from 'vitest'
vi.mock('react', async (orig) => {
  const actual = await orig()
  return { ...actual, default: actual, useState: (init) => actual.useState(init === true ? false : init) }
})

import ActivityFeed from '../src/components/ActivityFeed.jsx'

describe('AVO-216 — ActivityFeed list bounds', () => {
  it('bounds the 20-entry list by dvh, keeps 16rem cap and overflow-y-auto', () => {
    const eventFeed = Array.from({ length: 20 }, (_, i) => ({ id: 'e' + i, timestamp: Date.now(), type: 'status', agentId: 'dev', status: 'working', message: 'Bash', origin: 'hook' }))
    useOfficeStore.setState({ eventFeed, rosterMode: false })
    const html = renderToStaticMarkup(<ActivityFeed mode="full" />)
    expect(html).toContain('overflow-y-auto')
    // max-h-64 stays as the fallback where the dvh expression is not understood.
    const m = html.match(/class="max-h-64 overflow-y-auto" style="([^"]*)"/)
    expect(m).not.toBeNull()
    expect(m[1]).toMatch(/max-height:[^;]*100dvh/)
    expect(m[1]).toContain('16rem')
    // 11rem: sized for the control bar WITH its "Waiting on you" strip (68px measured), not the bare 39px bar.
    expect(m[1]).toContain('100dvh - 11rem')
  })
})
