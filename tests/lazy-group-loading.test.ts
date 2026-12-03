import { groupViewNodeId } from '@graphspotlight/engine'
import type { RawGraph } from '@graphspotlight/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLazyGroupRecipe } from '../apps/storybook/src/recipes/lazy-group-loading'

const members = (id: string): RawGraph => ({
  nodes: [{ id }],
  edges: [{ id: `billing-${id}`, source: 'billing-api', target: id }]
})

function controlledTransport() {
  const requests: {
    signal: AbortSignal
    resolve: (graph: RawGraph) => void
    reject: (error: Error) => void
  }[] = []
  const recipe = createLazyGroupRecipe(
    ({ signal }) =>
      new Promise((resolve, reject) =>
        requests.push({ signal, resolve, reject })
      ),
    () => {}
  )
  return { ...recipe, requests }
}

const drain = () => new Promise<void>((resolve) => setImmediate(resolve))

describe('lazy group host recipe', () => {
  let recipe: ReturnType<typeof controlledTransport>
  beforeEach(() => {
    recipe = controlledTransport()
  })
  afterEach(() => {
    recipe.dispose()
    vi.useRealTimers()
  })

  it('shares an active opening and places source members around the existing context', async () => {
    const initial = recipe.read()
    expect(initial.visibleNodes).toContain(groupViewNodeId('billing'))
    expect(initial.sourceNodes.map(({ id }) => id)).not.toContain(
      groupViewNodeId('billing')
    )
    const opening = recipe.open()
    expect(recipe.open()).toBe(opening)
    await drain()
    expect(recipe.open()).toBe(opening)
    expect(recipe.requests).toHaveLength(1)
    expect(recipe.read()).toMatchObject({ phase: 'loading', requests: 1 })

    recipe.engine.setViewport({ center: { x: 35, y: 20 }, zoom: 1.1 })
    const camera = recipe.read().camera
    recipe.requests[0]!.resolve(members('worker'))
    await opening

    const opened = recipe.read()
    expect(opened).toMatchObject({
      phase: 'opened',
      camera,
      focusedNodeId: 'gateway'
    })
    expect(opened.sourceNodes).toEqual(
      expect.arrayContaining(initial.sourceNodes)
    )
    expect(opened.sourceEdges).toContain('billing-worker')
    expect(opened.visibleNodes).toContain('worker')
    expect(opened.visibleNodes).not.toContain(groupViewNodeId('billing'))
    expect(opened.groups).toEqual([
      {
        id: 'billing',
        collapsed: false,
        sourceNodeKeys: ['billing-api', 'worker']
      }
    ])
    const position = recipe.engine.store.getNode('worker')!.position!
    expect(position.x).toBeGreaterThanOrEqual(-15)
    expect(position.x).toBeLessThanOrEqual(175)
    expect(position.y).toBeGreaterThanOrEqual(-125)
    expect(position.y).toBeLessThanOrEqual(80)

    recipe.collapse()
    expect(recipe.read().visibleNodes).toContain(groupViewNodeId('billing'))
    await recipe.open()
    expect(recipe.read()).toEqual(opened)
    expect(recipe.requests).toHaveLength(1)
  })

  it('aborts on collapse and discards an older response while a new request is pending', async () => {
    const first = recipe.open()
    await drain()
    const [old] = recipe.requests
    recipe.collapse()
    expect(old!.signal.aborted).toBe(true)
    await first
    expect(recipe.read().phase).toBe('collapsed')

    const latest = recipe.open()
    await drain()
    const pending = recipe.read()
    old!.resolve(members('stale'))
    await drain()
    expect(recipe.read()).toEqual(pending)
    expect(recipe.engine.store.getNode('stale')).toBeUndefined()
    recipe.requests[1]!.resolve(members('current'))
    await latest
    expect(recipe.read()).toMatchObject({ phase: 'opened', requests: 2 })
    expect(recipe.read().visibleNodes).toContain('current')
  })

  it('removes the group and rejects a late response even when transport ignores abort', async () => {
    const initial = recipe.read()
    const opening = recipe.open()
    await drain()
    const [request] = recipe.requests
    recipe.remove()
    expect(request!.signal.aborted).toBe(true)
    await opening
    const removed = recipe.read()
    expect(removed).toMatchObject({
      phase: 'removed',
      camera: initial.camera,
      sourceNodes: initial.sourceNodes.filter(({ id }) => id !== 'billing-api'),
      sourceEdges: ['gateway-reports'],
      visibleNodes: ['gateway', 'reports']
    })
    expect(removed.groups ?? []).toEqual([])
    request!.resolve(members('stale'))
    await drain()
    await recipe.open()
    expect(recipe.read()).toEqual(removed)
    expect(recipe.requests).toHaveLength(1)
  })

  it('keeps cancellation, transport failure and an empty response retryable', async () => {
    const initial = recipe.read()
    let opening = recipe.open()
    await drain()
    recipe.cancel()
    expect(recipe.requests[0]!.signal.aborted).toBe(true)
    recipe.requests[0]!.reject(new Error('aborted transport'))
    await opening
    expect(recipe.read()).toMatchObject({ phase: 'cancelled', detail: '' })

    opening = recipe.open()
    await drain()
    recipe.requests[1]!.reject(new Error('offline'))
    await opening
    expect(recipe.read()).toMatchObject({ phase: 'error', detail: 'offline' })

    opening = recipe.open()
    await drain()
    recipe.requests[2]!.resolve({ nodes: [] })
    await opening
    expect(recipe.read()).toEqual({ ...initial, phase: 'empty', requests: 3 })

    opening = recipe.open()
    await drain()
    recipe.requests[3]!.resolve(members('worker'))
    await opening
    expect(recipe.read()).toMatchObject({
      phase: 'opened',
      focusedNodeId: 'gateway',
      requests: 4
    })
  })

  it('cancels queued placement and places cached data when the group reopens', async () => {
    vi.useFakeTimers()
    const opening = recipe.open()
    await vi.advanceTimersByTimeAsync(0)
    recipe.requests[0]!.resolve(members('worker'))
    await vi.advanceTimersByTimeAsync(0)
    expect(recipe.engine.store.getNode('worker')).toMatchObject({
      id: 'worker',
      position: null
    })

    recipe.collapse()
    await vi.runAllTimersAsync()
    await opening
    expect(recipe.read().phase).toBe('collapsed')
    expect(recipe.engine.store.getNode('worker')?.position).toBeNull()

    const reopening = recipe.open()
    await vi.runAllTimersAsync()
    await reopening
    expect(recipe.read()).toMatchObject({ phase: 'opened', requests: 1 })
    expect(recipe.engine.store.getNode('worker')?.position).not.toBeNull()
  })

  it.each(['separate changes', 'one batch'])(
    'reloads after the original root is replaced in %s during placement',
    async (mode) => {
      vi.useFakeTimers()
      const opening = recipe.open()
      await vi.advanceTimersByTimeAsync(0)
      recipe.requests[0]!.resolve(members('worker'))
      await vi.advanceTimersByTimeAsync(0)
      const { store } = recipe.engine
      expect(store.getEdge('billing-worker')).toBeDefined()
      expect(store.getNode('worker')?.position).toBeNull()

      const replacement = {
        id: 'billing-api',
        label: 'Replacement billing API',
        position: { x: 40, y: -45 }
      }
      if (mode === 'one batch') {
        store.applyBatch([
          { type: 'remove-node', id: 'billing-api' },
          { type: 'add-node', node: replacement }
        ])
      } else {
        store.removeNode('billing-api')
        store.addNode(replacement)
      }
      await vi.runAllTimersAsync()
      await opening
      expect(store.getEdge('billing-worker')).toBeUndefined()
      expect(store.getNode('worker')?.position).toBeNull()

      const retry = recipe.open()
      await vi.advanceTimersByTimeAsync(0)
      expect(recipe.requests).toHaveLength(2)
      expect(recipe.read().groups).toEqual([
        { id: 'billing', collapsed: true, sourceNodeKeys: ['billing-api'] }
      ])
      recipe.requests[1]!.resolve(members('worker'))
      await vi.runAllTimersAsync()
      await retry
      expect(recipe.read()).toMatchObject({
        phase: 'opened',
        groups: [
          {
            id: 'billing',
            collapsed: false,
            sourceNodeKeys: expect.arrayContaining(['billing-api', 'worker'])
          }
        ]
      })
      expect(store.getEdge('billing-worker')).toMatchObject({
        source: 'billing-api',
        target: 'worker'
      })
      expect(store.getNode('worker')?.position).not.toBeNull()
    }
  )

  it('uses the canonical IDs of both unchanged and updated reply members', async () => {
    const opening = recipe.open()
    await drain()
    const position = { x: 110, y: -70 }
    const { store } = recipe.engine
    store.addNode({ id: 71, position })
    store.addNode({ id: 72, label: 'Old name' })
    recipe.requests[0]!.resolve({
      nodes: [{ id: '71' }, { id: '72', label: 'New name' }],
      edges: [{ id: 'billing-71', source: 'billing-api', target: '71' }]
    })
    await opening

    expect(store.getEdge('billing-71')).toBeDefined()
    expect(recipe.read()).toMatchObject({ phase: 'opened', requests: 1 })
    expect(
      recipe.engine.getViewConfiguration().grouping?.groups[0]?.nodeIds
    ).toEqual(['billing-api', 71, 72])
    expect(store.getNode(71)?.position).toEqual(position)
    expect(store.getNode(72)).toMatchObject({
      id: 72,
      label: 'New name',
      position: { x: expect.any(Number), y: expect.any(Number) }
    })
  })

  it('does not place a reply whose edge was removed just after reconciliation', async () => {
    const { store } = recipe.engine
    const stop = store.on('graph:batch-applied', ({ affectedEdgeIds }) => {
      if (!affectedEdgeIds.includes('billing-worker')) return
      stop()
      queueMicrotask(() => store.removeEdge('billing-worker'))
    })
    const opening = recipe.open()
    await drain()
    recipe.requests[0]!.resolve(members('worker'))
    await opening

    expect(recipe.read()).toMatchObject({
      phase: 'cancelled',
      groups: [
        { id: 'billing', collapsed: true, sourceNodeKeys: ['billing-api'] }
      ]
    })
    expect(store.getNode('worker')?.position).toBeNull()
  })

  function addOpsGroup() {
    const result = recipe.engine.setViewGroups({
      groups: [
        {
          id: 'billing',
          label: 'Host billing',
          nodeIds: ['billing-api'],
          attributes: { owner: 'Finance' }
        },
        {
          id: 'ops',
          label: 'Operations',
          nodeIds: ['reports'],
          attributes: { owner: 'Platform' }
        }
      ],
      collapsedGroupIds: ['ops', 'billing'],
      edgeTypeAttribute: 'kind'
    })
    expect(result.ok).toBe(true)
    return recipe.engine.getViewConfiguration().grouping!
  }

  it('updates the latest Billing definition and preserves unrelated collapsed groups when a reply arrives', async () => {
    const opening = recipe.open()
    await drain()
    const grouping = addOpsGroup()
    recipe.requests[0]!.resolve(members('worker'))
    await opening

    expect(recipe.engine.getViewConfiguration().grouping).toEqual({
      ...grouping,
      groups: [
        { ...grouping.groups[0], nodeIds: ['billing-api', 'worker'] },
        grouping.groups[1]
      ],
      collapsedGroupIds: ['ops']
    })
    expect(recipe.read().visibleNodes).toContain(groupViewNodeId('ops'))
  })

  it('removes only Billing and its source members during a load', async () => {
    const grouping = addOpsGroup()
    const opening = recipe.open()
    await drain()
    recipe.remove()
    await opening

    expect(recipe.requests[0]!.signal.aborted).toBe(true)
    expect(recipe.engine.getViewConfiguration().grouping).toEqual({
      ...grouping,
      groups: [grouping.groups[1]],
      collapsedGroupIds: ['ops']
    })
    expect(recipe.read().visibleNodes).toContain(groupViewNodeId('ops'))
    recipe.requests[0]!.resolve(members('stale'))
    await drain()
    expect(recipe.read()).toMatchObject({
      phase: 'removed',
      sourceNodes: [{ id: 'gateway' }, { id: 'reports' }],
      sourceEdges: ['gateway-reports']
    })
  })
})
