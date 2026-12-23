#!/usr/bin/env node
/**
 * sim-soak.mjs — the soak gate for emergent visual bugs (AVO-157).
 *
 * Runs the office headless for N minutes and asserts WORLD INVARIANTS the unit suite
 * cannot see (they only exist across minutes of runtime): no teleports, no sustained
 * standing stacks, no frozen walkers, no one standing inside furniture. This is the
 * machine version of the owner watching the office — the bug class behind every
 * "角色又疊在一起/瞬移/凍住" report.
 *
 * SERVER CHOICE: a Vite DEV server (spawned, or reuse via SOAK_URL) — the sampler needs
 * /src module access inside the page to read store ground truth (isMoving/inGroupEvent).
 * Production-bundle render health is render-smoke's job; this gate checks RUNTIME BEHAVIOR.
 *
 * USAGE:
 *   npm run soak                       # 5-minute local soak (reuses :5173 if up)
 *   npm run soak:spawn                 # 5-minute local soak with a fresh Vite server
 *   node scripts/sim-soak.mjs --minutes 12
 *   node scripts/sim-soak.mjs --spawn --minutes 12
 *   SOAK_URL=http://localhost:5173 node scripts/sim-soak.mjs   # reuse a running server
 *   SOAK_REPORT=soak-report.json ...                            # also write a JSON report
 *
 * EXIT: 0 = all invariants held; 1 = violations (diagnostics on stderr).
 */
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateSoak } from './soakInvariants.mjs'
import { assessSoakCoverage } from './soakCoverage.mjs'
import { formatTargetIdentityError, inspectAvoViteTarget } from './soakTarget.mjs'
import { assessHermeticity, probeHermeticity, formatHermeticity } from './soakHermeticity.mjs'
import { createIsolatedServerEnv, resolvePort } from './isolatedServerEnv.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const FETCH_ATTEMPT_TIMEOUT_MS = 1000
const argIdx = process.argv.indexOf('--minutes')
const MINUTES = argIdx > -1 ? Number(process.argv[argIdx + 1]) : 5
const SAMPLE_INTERVAL_MS = 250
const FORCE_SPAWN = process.env.SOAK_SPAWN === '1' || process.argv.includes('--spawn')

function failEarly(message) {
  console.error(`sim-soak ERROR: ${message}`)
  process.exit(1)
}

if (!Number.isFinite(MINUTES) || MINUTES <= 0) {
  failEarly('--minutes must be a finite number greater than 0')
}

async function urlUp(url) {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_ATTEMPT_TIMEOUT_MS)
    const ok = (await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer))).ok
    return ok
  } catch {
    return false
  }
}

// ── Server: reuse SOAK_URL / a running :5173 dev server, else spawn vite ──────────────
// SOAK_SPAWN=1 / --spawn skips reuse shortcuts — lets the CI spawn path be exercised locally.
const explicitBaseUrl = FORCE_SPAWN ? null : (process.env.SOAK_URL || null)
let baseUrl = explicitBaseUrl
let targetIdentity = null
let serverProc = null
let serverExit = null
let isolated = null
let hermeticity = null
if (!baseUrl && !FORCE_SPAWN) {
  const defaultUrl = 'http://localhost:5173'
  targetIdentity = await inspectAvoViteTarget(defaultUrl, { timeoutMs: FETCH_ATTEMPT_TIMEOUT_MS })
  if (targetIdentity.status === 'match') baseUrl = targetIdentity.baseUrl
  else if (targetIdentity.status !== 'unreachable') failEarly(formatTargetIdentityError(defaultUrl, targetIdentity))
  else targetIdentity = null
}
if (!baseUrl) {
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!existsSync(viteBin)) {
    console.error('sim-soak ERROR: Vite binary not found. Run `npm ci` first.')
    process.exit(1)
  }
  // A throwaway HOME and status dir, observers off. Without this the soak also measures the
  // operator's own hook traffic and project edits, and can report violations they caused.
  const port = await resolvePort(process.env.SOAK_PORT, 'SOAK_PORT').catch(err => failEarly(err.message))
  isolated = createIsolatedServerEnv()
  serverProc = spawn(
    process.execPath,
    [viteBin, '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
      env: isolated.env,
    }
  )
  serverProc.stdout.on('error', () => {})
  serverProc.stderr.on('error', () => {})
  serverProc.once('close', (code, signal) => { serverExit = { code, signal } })
  baseUrl = `http://localhost:${port}`
  const deadline = Date.now() + 30000
  while (Date.now() < deadline && !(await urlUp(baseUrl + '/'))) {
    if (serverExit) {
      console.error(`sim-soak ERROR: vite exited before readiness (code=${serverExit.code}, signal=${serverExit.signal})`)
      process.exit(1)
    }
    await new Promise(r => setTimeout(r, 300))
  }
  if (!(await urlUp(baseUrl + '/'))) {
    console.error('sim-soak ERROR: vite dev server did not become ready')
    await cleanup()
    process.exit(1)
  }
}

