/**
 * installCommandForm.test.js — AVO-241 / AVO-231 / AVO-248: the npm name belongs to an unrelated
 * package, so nothing shown to a user may name it; `serve` is described as a clone-only path.
 */
import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const BARE = /\b(?:npx|bunx|pnpm\s+dlx|yarn\s+dlx|npm\s+(?:i|install|add|exec))(?:\s+-{1,2}[\w-]+)*\s+agent-virtual-office\b/
const read = file => fs.readFileSync(path.resolve(file), 'utf8')
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(dir, entry.name)
  return entry.isDirectory() ? walk(full) : [full]
})

describe('install command form', () => {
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
