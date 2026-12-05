import { describe, expect, it } from 'vitest'
import { nearestInDirection } from '../apps/storybook/src/recipes/spatial-node-navigation'

const hub = { id: 'hub', x: 0, y: 0 }
const a = { id: 'a', x: 8, y: -2 }
const b = { id: 'b', x: 8, y: 2 }

describe('spatial node navigation recipe', () => {
  it('chooses the nearest center in the sector and never wraps at the edge', () => {
    const above = { id: 'index', x: 1, y: -4 }
    const behind = { id: 'intake', x: -1, y: 0 }
    const far = { id: 'far', x: 15, y: 0 }
    const candidates = [far, above, behind, hub, a]
    expect(nearestInDirection(hub, candidates, 'right')).toBe(a)
    expect(nearestInDirection(hub, candidates, 'up')).toBe(above)
    expect(nearestInDirection(hub, candidates, 'left')).toBe(behind)
    expect(nearestInDirection(hub, candidates, 'down')).toBeUndefined()
    expect(nearestInDirection(hub, [], 'right')).toBeUndefined()
  })

  it('resolves equal distances by alignment then stable ID, including after reordering', () => {
    expect(nearestInDirection(hub, [b, a], 'right')).toBe(a)
    expect(nearestInDirection(hub, [a, b], 'right')).toBe(a)
    const aligned = { id: 'z', x: 5, y: 0 }
    expect(
      nearestInDirection(hub, [{ id: 'a', x: 4, y: 3 }, aligned], 'right')
    ).toBe(aligned)
    expect(nearestInDirection(hub, [b], 'right')).toBe(b)
  })
})
