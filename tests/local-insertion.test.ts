import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  createGraphStore,
  type GraphSnapshot,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  applyMeasuredNoOverlap,
  createLocalInsertionLayout,
  IncrementalLayout,
  LocalInsertionFailure,
  type LocalInsertionLayout,
  type LocalInsertionOptions,
  type LayoutGeometrySnapshot,
  type LayoutResult
} from '@graphspotlight/layouts'
import * as measuredHelpers from '../packages/layouts/src/no-overlap.js'

const cleanups: Array<() => void> = []
beforeEach(() => vi.useFakeTimers())
afterEach(async () => {
  cleanups
    .splice(0)
    .reverse()
    .forEach((cleanup) => cleanup())
  await vi.runAllTimersAsync()
  expect(vi.getTimerCount()).toBe(0)
  vi.useRealTimers()
  vi.restoreAllMocks()
})
function setup(
  graph: RawGraph,
  options: LocalInsertionOptions,
  boxes: Record<
    string,
    {
      width?: number
      height?: number
      padding?: Partial<LayoutGeometrySnapshot['nodes'][number]['padding']>
    }
  > = {}
) {
  const store = createGraphStore(graph),
    source = store.snapshot(),
    geometry: LayoutGeometrySnapshot = {
      units: 'world',
      provenance: {
        graphVersion: source.version,
        styleRevision: 4,
        metricsRevision: 8
      },
      nodes: source.nodes.map((node) => ({
        id: node.id,
        key: node.key,
        size: {
          width: boxes[node.key]?.width ?? 20,
          height: boxes[node.key]?.height ?? 20
        },
        padding: {
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          ...boxes[node.key]?.padding
        }
      })),
      labels: []
    },
    layout = createLocalInsertionLayout({ iterations: 1, ...options })
  cleanups.push(() => layout.dispose())
  return { store, source, geometry, layout }
}
async function run(
  layout: LocalInsertionLayout,
  source: GraphSnapshot,
  geometry: LayoutGeometrySnapshot
) {
  const pending = layout.run(source, { geometry })
  void pending.catch(() => undefined)
  await vi.runAllTimersAsync()
  return pending
}
/** Independent brute force, deliberately no production sweep/overlap helpers. */
function verify(
  source: GraphSnapshot,
  result: LayoutResult,
  geometry: LayoutGeometrySnapshot,
  added: readonly string[]
) {
  const patch = new Map(
      result.positions.map((node) => [node.key, node.position])
    ),
    addedSet = new Set(added)
  const nodes = source.nodes.map((node) => {
    const position = patch.get(node.key) ?? node.position!,
      box = geometry.nodes.find((body) => body.key === node.key)!
    return {
      key: node.key,
      changed: addedSet.has(node.key) || patch.has(node.key),
      left: position.x - box.size.width / 2 - box.padding.left,
      right: position.x + box.size.width / 2 + box.padding.right,
      top: position.y - box.size.height / 2 - box.padding.top,
      bottom: position.y + box.size.height / 2 + box.padding.bottom
    }
  })
  for (let a = 0; a < nodes.length; a++)
    for (let b = a + 1; b < nodes.length; b++) {
      const x = nodes[a],
        y = nodes[b]
      if (
        (!x.changed && !y.changed) ||
        x.right <= x.left ||
        x.bottom <= x.top ||
        y.right <= y.left ||
        y.bottom <= y.top
      )
        continue
      expect(
        x.left < y.right &&
          x.right > y.left &&
          x.top < y.bottom &&
          x.bottom > y.top
      ).toBe(false)
    }
  expect(result.bounds).toEqual({
    minX: Math.min(...nodes.map((node) => node.left)),
    minY: Math.min(...nodes.map((node) => node.top)),
    maxX: Math.max(...nodes.map((node) => node.right)),
    maxY: Math.max(...nodes.map((node) => node.bottom)),
    width:
      Math.max(...nodes.map((node) => node.right)) -
      Math.min(...nodes.map((node) => node.left)),
    height:
      Math.max(...nodes.map((node) => node.bottom)) -
      Math.min(...nodes.map((node) => node.top))
  })
}
const rectangle = (minX: number, minY: number, maxX: number, maxY: number) => ({
  minX,
  minY,
  maxX,
  maxY,
  width: maxX - minX,
  height: maxY - minY
})

