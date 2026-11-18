import { describe, it, expect } from 'vitest'
import {
  providerStyle,
  publicRecipe,
  resourceMessage
} from '../spikes/geo-maplibre/provider/src/provider'

describe('app-owned provider recipe', () => {
  it('keeps resource ownership explicit and returns detached fresh styles', () => {
    const assets = {
      tiles: '/tenant/tiles/{z}/{x}/{y}.png?private=canary',
      glyphs: '/tenant/glyphs/{fontstack}/{range}.pbf',
      sprite: '/tenant/sprite',
      attribution: 'App dataset attribution'
    }
    const style = providerStyle(assets)
    expect(style.glyphs).toBe(assets.glyphs)
    expect(style.sprite).toBe(assets.sprite)
    expect(style.sources.basemap).toMatchObject({
      tiles: [assets.tiles],
      attribution: assets.attribution
    })
    expect(providerStyle(assets)).not.toBe(style)
    expect(publicRecipe).not.toMatch(/canary|\/tenant\/|private=/)
  })
  it('uses fixed public messages without provider error URLs', () => {
    for (const status of ['loading', 'ready', 'partial', 'offline'] as const)
      expect(resourceMessage(status)).not.toMatch(/https?:|token|canary/)
    expect(resourceMessage('partial')).toContain('Retry')
    expect(resourceMessage('offline')).toContain('topology')
  })
})
