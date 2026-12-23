import { describe, it, expect } from 'vitest'
import { DESK_INKS, SCENE, RULES, contrastRatio } from '../src/systems/officePalette.js'

// AC-26 (proposed): desk names are readable on the warm-oak floor.
describe('desk name inks', () => {
  it.each(['pm', 'arch', 'qa', 'res', 'dev', 'ops', 'designer'])('%s', (id) => {
    expect(contrastRatio(DESK_INKS[id], SCENE.floors.mainOffice)).toBeGreaterThanOrEqual(RULES.minTextContrast)
  })
})
