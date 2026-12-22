import { describe, expect, it } from 'vitest'
import { agentKeyAction } from '../src/components/AgentCharacter.jsx'

describe('agentKeyAction: keyboard on a focused agent', () => {
  it('maps Enter to click and Space to poke on a fresh press', () => {
    expect(agentKeyAction({ key: 'Enter', repeat: false })).toBe('click')
    expect(agentKeyAction({ key: ' ', repeat: false })).toBe('poke')
    expect(agentKeyAction({ key: ' ' })).toBe('poke')
  })

  it('swallows auto-repeat so a held key neither re-pokes nor re-toggles the inspector', () => {
    expect(agentKeyAction({ key: ' ', repeat: true })).toBe('ignore')
    expect(agentKeyAction({ key: 'Enter', repeat: true })).toBe('ignore')
  })

  it('leaves every other key alone, repeated or not', () => {
    for (const key of ['Tab', 'Escape', 'a', 'ArrowDown', 'Spacebar']) {
      expect(agentKeyAction({ key, repeat: false })).toBeNull()
      expect(agentKeyAction({ key, repeat: true })).toBeNull()
    }
  })
})