describe('bounded measured local insertion kernel', () => {
  it('preserves fixed signed zero while preparing a mixed new component', async () => {
    vi.spyOn(IncrementalLayout.prototype, 'run').mockImplementation(
      async (snapshot, context) => ({
        positions: snapshot.nodes
          .filter((node) => node.position === null)
          .map((node) => ({
            id: node.id,
            key: node.key,
            position: { x: 0, y: 0 }
          })),
        bounds: null,
        provenance: context!.geometry!.provenance
      })
    )
    const fixture = setup(
      {
        nodes: [
          { id: 'offered', position: { x: -0, y: -0 } },
          { id: 'moving' }
        ],
        edges: [{ id: 'mixed', source: 'offered', target: 'moving' }]
      },
      { addedNodeKeys: ['offered', 'moving'] }
    )
    const result = await run(fixture.layout, fixture.source, fixture.geometry)
    expect(result.positions.map((node) => node.key)).toEqual(['moving'])
    expect(fixture.layout.getReport()).toMatchObject({
      status: 'inserted',
      authoritativeCount: 1,
      affectedVerification: 'complete'
    })
    verify(fixture.source, result, fixture.geometry, ['offered', 'moving'])
  })
  it.each([100000, 2])(
    'uses retained HTML boxes within the shared pair budget %i',
    async (pairChecks) => {
      const raw = JSON.parse(
        readFileSync(
          new URL(
            './fixtures/local-insertion-browser-boxes.json',
            import.meta.url
          ),
          'utf8'
        )
      ) as {
        graph: RawGraph
        bodies: Array<{ id: string; width: number; height: number }>
        padding: LayoutGeometrySnapshot['nodes'][number]['padding']
        region: NonNullable<LocalInsertionOptions['regions']>[number]['bounds']
        maxLocalDisplacement: number
      }
      const fixture = setup(
        raw.graph,
        {
          addedNodeKeys: ['insert-offered'],
          movableNodeKeys: ['space'],
          fixedNodeKeys: ['gateway'],
          controlledNodeKeys: ['database'],
          maxLocalDisplacement: raw.maxLocalDisplacement,
          regions: [{ nodeKeys: ['space'], bounds: raw.region }],
          limits: { pairChecks }
        },
        Object.fromEntries(
          raw.bodies.map((body) => [body.id, { ...body, padding: raw.padding }])
        )
      )
      const before = structuredClone(fixture.source),
        pending = run(fixture.layout, fixture.source, fixture.geometry)
      if (pairChecks === 2)
        await expect(pending).rejects.toMatchObject({
          report: {
            status: 'limited',
            pairChecks: 2,
            reason: 'pair-budget',
            releasedCount: 1,
            releasedNodeKeys: ['space']
          }
        })
      else {
        const result = await pending
        const legacy = applyMeasuredNoOverlap(
          fixture.source,
          {
            positions: fixture.source.nodes.map((node) => ({
              id: node.id,
              key: node.key,
              position: node.position!
            })),
            bounds: null
          },
          fixture.geometry,
          {
            fixedNodeKeys: ['gateway', 'database', 'insert-offered'],
            maxIterations: 1
          }
        )
        const legacySpace = legacy.result.positions.find(
          (node) => node.key === 'space'
        )!.position
        expect(legacySpace.x).toBe(0)
        expect(legacySpace.y).toBeLessThan(-127) // Default still chooses the minimal Y axis.
        expect(result.positions[0].position.x).toBeGreaterThan(0)
        verify(fixture.source, result, fixture.geometry, ['insert-offered'])
        expect(result.positions.map((node) => node.key)).toEqual(['space'])
        expect(
          Math.hypot(
            result.positions[0].position.x,
            result.positions[0].position.y
          )
        ).toBeLessThanOrEqual(160)
        expect(fixture.layout.getReport()).toMatchObject({
          status: 'space-created',
          releasedCount: 1,
          releasedNodeKeys: ['space'],
          movedOldKeys: ['space'],
          affectedVerification: 'complete'
        })
      }
      expect(fixture.source).toEqual(before)
    }
  )
  it('preserves negative-zero authoritative coordinates on a null component translation', async () => {
    const fixture = setup(
      { nodes: [{ id: 'offered', position: { x: -0, y: -0 } }] },
      { addedNodeKeys: ['offered'] }
    )
    expect(
      (await run(fixture.layout, fixture.source, fixture.geometry)).positions
    ).toEqual([])
    expect(fixture.layout.getReport().status).toBe('no-op')
    expect(Object.is(fixture.source.nodes[0].position!.x, -0)).toBe(true)
    expect(Object.is(fixture.source.nodes[0].position!.y, -0)).toBe(true)
  })
  it('keeps a fixed negative-zero point bitwise intact through zero-share pair arithmetic', async () => {
    const fixture = setup(
      {
        nodes: [
          { id: 'offered', position: { x: -0, y: -0 } },
          { id: 'old', position: { x: 0, y: 0 } }
        ]
      },
      {
        addedNodeKeys: ['offered'],
        movableNodeKeys: ['old'],
        maxLocalDisplacement: 40
      }
    )
    const result = await run(fixture.layout, fixture.source, fixture.geometry)
    expect(result.positions.map((node) => node.key)).toEqual(['old'])
    expect(fixture.layout.getReport()).toMatchObject({
      status: 'space-created',
      releasedCount: 1,
      releasedNodeKeys: ['old']
    })
    verify(fixture.source, result, fixture.geometry, ['offered'])
  })
  it('empty additions never launch force or repair old overlaps, while invalid geometry still rejects', async () => {
    const seed = vi.spyOn(IncrementalLayout.prototype, 'run')
    const fixture = setup(
      {
        nodes: [
          { id: 'old', position: { x: 0, y: 0 } },
          { id: 'other', position: { x: 0, y: 0 } }
        ]
      },
      { addedNodeKeys: [], movableNodeKeys: ['old'], maxLocalDisplacement: 100 }
    )
    expect(
      (await run(fixture.layout, fixture.source, fixture.geometry)).positions
    ).toEqual([])
    expect(fixture.layout.getReport()).toMatchObject({
      status: 'no-op',
      candidates: 0,
      movedOldKeys: [],
      stationaryOverlaps: 1
    })
    expect(seed).not.toHaveBeenCalled()
    await expect(
      run(fixture.layout, fixture.source, {
        ...fixture.geometry,
        provenance: { ...fixture.geometry.provenance, graphVersion: 999 }
      })
    ).rejects.toThrow('graph version')
    expect(fixture.layout.getReport().status).toBe('error')
  })
  it('uses real incremental seeds for variable rectangles, asymmetric padding and an isolated component', async () => {
    const fixture = setup(
      {
        nodes: [
          {
            id: 'held',
            position: { x: 0, y: 0 },
            label: 'Held card',
            attributes: { team: 'edge' }
          },
          { id: 'wide' },
          { id: 'tall' },
          { id: 'island' }
        ],
        edges: [
          { source: 'held', target: 'wide' },
          { source: 'wide', target: 'tall' },
          { source: 'tall', target: 'wide' },
          { source: 'wide', target: 'wide' }
        ]
      },
      { addedNodeKeys: ['wide', 'tall', 'island'] },
      {
        held: { width: 140, height: 60, padding: { right: 30, top: 8 } },
        wide: { width: 110, height: 25, padding: { left: 7, bottom: 20 } },
        tall: { width: 30, height: 120 },
        island: { width: 60, height: 40 }
      }
    )
    const before = structuredClone(fixture.source),
      geometry = structuredClone(fixture.geometry)
    const result = await run(fixture.layout, fixture.source, fixture.geometry)
    verify(fixture.source, result, fixture.geometry, ['wide', 'tall', 'island'])
    expect(result.positions.map((node) => node.key)).toEqual([
      'wide',
      'tall',
      'island'
    ])
    expect(fixture.source).toEqual(before)
    expect(fixture.geometry).toEqual(geometry)
    expect(fixture.layout.getReport()).toMatchObject({
      status: 'inserted',
      stage: 1,
      movedOldKeys: [],
      affectedVerification: 'complete',
      affectedOverlaps: 0
    })
    expect(
      fixture.layout
        .getReport()
        .components.map((component) => component.nodeCount)
    ).toEqual([2, 1])
  })
  it.each([40, 60])(
    'bounds cumulative repair from the original source anchor at displacement %i',
    async (cap) => {
      const move = vi
        .spyOn(measuredHelpers, 'separateMeasuredPair')
        .mockImplementation((first, second) => {
          const old =
            first.key === 'old' ? first : second.key === 'old' ? second : null
          if (!old) return false
          old.position.x += 12
          return true
        })
      const fixture = setup(
        {
          nodes: [
            { id: 'old', position: { x: 0, y: 0 } },
            { id: 'one', position: { x: 0, y: 0 } },
            { id: 'two', position: { x: 30, y: 0 } }
          ]
        },
        {
          addedNodeKeys: ['one', 'two'],
          movableNodeKeys: ['old'],
          maxLocalDisplacement: cap
        }
      )
      const pending = run(fixture.layout, fixture.source, fixture.geometry)
      if (cap === 40)
        await expect(pending).rejects.toMatchObject({
          report: { status: 'conflict' }
        })
      else {
        const result = await pending
        expect(result.positions[0].position).toEqual({ x: 60, y: 0 })
        verify(fixture.source, result, fixture.geometry, ['one', 'two'])
      }
      expect(move.mock.calls.length).toBeGreaterThanOrEqual(3)
      expect(fixture.layout.getReport().repairRounds).toBeGreaterThanOrEqual(2)
      expect(fixture.store.getNode('old')?.position).toEqual({ x: 0, y: 0 })
    }
  )
  it('never lets a cancelled older run replace a successful successor report', async () => {
    const fixture = setup(
      { nodes: [{ id: 'new' }] },
      { addedNodeKeys: ['new'] }
    )
    const old = fixture.layout.run(fixture.source, {
      geometry: fixture.geometry
    })
    void old.catch(() => undefined)
    const successor = fixture.layout.run(fixture.source, {
      geometry: fixture.geometry
    })
    void successor.catch(() => undefined)
    await vi.runAllTimersAsync()
    await expect(old).rejects.toMatchObject({ report: { status: 'cancelled' } })
    expect((await successor).positions).toHaveLength(1)
    expect(fixture.layout.getReport()).toMatchObject({
      status: 'inserted',
      affectedVerification: 'complete'
    })
  })
  it('translates a prepared new component jointly and deterministically', async () => {
    vi.spyOn(IncrementalLayout.prototype, 'run').mockImplementation(
      async (snapshot, context) => ({
        positions: snapshot.nodes
          .filter((node) => node.position === null)
          .map((node, index) => ({
            id: node.id,
            key: node.key,
            position: { x: index * 30, y: 0 }
          })),
        bounds: null,
        provenance: context!.geometry!.provenance
      })
    )
    const fixture = setup(
      {
        nodes: [
          { id: 'old', position: { x: 0, y: 0 } },
          { id: 'a' },
          { id: 'b' }
        ],
        edges: [{ source: 'a', target: 'b' }]
      },
      { addedNodeKeys: ['a', 'b'] }
    )
    const first = await run(fixture.layout, fixture.source, fixture.geometry),
      report = fixture.layout.getReport()
    expect(first.positions[1].position.x - first.positions[0].position.x).toBe(
      30
    )
    expect(first.positions[1].position.y - first.positions[0].position.y).toBe(
      0
    )
    expect(report.components[0].translation).toEqual({ x: 32, y: 0 })
    expect(await run(fixture.layout, fixture.source, fixture.geometry)).toEqual(
      first
    )
    expect(fixture.layout.getReport()).toEqual(report)
    verify(fixture.source, first, fixture.geometry, ['a', 'b'])
  })
  it.each([4096, 0])(
    'keeps stationary old-old conflicts separate with diagnostic budget %i',
    async (stationaryPairChecks) => {
      const fixture = setup(
        {
          nodes: [
            { id: 'a', position: { x: 0, y: 0 } },
            { id: 'b', position: { x: 0, y: 0 } },
            { id: 'new', position: { x: 200, y: 100 } }
          ]
        },
        { addedNodeKeys: ['new'], limits: { stationaryPairChecks } }
      )
      const result = await run(fixture.layout, fixture.source, fixture.geometry)
      expect(result.positions).toEqual([])
      expect(fixture.layout.getReport()).toMatchObject({
        status: 'no-op',
        affectedVerification: 'complete',
        affectedOverlaps: 0,
        stationaryOverlaps: stationaryPairChecks ? 1 : null
      })
      verify(fixture.source, result, fixture.geometry, ['new'])
    }
  )
  it('does not hide authoritative new-body collisions as old stationary conflicts', async () => {
    const fixture = setup(
      {
        nodes: [
          { id: 'old', position: { x: 0, y: 0 } },
          { id: 'new', position: { x: 0, y: 0 } }
        ]
      },
      { addedNodeKeys: ['new'] }
    )
    await expect(
      run(fixture.layout, fixture.source, fixture.geometry)
    ).rejects.toMatchObject({
      report: {
        status: 'conflict',
        reason: 'candidates-exhausted',
        authoritativeCount: 1
      }
    })
    expect(fixture.layout.getReport().blockerPairs).toEqual([['old', 'new']])
  })
  it('creates space only in the explicit release allowlist around a fixed offered new body', async () => {
    const fixture = setup(
      {
        nodes: [
          { id: 'release', position: { x: 0, y: 0 } },
          { id: 'controlled', position: { x: 500, y: -0 } },
          { id: 'new', position: { x: 0, y: 0 } }
        ]
      },
      {
        addedNodeKeys: ['new'],
        movableNodeKeys: ['release', 'controlled'],
        controlledNodeKeys: ['controlled'],
        maxLocalDisplacement: 40,
        regions: [
          {
            nodeKeys: ['release', 'new'],
            bounds: rectangle(-100, -100, 100, 100)
          }
        ]
      }
    )
    const result = await run(fixture.layout, fixture.source, fixture.geometry)
    expect(result.positions.map((node) => node.key)).toEqual(['release'])
    expect(
      Math.hypot(result.positions[0].position.x, result.positions[0].position.y)
    ).toBeLessThanOrEqual(40)
    expect(fixture.layout.getReport()).toMatchObject({
      status: 'space-created',
      stage: 2,
      movedOldKeys: ['release']
    })
    verify(fixture.source, result, fixture.geometry, ['new'])
  })
  it.each(['pin', 'controlled', 'disk', 'region'] as const)(
    'rejects a trial forbidden by %s without source mutation',
    async (kind) => {
      const fixture = setup(
        {
          nodes: [
            { id: 'old', position: { x: 0, y: 0 } },
            { id: 'new', position: { x: 0, y: 0 } }
          ]
        },
        {
          addedNodeKeys: ['new'],
          movableNodeKeys: ['old'],
          fixedNodeKeys: kind === 'pin' ? ['old'] : [],
          controlledNodeKeys: kind === 'controlled' ? ['old'] : [],
          maxLocalDisplacement: kind === 'disk' ? 19 : 100,
          regions:
            kind === 'region'
              ? [{ nodeKeys: ['old'], bounds: rectangle(-10, -10, 10, 10) }]
              : []
        }
      )
      const before = structuredClone(fixture.source)
      await expect(
        run(fixture.layout, fixture.source, fixture.geometry)
      ).rejects.toBeInstanceOf(LocalInsertionFailure)
      expect(fixture.source).toEqual(before)
      expect(fixture.layout.getReport().status).toBe('conflict')
    }
  )
  it('does not permit numeric clearance to exceed the exact displacement cap', async () => {
    const fixture = setup(
      {
        nodes: [
          { id: 'old', position: { x: 0, y: 0 } },
          { id: 'new', position: { x: 0, y: 0 } }
        ]
      },
      {
        addedNodeKeys: ['new'],
        movableNodeKeys: ['old'],
        maxLocalDisplacement: 20
      }
    )
    await expect(
      run(fixture.layout, fixture.source, fixture.geometry)
    ).rejects.toMatchObject({ report: { status: 'conflict' } })
  })
  it('rejects analytically too-small padded regions before seed work', async () => {
    const seed = vi.spyOn(IncrementalLayout.prototype, 'run')
    const fixture = setup(
      { nodes: [{ id: 'new' }] },
      {
        addedNodeKeys: ['new'],
        regions: [{ nodeKeys: ['new'], bounds: rectangle(0, 0, 20, 20) }]
      },
      { new: { width: 20, padding: { left: 1 } } }
    )
    await expect(
      run(fixture.layout, fixture.source, fixture.geometry)
    ).rejects.toMatchObject({
      report: { status: 'conflict', reason: 'region-too-small' }
    })
    expect(seed).not.toHaveBeenCalled()
  })
  it('requires complete matching measurements instead of point fallback', async () => {
    const fixture = setup(
      { nodes: [{ id: 'old', position: { x: 0, y: 0 } }, { id: 'new' }] },
      { addedNodeKeys: ['new'] }
    )
    await expect(
      run(fixture.layout, fixture.source, {
        ...fixture.geometry,
        nodes: fixture.geometry.nodes.slice(1)
      })
    ).rejects.toMatchObject({ report: { reason: 'missing-measurement' } })
    await expect(
      run(fixture.layout, fixture.source, {
        ...fixture.geometry,
        provenance: { ...fixture.geometry.provenance, graphVersion: 999 }
      })
    ).rejects.toThrow('graph version')
  })
  it('uses an independent final verifier even if candidate search misses every collision', async () => {
    vi.spyOn(measuredHelpers, 'measuredCandidatePairs').mockImplementation(
      function* () {}
    )
    const fixture = setup(
      {
        nodes: [
          { id: 'old', position: { x: 0, y: 0 } },
          { id: 'new', position: { x: 0, y: 0 } }
        ]
      },
      { addedNodeKeys: ['new'] }
    )
    await expect(
      run(fixture.layout, fixture.source, fixture.geometry)
    ).rejects.toMatchObject({
      report: {
        status: 'conflict',
        reason: 'verification-overlap',
        affectedVerification: 'complete',
        affectedOverlaps: 1
      }
    })
  })
  it('ends with unknown verification when the final pass exhausts shared work', async () => {
    const fixture = setup(
      {
        nodes: [
          { id: 'old', position: { x: 0, y: 0 } },
          { id: 'new', position: { x: 200, y: 100 } }
        ]
      },
      { addedNodeKeys: ['new'], limits: { pairChecks: 0 } }
    )
    await expect(
      run(fixture.layout, fixture.source, fixture.geometry)
    ).rejects.toMatchObject({
      report: {
        status: 'limited',
        reason: 'pair-budget',
        affectedVerification: 'unknown',
        affectedOverlaps: null
      }
    })
  })
  it('bounds candidate work and never restarts a fresh budget in stage two', async () => {
    const fixture = setup(
      {
        nodes: [
          { id: 'old', position: { x: 0, y: 0 } },
          { id: 'new', position: { x: 0, y: 0 } }
        ]
      },
      {
        addedNodeKeys: ['new'],
        movableNodeKeys: ['old'],
        maxLocalDisplacement: 100,
        limits: { candidates: 1 }
      }
    )
    await expect(
      run(fixture.layout, fixture.source, fixture.geometry)
    ).rejects.toMatchObject({
      report: { status: 'limited', reason: 'candidate-budget', candidates: 1 }
    })
  })
  it('reports zero admitted component candidates as limited rather than a searched conflict', async () => {
    const fixture = setup(
      { nodes: [{ id: 'new', position: { x: 100, y: 100 } }] },
      { addedNodeKeys: ['new'], limits: { candidatesPerComponent: 0 } }
    )
    await expect(
      run(fixture.layout, fixture.source, fixture.geometry)
    ).rejects.toMatchObject({
      report: {
        status: 'limited',
        reason: 'component-candidate-budget',
        candidates: 0
      }
    })
  })
  it('supports zero/empty keys and zero-area measurements without rewriting source IDs', async () => {
    const fixture = setup(
      {
        nodes: [
          { id: '', position: { x: -0, y: -0 } },
          { id: 0, position: { x: 0, y: 0 } }
        ]
      },
      { addedNodeKeys: ['0'], fixedNodeKeys: [''] },
      { '0': { width: 0, height: 0 } }
    )
    const result = await run(fixture.layout, fixture.source, fixture.geometry)
    expect(result.positions).toEqual([])
    expect(fixture.layout.getReport()).toMatchObject({
      status: 'no-op',
      authoritativeCount: 1,
      affectedOverlaps: 0
    })
  })
  it('checks oversized work before copying/reading array entries', () => {
    const added = new Array<string>(257),
      read = vi.fn(() => {
        throw new Error('read')
      })
    Object.defineProperty(added, 0, { get: read })
    expect(() => createLocalInsertionLayout({ addedNodeKeys: added })).toThrow(
      LocalInsertionFailure
    )
    expect(read).not.toHaveBeenCalled()
  })
  it('cancels cooperative seed work and has no active timers after disposal', async () => {
    const fixture = setup(
      { nodes: [{ id: 'new' }] },
      { addedNodeKeys: ['new'] }
    )
    const abort = new AbortController(),
      pending = fixture.layout.run(fixture.source, {
        geometry: fixture.geometry,
        signal: abort.signal
      })
    void pending.catch(() => undefined)
    abort.abort()
    fixture.layout.dispose()
    await vi.runAllTimersAsync()
    await expect(pending).rejects.toMatchObject({
      report: { status: 'cancelled' }
    })
    const final = fixture.layout.getReport()
    expect(fixture.layout.getReport()).toBe(final)
  })
  it('failed scoped Engine insertion emits no partial position commit and preserves camera/metadata', async () => {
    const engine = createGraphEngine({
        graph: {
          nodes: [
            {
              id: 'old',
              label: 'Keep',
              data: { role: 'held' },
              attributes: { team: 'edge' },
              position: { x: 0, y: 0 }
            },
            { id: 'new', position: { x: 0, y: 0 } }
          ]
        }
      }),
      layout = createLocalInsertionLayout({
        addedNodeKeys: ['new'],
        iterations: 1
      }),
      before = structuredClone(engine.snapshot()),
      camera = engine.getViewport(),
      commits = vi.fn()
    cleanups.push(
      () => engine.destroy(),
      () => layout.dispose()
    )
    engine.on('node:positions-updated', commits)
    const job = engine.startLayout(layout, {
      measureNodes: { padding: 8 },
      fitToView: false
    })
    void job.finished.catch(() => undefined)
    await vi.runAllTimersAsync()
    await expect(job.finished).rejects.toBeInstanceOf(LocalInsertionFailure)
    expect(engine.snapshot()).toEqual(before)
    expect(engine.getViewport()).toBe(camera)
    expect(commits).not.toHaveBeenCalled()
  })
  it('publishes a successful released-old patch once through the existing Engine transaction', async () => {
    const engine = createGraphEngine({
        graph: {
          nodes: [
            {
              id: 'old',
              label: 'Keep',
              data: { role: 'held' },
              attributes: { team: 'edge' },
              position: { x: 0, y: 0 }
            },
            { id: 'new', position: { x: 0, y: 0 } }
          ]
        }
      }),
      layout = createLocalInsertionLayout({
        addedNodeKeys: ['new'],
        movableNodeKeys: ['old'],
        maxLocalDisplacement: 100,
        iterations: 1
      }),
      camera = engine.getViewport(),
      commits = vi.fn()
    cleanups.push(
      () => engine.destroy(),
      () => layout.dispose()
    )
    engine.on('node:positions-updated', commits)
    const job = engine.startLayout(layout, {
      expectedPositionRevision: engine.getPositionRevision(),
      measureNodes: { padding: 8 },
      fitToView: false
    })
    void job.finished.catch(() => undefined)
    await vi.runAllTimersAsync()
    expect((await job.finished).appliedNodeCount).toBe(1)
    expect(commits).toHaveBeenCalledTimes(1)
    expect(engine.store.getNode('new')?.position).toEqual({ x: 0, y: 0 })
    expect(engine.store.getNode('old')).toMatchObject({
      label: 'Keep',
      data: { role: 'held' },
      attributes: { team: 'edge' }
    })
    expect(engine.getViewport()).toBe(camera)
    expect(layout.getReport().status).toBe('space-created')
  })
})
