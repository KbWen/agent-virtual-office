import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// AVO-247 (who-is-waiting wave, AC-8): an open Settings popover is above the floating feed button.
// The popover lives inside the bar's stacking context, so the bar itself has to outrank the button.
let open = false
vi.mock('react', async (orig) => {
  const actual = await orig()
  // showSettings is the second `useState(false)` of ControlPanel (after showTest).
  let n = 0
  const useState = (init) => {
    if (init === false && ++n % 2 === 0 && open) return actual.useState(true)
    return actual.useState(init)
  }
  const patched = { ...actual, useState }
  return { ...patched, default: patched }
})

const { default: ControlPanel } = await import('../src/components/ControlPanel.jsx')
const barClass = () => renderToStaticMarkup(<ControlPanel />).match(/class="(fixed bottom-0[^"]*)"/)[1]

describe('Settings popover stacking', () => {
  it('raises the bar above the feed button (z-50) only while the popover is open', () => {
    open = false
    expect(barClass().split(' ')).toContain('z-50')
    open = true
    // A dialog, not a menu: it holds switches and radio groups.
    const html = renderToStaticMarkup(<ControlPanel />)
    expect(html).not.toContain('role="menu"')
    expect(html).toMatch(/role="dialog" aria-label="Settings"/)
    expect(html).toContain('aria-haspopup="dialog"')
    expect(barClass().split(' ')).toContain('z-[60]')
  })
})
