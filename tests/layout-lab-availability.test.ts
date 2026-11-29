import { describe, expect, it } from 'vitest'
import type { GraphLayoutPreviewStatus } from '@graphspotlight/engine'
import { labAvailability } from '../examples/vanilla/layout-lab/src/availability.js'
import {
  labProfileIds,
  labProfiles,
  matchLabProfile
} from '../examples/vanilla/layout-lab/src/profiles.js'

const statuses: (GraphLayoutPreviewStatus | undefined)[] = [
  undefined,
  'computing',
  'preview',
  'applying',
  'applied',
  'discarded',
  'stale',
  'error',
  'restored'
]

describe('layout lab availability', () => {
  it('keeps the original disabled rules and gives every disabled action a reason', () => {
    for (const status of statuses)
      for (const loaded of [false, true])
        for (const loading of [false, true]) {
          const reasons = labAvailability({ status, loaded, loading })
          const disabled = Object.fromEntries(
            Object.entries(reasons).map(([key, reason]) => [
              key,
              reason !== null
            ])
          )
          expect(disabled).toEqual({
            apply: status !== 'preview',
            discard: status !== 'computing' && status !== 'preview',
            load: loaded || loading,
            reset: loading,
            preview: loading || status === 'computing' || status === 'applying'
          })
          for (const reason of Object.values(reasons))
            if (reason !== null) expect(reason.length).toBeGreaterThan(10)
        }
  })

  it('names the next step for the common blocked states', () => {
    expect(
      labAvailability({ status: undefined, loaded: false, loading: false })
        .apply
    ).toBe('Run Compare and preview first.')
    expect(
      labAvailability({ status: 'computing', loaded: false, loading: false })
        .preview
    ).toContain('Discard cancels it')
    expect(
      labAvailability({ status: undefined, loaded: true, loading: false }).load
    ).toContain('Reset fixture')
  })
})

describe('layout lab goal profiles', () => {
  it('explains requirements, trade-offs and unsupported constraints for every goal', () => {
    for (const id of labProfileIds) {
      const profile = labProfiles[id]
      expect(profile.requires).not.toBe('')
      expect(profile.tradeOff).not.toBe('')
      expect(profile.unsupported).not.toBe('')
    }
    expect(labProfiles.groups.preset).toBeUndefined()
    expect(labProfiles.directed.unsupported).toContain('does not compute ranks')
  })

  it('recognizes a preset from the controls and falls back to custom', () => {
    const stable = labProfiles.stable.preset!
    expect(matchLabProfile(stable, 'custom')).toBe('stable')
    expect(matchLabProfile({ ...stable, spacing: 105 }, 'stable')).toBe(
      'custom'
    )
    expect(matchLabProfile(labProfiles.neighborhood.preset!, 'groups')).toBe(
      'neighborhood'
    )
  })
})
