// ARCH-2a: logic layers must not depend on the React component layer.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src')
const COMPONENTS = path.join(SRC, 'components') + path.sep
// Static imports, re-exports, side-effect imports, import() and require().
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"](\.[^'"]+)['"]/g

function filesUnder(dir) {
  return readdirSync(dir, { recursive: true })
    .filter((name) => /\.(m|c)?jsx?$/.test(name) && !/\.test\./.test(name))
    .map((name) => path.join(dir, name))
}

describe('layer boundaries', () => {
  it('nothing under src/systems or src/inference imports from src/components', () => {
    const offenders = []
    for (const file of [...filesUnder(path.join(SRC, 'systems')), ...filesUnder(path.join(SRC, 'inference'))]) {
      for (const [, spec] of readFileSync(file, 'utf8').matchAll(SPECIFIER)) {
        if (path.resolve(path.dirname(file), spec).startsWith(COMPONENTS)) {
          offenders.push(`${path.relative(SRC, file).replaceAll('\\', '/')} -> ${spec}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
