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
].map((name) => `/repo/${name}`)

const hook = require('../public/hooks/office-status-hook.js')
const route = (fn) => Object.fromEntries(PATHS.map((p) => [p.slice(6), fn(p)]))
const canonical = route(hook.fileToRole)

// The vite fallback is nested inside its plugin and not exported.
function viteFileToRole() {
  const found = read('vite.config.mjs').match(/^([ \t]*)function fileToRole\([^]*?\n\1\}/m)
  return new Function(`return (${found[0]})`)()
}

// Where a copy answers differently from the hook today. null from the hook means "use the tool's
// role", which is 'dev' for an edit. A change on either side fails here and must be decided.
function differences(fn) {
  const out = {}
  for (const [p, role] of Object.entries(route(fn))) if (role !== (canonical[p] || 'dev')) out[p] = role
  return out
}

const each = (role, ...paths) => Object.fromEntries(paths.map((p) => [p, role]))

describe('file-to-role copies', () => {
  it('the Gemini hook routes exactly like the Claude hook', () => {
    expect(route(require('../public/hooks/office-status-gemini.js').fileToRole)).toEqual(canonical)
  })

  it('the Antigravity watcher routes exactly like the Claude hook', () => {
    expect(route(safeRoleForFile)).toEqual(canonical)
  })

  it('the generic LLM bridge differs only in the recorded paths', () => {
    expect(differences(require('../public/hooks/generic-llm-bridge.js').fileToRole)).toEqual({
      'x/a.test.json': 'qa',
      ...each('dev', 'specs/a.js', '.circleci/config', 'a.mdx', 'a.adoc', 'docs/a.js', 'wiki/a.js', 'notes/a.js',
        'a.puml', 'a.drawio', 'a.sass', 'a.figma', 'a.sketch', 'a.xd', 'a.ai', 'design/a.js', 'ui/a.js',
        'assets/a.js', 'styles/a.js', 'themes/a.js', 'a.gif', 'a.webp', 'a.ico'),
    })
  })

  it('the dev-server file watcher differs only in the recorded paths', () => {
    expect(differences(viteFileToRole())).toEqual({
      ...each('qa', 'x/a.test.json', 'mytests/a.js'),
      ...each('ops', 'package.yaml', 'package.json', 'tsconfig.json', '.env'),
      'a.doc': 'res',
      ...each('dev', 'specs/a.js', 'Dockerfile', '.github/x.js', '.gitlab/x.js', '.circleci/config', 'a.rst',
        'a.adoc', 'docs/a.js', 'wiki/a.js', 'notes/a.js', 'adr/a.js', 'architecture/a.js', 'a.puml', 'a.drawio',
        'a.css', 'a.scss', 'a.less', 'a.sass', 'a.svg', 'a.figma', 'a.sketch', 'a.xd', 'a.ai', 'design/a.js',
        'ui/a.js', 'assets/a.js', 'styles/a.js', 'themes/a.js', 'a.png', 'a.jpg', 'a.gif', 'a.webp', 'a.ico'),
    })
  })
})
