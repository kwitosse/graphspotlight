import { describe, expect, it } from 'vitest'
import { createRelayBridgeInspector } from '../apps/storybook/src/recipes/hidden-relay-bridges'

describe('print-room relay bridges', () => {
  it('coexists with a direct original and resolves one directed shortest witness to typed source IDs', () => {
    const inspector = createRelayBridgeInspector()
    try {
      const source = inspector.source()
      const baseline = inspector.read()
      expect(baseline.bridges).toHaveLength(0)
      expect(baseline.originals).toHaveLength(10)
      const filtered = inspector.hideRelays()
      expect(filtered.visibleNodes.map((node) => node.id)).toEqual([
        'desk',
        'print',
        'bind',
        'shelf'
      ])
      expect(filtered.originals).toEqual([
        { id: 'direct-proof', source: 'desk', target: 'print', directed: true },
        { id: 'shelf-link', source: 'bind', target: 'shelf', directed: false }
      ])
      expect(filtered.bridges.map((b) => [b.source, b.target])).toEqual([
        ['desk', 'bind'],
        ['desk', 'print']
      ])
      const proof = filtered.bridges[1]
      expect(proof.nodes).toEqual(['desk', 7, 'print'])
      expect(proof.steps).toEqual([
        { id: 10, source: 'desk', target: 7 },
        { id: 'west-print', source: 7, target: 'print' }
      ])
      expect(filtered.report).toMatchObject({
        complete: true,
        policy: 'one-shortest-path',
        maxHops: 3
      })
      expect(source.edges.find((edge) => edge.id === proof.id)).toBeUndefined()
      expect(inspector.reset()).toEqual(baseline)
      expect(inspector.source()).toEqual(source)
    } finally {
      inspector.destroy()
    }
  })

  it('restores only the displayed intermediates and refuses a stale witness with the same virtual ID', () => {
    const inspector = createRelayBridgeInspector()
    try {
      const old = inspector
        .hideRelays()
        .bridges.find((edge) => edge.target === 'print')!
      const partial = inspector.reveal(old)
      expect(partial.hidden).toEqual([8])
      expect(partial.originals.map((e) => e.id)).toEqual(
        expect.arrayContaining([10, 'west-print', 'backup'])
      )
      const alternate = partial.bridges.find((edge) => edge.target === 'print')!
      expect(alternate.id).toBe(old.id)
      expect(alternate.nodes).toEqual(['desk', 8, 'print'])
      expect(alternate.steps.map((step) => step.id)).toEqual([
        'east-in',
        'east-print'
      ])
      expect(inspector.reveal(old)).toEqual(partial)
      expect(inspector.reveal(alternate).bridges).toEqual([])
      expect(inspector.read().originals).toHaveLength(10)
    } finally {
      inspector.destroy()
    }
  })

  it('reports incomplete coverage when capped and restores both results despite a relay cycle and parallel inputs', () => {
    const inspector = createRelayBridgeInspector()
    try {
      const complete = inspector.hideRelays()
      const capped = inspector.limit(true)
      expect(capped.bridges).toEqual(complete.bridges.slice(0, 1))
      expect(capped.report).toMatchObject({
        complete: false,
        limitedBy: ['outputs'],
        outputEdges: 1
      })
      expect(inspector.limit(false)).toEqual(complete)
      expect(inspector.reset().limited).toBe(false)
    } finally {
      inspector.destroy()
    }
  })
})
