import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createStableIncrementalLayout } from '@graphspotlight/layouts'
import {
  orientationAlternatives,
  stableSequence
} from './fixtures/stable-incremental-sequence.js'

describe('stable profile sequence protocol', () => {
  it.each([false, true])(
    'reproduces shuffled cyclic/repeated batches with retained baseline=%s',
    async (retained) => {
      const ordered = await stableSequence(false, retained),
        shuffled = await stableSequence(true, retained)
      expect(shuffled).toEqual(ordered)
      for (const stage of ordered.evidence) {
        expect(stage.displacement!.max).toBeLessThanOrEqual(12)
        expect(stage.displacement!.complete).toBe(true)
        expect(stage.displacement!.violations).toBeGreaterThan(0)
        expect(stage.budgetEnded).toBe(true)
        expect(stage.cyclicOrder).toEqual([2, 'ten', ''])
        expect(stage.maxBearingChange).toBeLessThan(Math.PI / 2)
        if (retained)
          expect(stage.maxOriginalDisplacement).toBeLessThanOrEqual(12)
      }
      if (!retained)
        expect(ordered.evidence[2].maxOriginalDisplacement).toBeGreaterThan(12)
      console.log(
        'LAY03 sequence',
        JSON.stringify({
          retained,
          evidence: ordered.evidence.map((e) => ({
            max: e.displacement!.max,
            median: e.displacement!.median,
            moved: e.displacement!.violations,
            checked: e.displacement!.checked,
            maxOriginal: e.maxOriginalDisplacement,
            maxBearingRadians: e.maxBearingChange,
            cyclicOrder: e.cyclicOrder
          }))
        })
      )
    }
  )
  it.each([11, 37])(
    'matches independently shuffled insertion sequences with shuffle seed %s',
    async (seed) => {
      const baseline = await stableSequence(false, true)
      expect(await stableSequence(seed, true)).toEqual(baseline)
    }
  )
  it('compares no transform, translation-only and rigid alignment against exact anchors', () => {
    const alternatives = orientationAlternatives()
    expect(alternatives.none).toBe(0)
    expect(alternatives.translation).toBeGreaterThan(0)
    expect(alternatives.rigid).toBeGreaterThan(0)
    expect(Math.abs(alternatives.rigidAngle)).toBeGreaterThan(0)
    console.log('LAY03 orientation alternatives', JSON.stringify(alternatives))
  })
  it('requires conscious current-view reauthorization of retained coordinates after a data batch', async () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'pin', position: { x: 0, y: 0 } },
          { id: 'move', position: { x: 300, y: 0 } }
        ],
        edges: [{ source: 'pin', target: 'move' }]
      }
    })
    engine.setViewFilters([
      { id: 'visible', kind: 'node-filter', predicate: () => true }
    ])
    const before = engine.viewSnapshot(),
      positions = before.nodes.map((n) => ({
        id: n.id,
        key: n.key,
        position: n.position!
      }))
    engine.store.addNode({ id: 'new' })
    const options = {
      iterations: 8,
      movableNodeKeys: ['move', 'new'],
      maxDisplacement: 5
    }
    const stale = createStableIncrementalLayout({
      ...options,
      baseline: { positions, view: before.view }
    })
    await expect(engine.startLayout(stale).finished).rejects.toThrow(
      /baseline-view/
    )
    // Old coordinates are reused deliberately; only current view identity is reauthorized.
    const current = createStableIncrementalLayout({
      ...options,
      baseline: { positions, view: engine.viewSnapshot().view }
    })
    await engine.startLayout(current).finished
    const moved = engine.store.getNode('move')!.position!
    expect(Math.hypot(moved.x - 300, moved.y)).toBeLessThanOrEqual(5)
    stale.dispose()
    current.dispose()
    engine.destroy()
  })
})
