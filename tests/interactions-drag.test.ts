import { describe, expect, it } from 'vitest'

import { createGraphStore, type GraphEvent } from '@graphspotlight/core'
import {
  DEFAULT_NODE_DRAG_STATE,
  applyNodeDragPosition,
  cancelNodeDrag,
  dragToInteractionRenderState,
  endNodeDrag,
  startNodeDrag,
  updateNodeDrag
} from '@graphspotlight/interactions'
import { createViewport } from '@graphspotlight/renderer'

describe('node drag interactions', () => {
  it('starts immutable drag state for one node and pointer', () => {
    const viewport = createViewport({ zoom: 2 })
    const started = startNodeDrag({
      nodeId: 'a',
      pointerId: 7,
      screenPoint: { x: 100, y: 120 },
      nodePosition: { x: 10, y: 20 },
      viewport
    })

    expect(started).toMatchObject({
      previousState: DEFAULT_NODE_DRAG_STATE,
      changed: true,
      state: {
        draggingNodeId: 'a',
        pointerId: 7,
        startScreenPoint: { x: 100, y: 120 },
        currentScreenPoint: { x: 100, y: 120 },
        startNodePosition: { x: 10, y: 20 },
        currentNodePosition: { x: 10, y: 20 },
        delta: { x: 0, y: 0 },
        viewportZoom: 2
      }
    })
    expect(Object.isFrozen(started.state)).toBe(true)
    expect(Object.isFrozen(started.state.currentNodePosition)).toBe(true)
  })

  it('updates node position from screen delta divided by viewport zoom', () => {
    const viewport = createViewport({ zoom: 2 })
    const started = startNodeDrag({
      nodeId: 'a',
      pointerId: 'primary',
      screenPoint: { x: 10, y: 20 },
      nodePosition: { x: 100, y: 200 },
      viewport
    }).state

    const updated = updateNodeDrag(started, {
      pointerId: 'primary',
      screenPoint: { x: 30, y: 10 },
      viewport
    })

    expect(updated).toMatchObject({
      changed: true,
      state: {
        currentScreenPoint: { x: 30, y: 10 },
        currentNodePosition: { x: 110, y: 195 },
        delta: { x: 10, y: -5 },
        viewportZoom: 2
      }
    })

    const ignored = updateNodeDrag(updated.state, {
      pointerId: 'secondary',
      screenPoint: { x: 1000, y: 1000 },
      viewport
    })

    expect(ignored.changed).toBe(false)
    expect(ignored.state).toBe(updated.state)
  })

  it('applies active drag positions through core node position mutations', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a', position: { x: 0, y: 0 } }]
    })
    const events: GraphEvent[] = []
    const viewport = createViewport({ zoom: 4 })
    const drag = updateNodeDrag(
      startNodeDrag({
        nodeId: 'a',
        screenPoint: { x: 0, y: 0 },
        nodePosition: { x: 0, y: 0 },
        viewport
      }).state,
      {
        screenPoint: { x: 8, y: -4 },
        viewport
      }
    ).state

    store.onAny((event) => events.push(event))

    expect(applyNodeDragPosition(store, drag)).toEqual({
      ok: true,
      version: 2
    })
    expect(store.getNode('a')?.position).toEqual({ x: 2, y: -1 })
    expect(events.map((event) => event.type)).toEqual([
      'node:position-updated',
      'graph:changed'
    ])
    expect(applyNodeDragPosition(store, DEFAULT_NODE_DRAG_STATE)).toBeNull()
  })

  it('ends and cancels drags only for the matching pointer', () => {
    const viewport = createViewport()
    const drag = startNodeDrag({
      nodeId: 'a',
      pointerId: 1,
      screenPoint: { x: 0, y: 0 },
      nodePosition: { x: 0, y: 0 },
      viewport
    }).state
    const wrongPointerEnd = endNodeDrag(drag, { pointerId: 2 })

    expect(wrongPointerEnd.changed).toBe(false)
    expect(wrongPointerEnd.state).toBe(drag)

    expect(endNodeDrag(drag, { pointerId: 1 })).toMatchObject({
      state: DEFAULT_NODE_DRAG_STATE,
      changed: true
    })
    expect(cancelNodeDrag(drag, { pointerId: 1 })).toMatchObject({
      state: DEFAULT_NODE_DRAG_STATE,
      changed: true
    })
  })

  it('maps drag state into renderer interaction state without selection changes', () => {
    const viewport = createViewport()
    const drag = startNodeDrag({
      nodeId: 'a',
      screenPoint: { x: 0, y: 0 },
      nodePosition: { x: 0, y: 0 },
      viewport
    }).state
    const interaction = dragToInteractionRenderState(drag, {
      hoveredNodeId: null,
      hoveredEdgeId: null,
      selectedNodeIds: ['selected'],
      selectedEdgeIds: [],
      focusedNodeId: null,
      focusedEdgeId: null,
      draggingNodeId: null,
      highlightedNodeIds: [],
      highlightedEdgeIds: []
    })

    expect(interaction).toMatchObject({
      selectedNodeIds: ['selected'],
      draggingNodeId: 'a'
    })
    expect(Object.isFrozen(interaction)).toBe(true)
  })
})
