import { afterAll, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// A checkout nested inside the repo (Claude Code puts worktrees under .claude/worktrees)
// must not have its tests collected by this checkout's run.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'avo-vitest-root-')))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

function listFiles(root) {
  const out = execFileSync(process.execPath, [
    path.join(ROOT, 'node_modules', 'vitest', 'vitest.mjs'), 'list', '--filesOnly',
    '--config', path.join(ROOT, 'vite.config.mjs'), '--root', root,
  ], { cwd: ROOT, encoding: 'utf8' })
  return out.split('\n').map(l => l.trim()).filter(l => l.endsWith('.test.js')).sort()
}

function plant(root, rel) {
  fs.mkdirSync(path.join(root, path.dirname(rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), "import { it } from 'vitest'\nit('x', () => {})\n")
}

describe('vitest collection', () => {
  it('skips nested worktrees but keeps the default excludes', () => {
    const root = path.join(tmp, 'repo')
    plant(root, 'tests/own.test.js')
    plant(root, '.claude/worktrees/other/tests/own.test.js')
    plant(root, '.worktrees/other/tests/own.test.js')
    plant(root, 'node_modules/dep/dep.test.js')
    expect(listFiles(root)).toEqual(['tests/own.test.js'])
  }, 60_000)

  it('still collects its own tests when the checkout itself is a nested worktree', () => {
    const root = path.join(tmp, '.claude', 'worktrees', 'me')
    plant(root, 'tests/own.test.js')
    expect(listFiles(root)).toEqual(['tests/own.test.js'])
  }, 60_000)
})
