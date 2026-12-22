#!/usr/bin/env node
// AVO-201: real-browser check of the off-hours scene (window clip geometry, layer order,
// midnight/visibility recovery, paired baseline/treatment captures). Run against an ISOLATED
// loopback dev server whose status dir is scratch/avo-201-validation/status. Only
// experienceFlags are staged transiently; no production debug route/global is used.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STATUS = path.join(ROOT, 'scratch/avo-201-validation/status')
const OUT = path.join(ROOT, 'scratch/avo-201-validation/output')
const BASE = process.env.OFFHOURS_URL || 'http://127.0.0.1:59126'
assert.equal(new URL(BASE).hostname, '127.0.0.1', 'Verifier requires the isolated loopback dev server')
fs.mkdirSync(STATUS, { recursive: true }); fs.mkdirSync(OUT, { recursive: true })
const files = ['office-status-offhours-alpha.json', 'office-status-offhours-beta.json'].map(name => path.join(STATUS, name))
function stage(status = 'idle') {
  files.forEach((file, i) => fs.writeFileSync(file, JSON.stringify({
    type: 'office-status', _cwd: ROOT, source: 'api', _seq: String(Date.now() - 5 + i),
    agents: [{ role: i ? 'qa' : 'dev', status: i ? 'idle' : status }],
  })))
}
function clearFixtures() { for (const file of files) if (fs.existsSync(file)) fs.unlinkSync(file) }

// The quiet state has to be REAL: the server stamps observedActivity.expiresAt with its own clock,
// so a page clock faked to another day reads every observation as expired (calm = unknown). The
// page clock therefore starts at the real time and only fast-forwards; the scenario's hour/weekday
// are staged in the store right before the paired captures. The Date -> weekday path itself is
// covered by tests/officeClockCalendar.test.js and by the midnight rollover check at the end.
const SCENARIOS = [
  { name: 'weekday-day',   hour: 13, weekday: 3, blind: 0,    glow: null },   // Wed
  { name: 'weekday-night', hour: 23, weekday: 3, blind: 0.22, glow: 0.7 },
  { name: 'weekend-day',   hour: 13, weekday: 6, blind: 0.10, glow: null },   // Sat; no midday glow exists to scale
  { name: 'weekend-night', hour: 23, weekday: 6, blind: 0.22, glow: 0.7 },    // night wins
]
const views = [
  { name: 'full', width: 1280, height: 900 },
  { name: 'panel', width: 800, height: 440, panel: true },
  { name: 'narrow', width: 375, height: 812 },
  { name: 'reduced-motion', width: 1280, height: 900, reducedMotion: 'reduce' },
]