let browser = null
let cleanupPromise = null
async function stopServerProcessTree() {
  if (!serverProc?.pid || serverExit) return
  if (process.platform === 'win32') {
    await new Promise(resolve => {
      const killer = spawn('taskkill.exe', ['/pid', String(serverProc.pid), '/t', '/f'], { stdio: 'ignore' })
      killer.on('error', resolve)
      killer.on('exit', resolve)
    })
    return
  }
  try {
    process.kill(-serverProc.pid, 'SIGTERM')
    const exited = await new Promise(resolve => {
      const timer = setTimeout(() => resolve(false), 1500)
      serverProc.once('close', () => {
        clearTimeout(timer)
        resolve(true)
      })
    })
    if (!exited) process.kill(-serverProc.pid, 'SIGKILL')
  } catch {}
}
async function cleanup() {
  if (cleanupPromise) return cleanupPromise
  cleanupPromise = (async () => {
  try { await browser?.close() } catch {}
  await stopServerProcessTree()
  try { serverProc?.stdout?.destroy() } catch {}
  try { serverProc?.stderr?.destroy() } catch {}
  isolated?.cleanup()
  })()
  return cleanupPromise
}
process.once('SIGINT', () => cleanup().then(() => process.exit(130)))
process.once('SIGTERM', () => cleanup().then(() => process.exit(143)))
process.once('exit', () => {
  if (!serverProc?.pid || serverExit || process.platform === 'win32') return
  try { process.kill(-serverProc.pid, 'SIGKILL') } catch {}
})

targetIdentity ||= await inspectAvoViteTarget(baseUrl, { timeoutMs: serverProc ? 5000 : FETCH_ATTEMPT_TIMEOUT_MS })
if (targetIdentity.status !== 'match') {
  await cleanup()
  failEarly(formatTargetIdentityError(baseUrl, targetIdentity))
}
baseUrl = targetIdentity.baseUrl

// Establish whether this run is measuring the office alone. A spawned server is isolated by
// construction; a REUSED one cannot be — its OFFICE_STATUS_DIR was fixed when it started — so ask
// it what it is serving instead of assuming. An unverifiable answer counts as NOT isolated.
hermeticity = serverProc
  ? assessHermeticity({ mode: 'spawned' })
  : await probeHermeticity(baseUrl, { timeoutMs: FETCH_ATTEMPT_TIMEOUT_MS })
console.log(formatHermeticity(hermeticity))

