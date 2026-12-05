import { describe, expect, it } from 'vitest'
import {
  attemptLocalReplacement,
  createConstraintFrame,
  type ConstraintFrame
} from '../examples/vanilla/local-layout-constraints/recipe.js'

function route(frame: ConstraintFrame) {
  return frame.routes.find(({ id }) => id === 'cross-group')!
}

function assertAvoids(frame: ConstraintFrame, ids: readonly string[]) {
  const points = route(frame).points
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    expect(a.x === b.x || a.y === b.y).toBe(true)
    for (const id of ids) {
      const { data, position } = frame.snapshot.nodes.find((n) => n.id === id)!
      const x = position!.x,
        y = position!.y
      const halfWidth = data!.size.width / 2 + 8,
        halfHeight = data!.size.height / 2 + 8
      const penetrates =
        a.x === b.x
          ? Math.abs(a.x - x) < halfWidth &&
            Math.max(a.y, b.y) > y - halfHeight &&
            Math.min(a.y, b.y) < y + halfHeight
          : Math.abs(a.y - y) < halfHeight &&
            Math.max(a.x, b.x) > x - halfWidth &&
            Math.min(a.x, b.x) < x + halfWidth
      expect(penetrates, `${id}, segment ${i}`).toBe(false)
    }
  }
}

describe('combined local placement and cross-group routing fixture', () => {
  it('reuses the removed card slot and deterministically publishes a complete route set with defaults', async () => {
    const initial = await createConstraintFrame()
    const first = await attemptLocalReplacement(initial)
    const second = await attemptLocalReplacement(await createConstraintFrame())
    expect(first).toEqual(second)
    expect(first.status).toBe('applied')
    if (first.status !== 'applied') throw new Error(first.reason)
    const { frame } = first
    const before = new Map(initial.snapshot.nodes.map((n) => [n.id, n]))
    const after = new Map(frame.snapshot.nodes.map((n) => [n.id, n]))
    for (const id of ['west-terminal', 'east-terminal', 'fixed-guard'])
      expect(after.get(id)?.position).toEqual(before.get(id)?.position)
    expect(after.has('retiring')).toBe(false)
    expect(after.get('incoming')?.position).toEqual(
      before.get('retiring')?.position
    )
    expect(after.get('incoming')?.data?.group).toBe('west')
    expect(after.get('east-terminal')?.data?.group).toBe('east')
    expect(initial.routes.map(({ id }) => id)).toEqual([
      'cross-group',
      'retiring-link'
    ])
    expect(frame.routes.map(({ id }) => id)).toEqual([
      'cross-group',
      'incoming-link'
    ])
    expect(route(frame).points[0]).toEqual(after.get('west-terminal')?.position)
    expect(route(frame).points.at(-1)).toEqual(
      after.get('east-terminal')?.position
    )
    expect(route(frame).points).not.toEqual(route(initial).points)
    assertAvoids(initial, ['fixed-guard', 'retiring'])
    assertAvoids(frame, ['fixed-guard', 'incoming'])
  })

  it.each([
    ['placement-conflict', 'positions', 'region-too-small', undefined],
    ['routing-conflict', 'routing', 'no-path', 'cross-group']
  ] as const)(
    'keeps the published graph and route identities on %s',
    async (scenario, stage, reason, edgeId) => {
      const initial = await createConstraintFrame()
      const before = structuredClone(initial)
      const result = await attemptLocalReplacement(initial, scenario)
      expect(result).toEqual({
        status: 'conflict',
        frame: initial,
        stage,
        reason,
        ...(edgeId === undefined ? {} : { edgeId })
      })
      expect(result.frame).toBe(initial)
      expect(result.frame.snapshot).toBe(initial.snapshot)
      expect(result.frame.routes).toBe(initial.routes)
      expect(initial).toEqual(before)
      expect(await attemptLocalReplacement(initial)).toMatchObject({
        status: 'applied'
      })
    }
  )
})
