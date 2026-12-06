import { describe, expect, it } from 'vitest'
import {
  createPlacementGraph,
  createPreparedPlacement,
  initialAnchor
} from '../apps/storybook/src/recipes/prepared-subgraph-placement.js'

describe('prepared subgraph placement', () => {
  it('snaps the whole local kit, publishes once, and undoes or redoes one step', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    const original = store.snapshot()
    const publications: string[] = []
    store.on('graph:batch-applied', ({ batchId }) => publications.push(batchId))
    recipe.propose({ x: 7, y: -61 })

    expect(store.snapshot()).toEqual(original)
    expect(publications).toEqual([])
    expect(recipe.inspect().original).toEqual({
      nodes: ['relay-in', 'relay-out', 'relay-log'],
      edges: ['kit-transfer', 'kit-record']
    })
    expect(recipe.preview()).toMatchObject({
      state: 'ready',
      geometry: {
        anchor: initialAnchor,
        nodes: [
          { id: 'relay-in-copy', position: { x: 0, y: -64 } },
          { id: 'relay-out-copy', position: { x: 64, y: -64 } },
          { id: 'relay-log-copy', position: { x: 64, y: 0 } }
        ],
        edges: [
          {
            id: 'kit-transfer-copy',
            source: 'relay-in-copy',
            target: 'relay-out-copy'
          },
          {
            id: 'kit-record-copy',
            source: 'relay-out-copy',
            target: 'relay-log-copy'
          }
        ]
      }
    })

    expect(recipe.confirm()).toBe('placed')
    expect(recipe.confirm()).toBe('empty')
    expect(publications).toHaveLength(1)
    expect(store.getVersion()).toBe(original.version + 1)
    expect(store.getNode('relay-in')).toBeUndefined()
    for (const node of original.nodes) expect(store.getNode(node.id)).toBe(node)
    for (const edge of original.edges) expect(store.getEdge(edge.id)).toBe(edge)
    expect(store.getEdge('kit-record-copy')).toMatchObject({
      source: 'relay-out-copy',
      target: 'relay-log-copy',
      directed: true
    })
    expect(recipe.history.getState()).toMatchObject({
      undoCount: 1,
      redoCount: 0
    })
    const placed = recipe.inspect().live

    // A later unrelated host edit must survive undo and redo.
    store.updateNodePosition('archive', { x: 168, y: 80 })
    expect(recipe.history.undo().ok).toBe(true)
    expect(store.getNodes().map(({ id }) => id)).toEqual([
      'supply',
      'gate',
      'archive'
    ])
    expect(store.getEdges().map(({ id }) => id)).toEqual([
      'feed',
      'keep-record'
    ])
    expect(store.getNode('archive')?.position).toEqual({ x: 168, y: 80 })
    expect(recipe.history.undo().ok).toBe(false)
    expect(recipe.history.redo().ok).toBe(true)
    expect(recipe.inspect().live.edges).toEqual(placed.edges)
    expect(store.getNode('archive')?.position).toEqual({ x: 168, y: 80 })
    recipe.history.dispose()
  })

  it('rejects occupied, out-of-bounds, nonfinite and stale targets without consuming history', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    const before = store.snapshot()
    for (const [point, state] of [
      [{ x: -64, y: -32 }, 'occupied'],
      [{ x: 160, y: 64 }, 'outside'],
      [{ x: NaN, y: 0 }, 'invalid']
    ] as const) {
      recipe.propose(point)
      expect(recipe.preview()?.state).toBe(state)
      expect(recipe.confirm()).toBe(state)
      expect(store.snapshot()).toEqual(before)
    }
    recipe.propose(initialAnchor)
    recipe.cancel()
    expect(recipe.confirm()).toBe('empty')
    expect(store.getVersion()).toBe(before.version)

    recipe.propose(initialAnchor)
    store.updateNodePosition('gate', initialAnchor)
    expect(recipe.preview()?.state).toBe('stale')
    expect(recipe.confirm()).toBe('stale')
    expect(store.getVersion()).toBe(before.version + 1)
    expect(store.getNodes()).toHaveLength(3)
    expect(recipe.history.getState()).toMatchObject({
      undoCount: 0,
      redoCount: 0
    })
    recipe.propose(initialAnchor)
    expect(recipe.preview()?.state).toBe('occupied')
    recipe.propose({ x: 32, y: -64 })
    expect(recipe.confirm()).toBe('placed')
    recipe.history.dispose()
  })

  it('uses fresh ids for a second kit and commits the ids actually previewed', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    recipe.propose(initialAnchor)
    expect(recipe.confirm()).toBe('placed')
    recipe.propose({ x: -128, y: 0 })
    expect(recipe.preview()).toMatchObject({
      state: 'ready',
      geometry: {
        nodes: [
          { id: 'relay-in-copy-2' },
          { id: 'relay-out-copy-2' },
          { id: 'relay-log-copy-2' }
        ],
        edges: [{ id: 'kit-transfer-copy-2' }, { id: 'kit-record-copy-2' }]
      }
    })
    expect(recipe.confirm()).toBe('placed')
    expect(store.getEdge('kit-transfer-copy-2')).toMatchObject({
      source: 'relay-in-copy-2',
      target: 'relay-out-copy-2'
    })
    expect(recipe.history.getState().undoCount).toBe(2)
    recipe.history.dispose()
  })

  it('preserves an independent host move during batch publication across one undo and redo', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    const hostPosition = { x: 176, y: 84 }
    const off = store.on('graph:batch-applied', ({ batchId }) => {
      if (batchId === 'graphora-history:Place relay kit') {
        expect(store.getEdge('kit-record-copy')).toBeDefined()
        store.updateNodePosition('archive', hostPosition)
      }
    })

    recipe.propose(initialAnchor)
    expect(recipe.confirm()).toBe('placed')
    const placed = recipe.inspect().live
    const hostNode = store.getNode('archive')
    expect(hostNode?.position).toEqual(hostPosition)
    expect(recipe.history.getState().undoCount).toBe(1)
    expect(recipe.history.undo().ok).toBe(true)
    expect(store.getNode('archive')).toBe(hostNode)
    expect(store.getNodes()).toHaveLength(3)
    expect(recipe.history.undo().ok).toBe(false)
    expect(recipe.history.redo().ok).toBe(true)
    expect(recipe.inspect().live).toEqual(placed)
    expect(store.getNode('archive')).toBe(hostNode)
    expect(recipe.history.redo().ok).toBe(false)
    off()
    recipe.history.dispose()
  })

  it.each([
    ['confirm', 'individual'],
    ['confirm', 'batch'],
    ['confirm', 'nested batch'],
    ['redo', 'individual'],
    ['redo', 'batch'],
    ['redo', 'nested batch']
  ] as const)(
    'refuses undo after %s when a host %s replaces an edge with identical fields',
    (action, mode) => {
      const store = createPlacementGraph()
      const recipe = createPreparedPlacement(store)
      const edgeId = 'kit-record-copy'
      recipe.propose(initialAnchor)
      if (action === 'redo') {
        expect(recipe.confirm()).toBe('placed')
        expect(recipe.history.undo().ok).toBe(true)
      }

      const publications: number[] = []
      const replacements: NonNullable<ReturnType<typeof store.getEdge>>[] = []
      const off = store.on(
        'graph:batch-applied',
        ({ batchId, operationCount }) => {
          if (
            batchId !==
            (action === 'confirm'
              ? 'graphora-history:Place relay kit'
              : 'graphora-history:redo')
          )
            return
          publications.push(operationCount)
          expect(store.getNodes()).toHaveLength(6)
          expect(store.getEdges()).toHaveLength(4)
          const edge = store.getEdge(edgeId)!
          const copy = {
            id: edge.id,
            source: edge.source,
            target: edge.target,
            directed: edge.directed
          }
          const replaceInBatch = () =>
            store.applyBatch([
              { type: 'remove-edge', id: edgeId },
              { type: 'add-edge', edge: copy }
            ])
          if (mode === 'individual') {
            store.removeEdge(edgeId)
            store.addEdge(copy)
          } else if (mode === 'batch') {
            replaceInBatch()
          } else {
            const stop = store.on('graph:batch-applied', ({ batchId }) => {
              if (batchId === 'host:label') replaceInBatch()
            })
            store.applyBatch(
              [{ type: 'update-node-label', id: 'archive', label: 'Indexed' }],
              { id: 'host:label' }
            )
            stop()
          }
          const replacement = store.getEdge(edgeId)!
          expect(replacement).toEqual(edge)
          expect(replacement).not.toBe(edge)
          replacements.push(replacement)
        }
      )

      const version = store.getVersion()
      const result =
        action === 'confirm' ? recipe.confirm() : recipe.history.redo()
      expect(publications).toEqual([5])
      expect(replacements).toHaveLength(1)
      expect(store.getVersion()).toBe(version + (mode === 'batch' ? 2 : 3))
      const afterHost = store.snapshot()
      const undo = recipe.history.undo()
      expect(store.getEdge(edgeId)).toBe(replacements[0])
      expect(store.snapshot()).toEqual(afterHost)
      expect(undo).toMatchObject({ ok: false, reason: 'stale' })
      expect(result).toEqual(
        action === 'confirm'
          ? 'host-conflict'
          : { ok: true, warning: 'host-conflict' }
      )
      expect(recipe.history.getState()).toMatchObject({
        undoCount: 1,
        redoCount: 0
      })
      off()
      recipe.history.dispose()
    }
  )

  it.each([
    ['confirm', 'archive label'],
    ['confirm', 'feed attributes'],
    ['redo', 'archive label'],
    ['redo', 'feed attributes']
  ] as const)('keeps %s undoable after a host edit to %s', (action, edit) => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    recipe.propose(initialAnchor)
    if (action === 'redo') {
      expect(recipe.confirm()).toBe('placed')
      expect(recipe.history.undo().ok).toBe(true)
    }

    const off = store.on('graph:batch-applied', ({ batchId }) => {
      if (
        batchId !==
        (action === 'redo'
          ? 'graphora-history:redo'
          : 'graphora-history:Place relay kit')
      )
        return
      store.applyBatch(
        edit === 'archive label'
          ? [{ type: 'update-node-label', id: 'archive', label: 'Indexed' }]
          : [
              {
                type: 'update-edge-attributes',
                id: 'feed',
                attributes: { reviewed: true }
              }
            ],
        { id: 'host:edit' }
      )
    })
    const result = action === 'redo' ? recipe.history.redo() : recipe.confirm()
    off()
    expect(result).toEqual(
      action === 'redo' ? { ok: true, warning: undefined } : 'placed'
    )
    const version = store.getVersion()
    expect(recipe.history.undo().ok).toBe(true)
    expect(store.getVersion()).toBe(version + 1)
    expect(store.getNodes().map((node) => node.id)).toEqual([
      'supply',
      'gate',
      'archive'
    ])
    expect(store.getEdges().map((edge) => edge.id)).toEqual([
      'feed',
      'keep-record'
    ])
    if (edit === 'archive label')
      expect(store.getNode('archive')?.label).toBe('Indexed')
    else expect(store.getEdge('feed')?.attributes.reviewed).toBe(true)
  })

  it('refuses ownership when a mixed batch also rewrites a kit record with equal values', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    const off = store.on('graph:batch-applied', () => {
      off()
      store.applyBatch([
        { type: 'update-node-label', id: 'archive', label: 'Indexed' },
        {
          type: 'update-edge-attributes',
          id: 'kit-record-copy',
          attributes: {}
        }
      ])
    })
    recipe.propose(initialAnchor)
    expect(recipe.confirm()).toBe('host-conflict')
    const edge = store.getEdge('kit-record-copy')
    const version = store.getVersion()
    expect(recipe.history.undo()).toMatchObject({ ok: false, reason: 'stale' })
    expect(store.getVersion()).toBe(version)
    expect(store.getEdge('kit-record-copy')).toBe(edge)
  })

  it.each([false, true])(
    'accounts for direct removals with an interrupted cascade: %s',
    (interrupt) => {
      const store = createPlacementGraph()
      const recipe = createPreparedPlacement(store)
      if (interrupt)
        store.on('node:removed', () => {
          throw new Error('Host interrupted the node removal event.')
        })
      const off = store.on('graph:batch-applied', () => {
        off()
        store.removeEdge('feed')
        store.removeNode('gate') // Also removes keep-record.
      })
      recipe.propose(initialAnchor)
      expect(recipe.confirm()).toBe(interrupt ? 'host-conflict' : 'placed')
      const version = store.getVersion()
      expect(recipe.history.undo().ok).toBe(!interrupt)
      expect(store.getVersion()).toBe(interrupt ? version : version + 1)
      expect(store.getNode('gate')).toBeUndefined()
      expect(store.getEdge('feed')).toBeUndefined()
      expect(store.getEdge('keep-record')).toBeUndefined()
    }
  )

  it('takes ownership of genuine redone records after a proven host position update', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    const batches: string[] = []
    store.on('graph:batch-applied', ({ batchId }) => {
      batches.push(batchId)
      if (batchId === 'graphora-history:redo') {
        store.updateNodePositions([
          { id: 'archive', position: { x: 176, y: 84 } }
        ])
        store.applyBatch(
          [
            {
              type: 'update-node-position',
              id: 'archive',
              position: { x: 184, y: 84 }
            }
          ],
          { id: 'host:move' }
        )
      }
    })
    recipe.propose(initialAnchor)
    expect(recipe.confirm()).toBe('placed')
    const inserted = store.getEdge('kit-record-copy')
    expect(inserted).toBeDefined()
    expect(recipe.history.undo().ok).toBe(true)
    expect(recipe.history.redo()).toEqual({ ok: true, warning: undefined })
    const redone = store.getEdge('kit-record-copy')
    expect(redone).toEqual(inserted)
    expect(redone).not.toBe(inserted)
    const archive = store.getNode('archive')
    expect(archive?.position).toEqual({ x: 184, y: 84 })
    expect(recipe.history.undo().ok).toBe(true)
    expect(store.getEdge('kit-record-copy')).toBeUndefined()
    expect(store.getNode('archive')).toBe(archive)
    expect(batches).toEqual([
      'graphora-history:Place relay kit',
      'graphora-history:undo',
      'graphora-history:redo',
      'host:move',
      'graphora-history:undo'
    ])
    recipe.history.dispose()
  })

  it('refuses undo if an observer prevents classifying a committed version', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    store.on('node:position-updated', () => {
      throw new Error('Host position observer failed before other listeners.')
    })
    store.on('graph:batch-applied', ({ batchId }) => {
      if (batchId === 'graphora-history:Place relay kit')
        store.updateNodePosition('archive', { x: 176, y: 84 })
    })
    recipe.propose(initialAnchor)
    expect(recipe.confirm()).toBe('host-conflict')
    expect(store.getNode('archive')?.position).toEqual({ x: 176, y: 84 })
    const afterHost = store.snapshot()
    expect(recipe.history.undo()).toMatchObject({ ok: false, reason: 'stale' })
    expect(store.snapshot()).toEqual(afterHost)
    recipe.history.dispose()
  })

  it('notifies history observers only after the checked placement batch is visible', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    const observations: boolean[] = []
    recipe.history.onChange(({ recording }) => {
      observations.push(store.getEdge('kit-record-copy') !== undefined)
      if (recording) store.updateNodePosition('gate', initialAnchor)
    })

    recipe.propose(initialAnchor)
    expect(recipe.confirm()).toBe('placed')
    expect(observations).toEqual([true])
    expect(store.getNode('gate')?.position).toEqual({ x: -64, y: -32 })
    recipe.history.dispose()
  })

  it.each(['store', 'history'] as const)(
    'reports a post-commit move from a %s observer and never reverts it with the kit',
    (observer) => {
      const store = createPlacementGraph()
      const recipe = createPreparedPlacement(store)
      function move() {
        expect(store.getNode('relay-in-copy')?.position).toEqual(initialAnchor)
        store.updateNodePosition('gate', initialAnchor)
      }
      const off =
        observer === 'store'
          ? store.on('graph:batch-applied', ({ batchId }) => {
              if (batchId === 'graphora-history:Place relay kit') move()
            })
          : recipe.history.onChange(move)
      recipe.propose(initialAnchor)
      expect(recipe.confirm()).toBe('host-conflict')
      off()
      expect(recipe.history.undo().ok).toBe(true)
      expect(store.getNode('relay-in-copy')).toBeUndefined()
      expect(store.getNode('gate')?.position).toEqual(initialAnchor)
      recipe.history.dispose()
    }
  )

  it('records a committed placement even if its observer throws', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    const off = store.on('graph:batch-applied', ({ batchId }) => {
      if (batchId === 'graphora-history:Place relay kit')
        throw new Error('Host observer failed.')
    })
    recipe.propose(initialAnchor)
    expect(recipe.confirm()).toBe('observer-error')
    expect(store.getNodes()).toHaveLength(6)
    expect(recipe.history.getState().undoCount).toBe(1)
    expect(recipe.history.undo().ok).toBe(true)
    expect(store.getNodes()).toHaveLength(3)
    off()
    recipe.history.dispose()
  })

  it('allows unrelated host topology changes and refuses to remove a host link', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    recipe.propose(initialAnchor)
    expect(recipe.confirm()).toBe('placed')
    store.removeNode('supply')
    store.addEdge({
      id: 'host-link',
      source: 'relay-in-copy',
      target: 'archive'
    })
    expect(recipe.history.undo()).toMatchObject({ ok: false, reason: 'stale' })
    expect(store.getEdge('host-link')).toBeDefined()
    store.removeEdge('host-link')
    expect(recipe.history.undo().ok).toBe(true)
    expect(store.getNodes().map(({ id }) => id)).toEqual(['gate', 'archive'])
    recipe.history.dispose()
  })

  it('retains a refused redo and distinguishably checks occupancy, reused IDs and a replaced graph', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    recipe.propose(initialAnchor)
    expect(recipe.confirm()).toBe('placed')
    expect(recipe.history.undo().ok).toBe(true)
    for (const id of ['gate', 'archive']) {
      const position = store.getNode(id)!.position
      store.updateNodePosition(id, initialAnchor)
      const before = store.snapshot()
      expect(recipe.history.redo()).toMatchObject({
        ok: false,
        reason: 'occupied'
      })
      expect(store.snapshot()).toEqual(before)
      expect(recipe.history.getState().redoCount).toBe(1)
      store.updateNodePosition(id, position)
    }
    store.addNode({ id: 'relay-in-copy', position: { x: -128, y: 64 } })
    expect(recipe.history.redo()).toMatchObject({
      ok: false,
      reason: 'id-conflict'
    })
    expect(recipe.history.getState().redoCount).toBe(1)
    store.removeNode('relay-in-copy')
    store.addEdge({ id: 'kit-record-copy', source: 'gate', target: 'archive' })
    expect(recipe.history.redo()).toMatchObject({
      ok: false,
      reason: 'id-conflict'
    })
    expect(store.getEdge('kit-record-copy')).toMatchObject({
      source: 'gate',
      target: 'archive'
    })
    store.removeEdge('kit-record-copy')
    expect(recipe.history.redo().ok).toBe(true)
    expect(store.getNode('relay-in-copy')?.position).toEqual(initialAnchor)
    expect(recipe.history.undo().ok).toBe(true)
    store.loadGraph({
      nodes: [{ id: 'replacement', position: { x: -128, y: 64 } }]
    })
    const replacement = store.snapshot()
    expect(recipe.history.redo()).toMatchObject({ ok: false, reason: 'stale' })
    expect(store.snapshot()).toEqual(replacement)
    recipe.history.dispose()
  })
})
