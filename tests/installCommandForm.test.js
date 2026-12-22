/**
 * installCommandForm.test.js — AVO-241 / AVO-231 / AVO-248: the npm name belongs to an unrelated
 * package, so nothing shown to a user may name it; `serve` is described as a clone-only path.
 */
import { describe, expect, it, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

vi.setConfig({ testTimeout: 60_000 })

const BARE = /\b(?:npx|bunx|pnpm\s+(?:dlx|add|i|install)|yarn\s+(?:dlx|add|global\s+add)|npm\s+(?:i|install|add|exec))(?:\s+-{1,2}[\w-]+)*(?:\s+|\s+--package=)agent-virtual-office\b/
const read = file => fs.readFileSync(path.resolve(file), 'utf8')
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(dir, entry.name)
  return entry.isDirectory() ? walk(full) : [full]
})

describe('install command form', () => {
  it.each([
    'yarn add agent-virtual-office', 'yarn global add agent-virtual-office', 'pnpm add -g agent-virtual-office',
    'npx --package=agent-virtual-office office', 'npm i -g agent-virtual-office', 'npx agent-virtual-office',
  ])('the guard catches %s', line => expect(BARE.test(line)).toBe(true))

  it('the guard allows the GitHub form', () => {
    expect(BARE.test('npx github:KbWen/agent-virtual-office setup')).toBe(false)
    expect(BARE.test('npx --package=github:KbWen/agent-virtual-office office')).toBe(false)
  })

  it('never names the bare npm package in src/, bin/, public/ or server.mjs', () => {
    const offenders = ['src', 'bin', 'public'].flatMap(walk).concat('server.mjs')
      .filter(file => /\.(m?[jt]sx?|cjs|json|html|md|txt|webmanifest|sh|ps1)$/.test(file))
      .flatMap(file => read(file).split('\n')
        .map((line, i) => (BARE.test(line) ? `${file}:${i + 1}: ${line.trim()}` : null)).filter(Boolean))
    expect(offenders).toEqual([])
  })

  it('the first-run hint names the GitHub install in both locales and the fallback', () => {
    const command = 'npx github:KbWen/agent-virtual-office setup'
    expect(JSON.parse(read('src/locales/en.json')).hint.noConnectionCommand).toBe(`Run: ${command}`)
    expect(JSON.parse(read('src/locales/zh-TW.json')).hint.noConnectionCommand).toBe(`執行: ${command}`)
    expect(read('src/components/PixelOffice.jsx')).toContain(`'hint.noConnectionCommand', '${command}'`)
  })
})

describe('serve without a bundle', () => {
  function serveWithoutDist(args) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-serve-pkg-'))
    try {
      fs.mkdirSync(path.join(root, 'bin'))
      fs.copyFileSync(path.resolve('bin/cli.js'), path.join(root, 'bin', 'cli.js'))
      fs.writeFileSync(path.join(root, 'server.mjs'), '')
      return spawnSync(process.execPath, [path.join(root, 'bin', 'cli.js'), ...args], {
        cwd: root, env: { ...process.env, HOME: root, USERPROFILE: root }, encoding: 'utf8', timeout: 30_000,
      })
    } finally { fs.rmSync(root, { recursive: true, force: true }) }
  }

  it('says to build in a clone and run server.mjs', () => {
    const result = serveWithoutDist(['serve'])
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('clone')
    expect(result.stderr).toContain('npm run build')
    expect(result.stderr).toContain('node server.mjs')
  })

  it('does not advertise serve from the GitHub install', () => {
    const help = serveWithoutDist(['--help']).stdout
    expect(help).not.toContain('npx github:KbWen/agent-virtual-office serve')
    expect(help).toContain('node server.mjs')
    for (const file of ['server.mjs', 'README.md', 'README.zh-TW.md', 'docs/INTEGRATIONS.md']) {
      expect(read(file), file).not.toContain('npx github:KbWen/agent-virtual-office serve')
    }
    expect(read('server.mjs')).toContain('clone')
  })
})

describe('README update note', () => {
  it.each([['README.md', '**Updating'], ['README.zh-TW.md', '**更新']])('%s says to re-run setup and check the version', (file, heading) => {
    const note = read(file).split('\n\n').find(block => block.startsWith(heading)) ?? ''
    expect(note).toContain('npx github:KbWen/agent-virtual-office setup')
    expect(note).toContain('--version')
    expect(read(file)).not.toContain('1.6.14')
  })

  it('README.zh-TW has the Antigravity and Gemini CLI section', () => {
    const zh = read('README.zh-TW.md')
    expect(zh).toMatch(/^### Antigravity 與 Gemini CLI/m)
    expect(zh).toContain('- **Antigravity 桌面版**')
    for (const token of ['OFFICE_ANTIGRAVITY_MODE=off', 'OFFICE_ANTIGRAVITY_ROOT', 'uninstall --platform gemini']) {
      expect(zh).toContain(token)
    }
  })
})