let exitCode = 0
try {
  try {
    browser = await chromium.launch({ headless: true })
  } catch {
    const systemChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
    if (!existsSync(systemChrome)) throw new Error('No Chromium. Run: npx playwright install --with-deps chromium')
    browser = await chromium.launch({ headless: true, executablePath: systemChrome })
  }
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  await page.addInitScript(() => { try { localStorage.setItem('office-onboarded', '1') } catch {} })
  await page.goto(`${baseUrl}/?lang=en`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('svg [data-agent-id]', { timeout: 20000 })
  await page.waitForTimeout(1000)

  console.log(`sim-soak: sampling ${MINUTES} min @250ms against ${baseUrl} ...`)
  const samples = await page.evaluate(async ({ minutes }) => {
    const store = (await import('/src/systems/store.js')).useOfficeStore
    // Geometry verdicts are computed HERE (the page imports the real movementSystem via
    // Vite) — node-side import of src/*.js parses as CJS and cannot use named exports.
    const { isOnFloor, isOnObstacle } = await import('/src/systems/movementSystem.js')
    const parse = (g) => {
      const m = /translate\(([-\d.]+)[, ]+([-\d.]+)\)/.exec(g.getAttribute('transform') || '')
      return m ? { x: +m[1], y: +m[2] } : null
    }
    const out = []
    const t0 = Date.now()
    while (Date.now() - t0 < minutes * 60000) {
      const st = store.getState()
      const agents = {}
      for (const el of document.querySelectorAll('[data-agent-id]')) {
        const id = el.getAttribute('data-agent-id')
        const p = parse(el)
        const a = st.agents[id]
        if (p && a) {
          agents[id] = {
            x: p.x, y: p.y,
            moving: !!a.isMoving, group: !!a.inGroupEvent,
            offFloor: !isOnFloor(p.x, p.y) || isOnObstacle(p.x, p.y),
            // AVO-195: the displayed activity. None of the four position/flag invariants can see
            // an agent whose label went stale minutes ago, so the label itself has to be sampled.
            beh: a.behavior || null,
          }
        }
      }
      out.push({ t: Date.now() - t0, agents })
      await new Promise(r => setTimeout(r, 250))
    }
    return out
  }, { minutes: MINUTES })

  const coverage = assessSoakCoverage(samples.length, MINUTES, SAMPLE_INTERVAL_MS)
  const result = evaluateSoak(samples)
  if (process.env.SOAK_REPORT) {
    writeFileSync(process.env.SOAK_REPORT, JSON.stringify({ minutes: MINUTES, samples: samples.length, coverage, hermeticity, ...result }, null, 1))
  }
  if (!coverage.sufficient) {
    throw new Error(`insufficient samples: got ${samples.length}, expected at least ${coverage.minSamples}; partial invariant violations: ${result.total}`)
  }
  for (const e of result.warnings?.groupStack || []) {
    console.log(`sim-soak WARN [groupStack, non-failing] ${JSON.stringify(e)}`)
  }
  if (result.warnings?.maxStaleLabelMs != null) {
    // Printed every run, over threshold or not: a binary verdict hides the trend, and on healthy
    // `main` this reads 74-100s against the 254s that motivated the check.
    console.log(`sim-soak INFO  longest unchanged behaviour label outside an event: `
      + `${Math.round(result.warnings.maxStaleLabelMs / 1000)}s`)
  }
  for (const e of result.warnings?.staleLabel || []) {
    // Non-failing on purpose: the evidence that this does not false-positive is four runs, and
    // `groupStack` above is the precedent for promoting a warning to a violation once it has been
    // quiet. `movedSamples > 0` means the agent was walking while the office said otherwise.
    console.log(`sim-soak WARN [staleLabel, non-failing] ${e.id} held '${e.behavior}' for `
      + `${Math.round(e.ms / 1000)}s outside any event (visibly moving in ${e.movedSamples} samples)`)
  }
  if (result.pass) {
    console.log(`sim-soak PASS — ${samples.length} samples over ${MINUTES} min, 0 invariant violations (teleport/stack/frozen/off-floor)`)
  } else {
    exitCode = 1
    process.stderr.write(`sim-soak FAIL — ${result.total} violation(s):\n`)
    if (!hermeticity?.isolated) {
      // Say this at the point of failure, not only in a line scrolled past 12 minutes ago: a
      // non-isolated run has live agent status arriving mid-soak, which drives real agents into
      // working/blocked and relocates them, so a violation below may not be the office's.
      process.stderr.write(`  NOTE: this run was NOT isolated (${hermeticity?.reason}) — live status arriving mid-run can itself produce these violations. Re-run with --spawn before treating them as real.\n`)
    }
    for (const [kind, list] of Object.entries(result.violations)) {
      for (const e of list) process.stderr.write(`  [${kind}] ${JSON.stringify(e)}\n`)
    }
  }
} catch (err) {
  process.stderr.write(`sim-soak ERROR: ${err.message}\n`)
  exitCode = 1
} finally {
  await cleanup()
}
process.exit(exitCode)
