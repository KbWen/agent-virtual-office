// ARCH-3 / AVO-181: the role list and file-to-role routing exist in several places. Standalone
// scripts cannot import, so every copy is compared here with the canonical one.
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { VALID_ROLES } from '../src/utils/statusContract.mjs'
import { safeRoleForFile } from '../src/server/antigravityWatcher.mjs'

const require = createRequire(import.meta.url)
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (file) => readFileSync(path.join(root, file), 'utf8')
const sorted = (list) => [...list].sort()
const quoted = (text) => [...text.matchAll(/'([a-z]+)'/g)].map((m) => m[1])

function listNamed(file, name) {
  const found = read(file).match(new RegExp(`const ${name} = (?:new Set\\()?\\[([^\\]]*)\\]`))
  if (!found) throw new Error(`${file}: no ${name} list`)
  return quoted(found[1])
}

describe('role list copies match statusContract.mjs', () => {
  it.each([
    ['public/bridge.js', 'VALID_ROLES'],
    ['public/hooks/office-status-codex.js', 'VALID_ROLES'],
    ['public/hooks/office-status-codex-hook.js', 'VALID_ROLES'],
    ['public/hooks/office-status-gemini.js', 'VALID_ROLES'],
    ['public/hooks/office-status-hook.js', 'VALID_HOOK_ROLES'],
    ['scripts/sanitize-hook-capture.mjs', 'VALID_HOOK_ROLES'],
    ['src/inference/agentRouter.js', 'FALLBACK_ORDER'], // same roles, its own priority order
  ])('%s %s', (file, name) => {
    expect(sorted(listNamed(file, name))).toEqual(sorted(VALID_ROLES))
  })

  it('public/bridge-ui.js offers a button for exactly these roles', () => {
    const ids = [...read('public/bridge-ui.js').matchAll(/\bid: '([a-z]+)'/g)].map((m) => m[1])
    expect(sorted(ids)).toEqual(sorted(VALID_ROLES))
  })

  // These can import the contract, so they must not carry their own copy.
  it.each(['src/systems/store.js', 'src/server/scanSessions.mjs', 'vite.config.mjs', 'server.mjs'])(
    '%s does not redeclare the list', (file) => {
      const literals = [...read(file).matchAll(/\[[^[\]]*\]/g)].map((m) => sorted(quoted(m[0])))
      expect(literals.filter((list) => list.join() === sorted(VALID_ROLES).join())).toEqual([])
    })
})

// ─── File-to-role routing ────────────────────────────────────────────────────

const PATHS = [
  'src/a.js', 'src/a.ts', 'a.py', 'a.go', 'a.vue', 'Makefile',
  'src/a.test.js', 'src/a.spec.tsx', 'x/a.test.json', 'tests/a.js', 'x/__tests__/a.js', 'specs/a.js', 'mytests/a.js',
  'Dockerfile', 'docker-compose.yml', '.github/x.js', '.gitlab/x.js', '.circleci/config', 'ci/a.yml', 'a.toml',
  'package.yaml', 'package.json', 'tsconfig.json', '.env',
  'README.md', 'a.mdx', 'a.txt', 'a.rst', 'a.adoc', 'a.doc', 'docs/a.js', 'wiki/a.js', 'notes/a.js',
  'adr/a.js', 'architecture/a.js', 'a.puml', 'a.drawio',
  'a.css', 'a.scss', 'a.less', 'a.sass', 'a.svg', 'a.figma', 'a.sketch', 'a.xd', 'a.ai',
  'design/a.js', 'ui/a.js', 'assets/a.js', 'styles/a.js', 'themes/a.js',
  'a.png', 'a.jpg', 'a.gif', 'a.webp', 'a.ico',
  'db/schema.sql', 'scripts/build.sh', 'vite.config.mjs', 'README.MD', 'Docs/A.JS',
  'src\\theme.css', 'x\\tests\\a.js', '.github\\workflows\\ci.yml',
].map((name) => `/repo/${name}`)

const hook = require('../public/hooks/office-status-hook.js')
const route = (fn) => Object.fromEntries(PATHS.map((p) => [p.slice(6), fn(p)]))
const canonical = route(hook.fileToRole)

// What an edit of the file lights up with the Claude hook: null means "the tool's role".
const edited = Object.fromEntries(Object.entries(canonical).map(([p, role]) => [p, role || 'dev']))

describe('file-to-role copies', () => {
  it('the Gemini hook routes exactly like the Claude hook', () => {
    expect(route(require('../public/hooks/office-status-gemini.js').fileToRole)).toEqual(canonical)
  })

  it('the Antigravity watcher routes exactly like the Claude hook', () => {
    expect(route(safeRoleForFile)).toEqual(canonical)
  })

  it('the generic LLM bridge answers like the hook for an edit', () => {
    expect(route(require('../public/hooks/generic-llm-bridge.js').fileToRole)).toEqual(edited)
  })

  // The dev-server fallback can import, so it must not carry rules of its own
  // (its behaviour is covered in viteDevServerParity.test.js).
  it('the dev-server file watcher uses the shared rules', () => {
    const config = read('vite.config.mjs')
    expect(config).not.toMatch(/function fileToRole/)
    expect(config).toMatch(/safeRoleForFile\(.*\) \|\| 'dev'/)
  })
})
