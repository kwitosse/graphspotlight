import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import { network } from '../examples/vanilla/hop-rings/src/network.js'
import { createHopView } from '../examples/vanilla/hop-rings/src/recipe.js'

const snapshot = createGraphStore(network).snapshot()

describe('hop rings recipe', () => {
  it('uses the same directed hop distances for the rings and selected routes', () => {
    const view = createHopView(snapshot, 'gateway')
    expect(
      view.component.rings.map(({ distance, nodeKeys }) => [distance, nodeKeys])
    ).toEqual([
      [0, ['gateway']],
      [1, ['catalog', 'payments']],
      [2, ['dispatch', 'ledger']],
      [3, ['warehouse']],
      [null, ['audit']]
    ])

    for (const ring of view.component.rings) {
      for (const id of ring.nodeKeys) {
        expect(view.pathTo(id)?.edgeIds.length ?? null).toBe(ring.distance)
      }
    }
    expect(view.pathTo('warehouse')).toEqual({
      nodeIds: ['gateway', 'catalog', 'dispatch', 'warehouse'],
      edgeIds: ['catalog-primary', 'dispatch-request', 'stock-request']
    })
  })

  it('reroots the rings and preserves the direction of the original links', () => {
    const view = createHopView(snapshot, 'audit')
    expect(view.component.rootKey).toBe('audit')
    expect(view.pathTo('warehouse')).toEqual({
      nodeIds: ['audit', 'warehouse'],
      edgeIds: ['audit-check']
    })
    expect(view.pathTo('audit')).toEqual({ nodeIds: ['audit'], edgeIds: [] })
    expect(view.pathTo('gateway')).toBeNull()
    expect(view.component.rings.at(-1)).toMatchObject({
      unreachable: true,
      nodeKeys: ['catalog', 'dispatch', 'gateway', 'ledger', 'payments']
    })
  })
})
