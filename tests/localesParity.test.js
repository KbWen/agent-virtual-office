import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import en from '../src/locales/en.json'
import zhTW from '../src/locales/zh-TW.json'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

// Every leaf key (an array is a leaf) mapped to its value.
function leaves(node, prefix = '', out = new Map()) {
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (isObject(value)) leaves(value, path, out)
    else out.set(path, value)
  }
  return out
}

const placeholders = (v) => [...new Set([].concat(v).join('\n').match(/\{\w+\}/g) || [])].sort()

function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name)
    if (e.isDirectory()) return sources(path)
    return /\.(js|jsx|mjs)$/.test(e.name) && !/\.test\./.test(e.name) ? [path] : []
  })
}

const EN = leaves(en)
const ZH = leaves(zhTW)

describe('locale parity (en / zh-TW)', () => {
  it('has the same leaf keys in both directions', () => {
    expect([...EN.keys()].filter((k) => !ZH.has(k))).toEqual([])
    expect([...ZH.keys()].filter((k) => !EN.has(k))).toEqual([])
  })

  it('keeps types, non-empty values and {placeholders} the same', () => {
    const bad = []
    for (const [key, a] of EN) {
      if (!ZH.has(key)) continue
      const b = ZH.get(key)
      if (Array.isArray(a) !== Array.isArray(b) || typeof a !== typeof b) bad.push(`${key}: type`)
      else if (Array.isArray(a) && (!a.length || !b.length)) bad.push(`${key}: empty array`)
      if (placeholders(a).join() !== placeholders(b).join()) bad.push(`${key}: ${placeholders(a)} vs ${placeholders(b)}`)
    }
    expect(bad).toEqual([])
  })

  it("defines every t('…') key written literally in src", () => {
    const missing = new Set()
    for (const file of sources(join(__dirname, '..', 'src'))) {
      // t(…), and translate(…), its name where it is passed in as a parameter.
      for (const [, , key] of readFileSync(file, 'utf8').matchAll(/(?<![\w.$])(?:t|translate)\(\s*(['"])([\w.-]+)\1\s*[,)]/g)) {
        for (const [name, locale] of [['en', en], ['zh-TW', zhTW]]) {
          if (key.split('.').reduce((v, k) => v?.[k], locale) === undefined) missing.add(`${name}: ${key}`)
        }
      }
    }
    expect([...missing].sort()).toEqual([])
  })
})