let browser
try {
  const identity = await fetch(`${BASE}/src/systems/lighting.js`).then(r => r.text())
  assert(identity.includes('getOffHoursScene'), 'Expected AVO-201 Vite module identity')
  try { browser = await chromium.launch({ headless: true }) } catch (error) {
    const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
    if (!fs.existsSync(chrome)) throw error
    browser = await chromium.launch({ headless: true, executablePath: chrome })
  }
  for (const view of views) for (const sc of SCENARIOS) {
    stage('idle')
    const context = await browser.newContext({ viewport: { width: view.width, height: view.height },
      reducedMotion: view.reducedMotion || 'no-preference' })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    await page.addInitScript(() => { localStorage.setItem('office-onboarded', '1'); localStorage.setItem('avo.lighting.enabled', 'on') })
    await page.clock.install({ time: new Date() })
    await page.goto(`${BASE}/?lang=en${view.panel ? '&mode=panel' : ''}`, { waitUntil: 'domcontentloaded' })
    const storeHandle = await page.evaluateHandle(async () => (await import('/src/systems/store.js')).useOfficeStore)
    const setFlag = on => page.evaluate(async enabled => {
      const store = (await import('/src/systems/store.js')).useOfficeStore
      store.setState({ experienceFlags: { ...store.getState().experienceFlags, offHoursEnabled: enabled } })
    }, on)
    const read = () => page.evaluate(async () => {
      const s = (await import('/src/systems/store.js')).useOfficeStore.getState()
      return { hour: s.hour, weekday: s.weekday, calm: s.officeCalm.mode, flags: s.experienceFlags }
    })
    // Production flag must stay off; paired baseline first (flag false).
    await page.waitForFunction(store => ['settling', 'quiet'].includes(store.getState().officeCalm.mode), storeHandle)
    assert.equal((await read()).flags.offHoursEnabled, false, 'shipped flag must be false')
    for (let i = 0; i < 32; i++) { await page.clock.fastForward(1000); await new Promise(r => setTimeout(r, 20)) }
    assert.equal((await read()).calm, 'quiet', `${view.name}/${sc.name}: must reach quiet`)
    await page.evaluate(async ([hour, weekday]) => {
      const store = (await import('/src/systems/store.js')).useOfficeStore
      store.setState({ hour, weekday })
    }, [sc.hour, sc.weekday])
    const overtime = () => page.locator('svg text', { hasText: 'OVERTIME' }).count()
    const glowGroups = scale => page.locator(`svg g[data-off-hours-glow="${scale}"]`).count()
    assert.equal(await page.locator('[data-off-hours-blind]').count(), 0, 'flag off must render no blind')
    assert.equal(await glowGroups(0.7) + await glowGroups(0.85), 0, 'flag off must not scale any glow')
    // Baseline: the chip follows the hour alone (shown at 23:00 even though nobody is working).
    assert.equal(await overtime(), sc.hour >= 22 ? 1 : 0, `${view.name}/${sc.name}: baseline OVERTIME follows the hour`)
    const shot = tag => page.screenshot({ path: path.join(OUT, `${view.name}-${sc.name}-${tag}.png`), animations: 'disabled' })
    await shot('baseline')

    await setFlag(true)
    const reduced = view.reducedMotion === 'reduce'
    const expected = reduced ? 0 : sc.blind
    const blinds = page.locator('[data-off-hours-blind]')
    await page.waitForFunction(n => document.querySelectorAll('[data-off-hours-blind]').length === n, expected ? 10 : 0)
    if (expected) {
      // Geometry: each blind's painted box stays inside its own window rect and <= 22% of its height.
      const geo = await page.evaluate(() => [...document.querySelectorAll('[data-off-hours-blind]')].map(g => {
        const win = g.parentElement.querySelector(':scope > rect')
        const b = g.getBoundingClientRect(), w = win.getBoundingClientRect()
        return { fraction: Number(g.getAttribute('data-off-hours-blind')), opacity: Number(g.getAttribute('opacity')),
          insideX: b.left >= w.left - 0.5 && b.right <= w.right + 0.5,
          insideY: b.top >= w.top - 0.5 && b.bottom <= w.top + w.height * 0.22 + 1,
          perWindow: g.parentElement.querySelectorAll(':scope > [data-off-hours-blind]').length,
          // Layer order: the blind must precede every agent/status node in document order.
          beforeAgents: !!document.querySelector('[data-agent-id]')
            && !!(g.compareDocumentPosition(document.querySelector('[data-agent-id]')) & Node.DOCUMENT_POSITION_FOLLOWING) }
      }))
      assert.equal(geo.length, 10)
      for (const g of geo) {
        assert.equal(g.fraction, expected); assert(g.opacity <= 0.15)
        assert(g.insideX && g.insideY, `${view.name}/${sc.name}: blind escapes its window`)
        assert.equal(g.perWindow, 1, 'at most one blind group per window')
        assert(g.beforeAgents, 'blind must sit beneath the agent/status layer')
      }
    }
    if (!reduced) {
      // Existing glows scale at night (two groups: floor halos, ceiling/lounge light); none exists at midday.
      assert.equal(await glowGroups(0.7), sc.glow === 0.7 ? 2 : 0, `${view.name}/${sc.name}: night glow scale`)
      assert.equal(await glowGroups(0.85), 0, `${view.name}/${sc.name}: no glow to scale at 13:00`)
      // Quiet office: nobody is working, so the chip must not claim overtime.
      assert.equal(await overtime(), 0, `${view.name}/${sc.name}: quiet never claims OVERTIME`)
    }
    await shot('treatment')

    // New work removes the treatment immediately and never clears the real signal.
    stage('working')
    await page.waitForFunction(store => store.getState().officeCalm.mode === 'active', storeHandle)
    assert.equal(await blinds.count(), 0, 'active work must restore the baseline immediately')
    assert.equal(await glowGroups(0.7), 0, 'active work must restore the glow alpha')
    assert.equal(await overtime(), sc.hour >= 22 ? 1 : 0, `${view.name}/${sc.name}: real work after 22:00 shows OVERTIME`)
    await shot('work-restored')

    // Midnight recovery through the existing timer: Friday/Sunday -> next day updates weekday with hour.
    stage('idle')
    await page.clock.setSystemTime(new Date(2026, 11, 25, 23, 59, 30))
    await page.clock.fastForward(60_000)
    const rolled = await read()
    assert.equal(rolled.weekday, 6, 'Friday 23:59 -> Saturday after the minute tick')
    assert.equal(rolled.hour, 0)
    await context.close()
    assert.deepEqual(errors, [], `${view.name}/${sc.name}: console/page errors`)
  }
  console.log(`verify-off-hours OK — captures in ${OUT}`)
} finally {
  clearFixtures()
  await browser?.close()
}
