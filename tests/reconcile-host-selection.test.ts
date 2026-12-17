import * as React from 'react'
import { Window } from 'happy-dom'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import type { SelectionState } from '@graphspotlight/interactions'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { createViewport, type GraphRenderer } from '@graphspotlight/renderer'

import {
  attachVanillaSourceSelection,
  reconcileReactSourceSelection
} from '../docs/recipes/reconcile-host-selection.js'

const nodes = [
  { id: 7, position: { x: -30, y: 10 } },
  { id: 'retained', position: { x: 30, y: 10 } }
]
const graph = {
  nodes,
  edges: [{ id: 12, source: 7, target: 'retained' }]
}
const selection: SelectionState = {
  selectedNodeIds: ['7', 'retained'],
  selectedEdgeIds: ['12']
}
const initialViewport = createViewport({
  width: 320,
  height: 240,
  center: { x: 14, y: -5 },
  zoom: 1.5
})
const renderer = (): GraphRenderer => ({
  mount() {},
  unmount() {},
  resize() {},
  render() {},
  pick: () => null
})

describe('source deletion selection recipe', () => {
  it('keeps hidden source IDs and publishes one Vanilla change for a node and its edge', () => {
    const surface = new Window().document.createElement('div')
    const canvas = renderer()
    const engine = createGraphEngine({
      graph,
      renderer: canvas,
      viewport: initialViewport,
      interaction: {
        ...selection,
        focusedNodeId: '7',
        focusedEdgeId: '12',
        highlightedNodeIds: ['retained']
      }
    })
    const publish = vi.fn()
    const input = attachVanillaSourceSelection(
      surface as unknown as HTMLElement,
      engine,
      canvas,
      publish
    )
    try {
      const camera = engine.getViewport()
      const position = engine.store.getNode('retained')?.position
      engine.setViewFilters([
        { id: 'hide', kind: 'edge-filter', predicate: () => false }
      ])
      expect(engine.viewSnapshot().edges).toHaveLength(0)
      engine.setViewFilters([])
      engine.setViewGroups({
        groups: [{ id: 'team', nodeIds: [7] }],
        collapsedGroupIds: ['team']
      })
      expect(engine.viewSnapshot().nodes.map((node) => node.id)).not.toContain(
        7
      )
      input.reconcile({ nodes: [] }, { mode: 'upsert' })
      expect(engine.getInteractionState()).toMatchObject({
        ...selection,
        focusedNodeId: '7',
        focusedEdgeId: '12'
      })
      expect(publish).not.toHaveBeenCalled()

      const next = { nodes: [{ id: 'retained', position: { x: 900, y: 900 } }] }
      expect(input.reconcile(next)).toMatchObject({
        removedNodeIds: [7],
        removedEdgeIds: [12]
      })
      expect(publish.mock.calls).toEqual([
        [{ selectedNodeIds: ['retained'], selectedEdgeIds: [] }]
      ])
      expect(engine.getInteractionState()).toMatchObject({
        selectedNodeIds: ['retained'],
        selectedEdgeIds: [],
        focusedNodeId: null,
        focusedEdgeId: null,
        highlightedNodeIds: ['retained']
      })
      input.reconcile(next)
      expect(publish).toHaveBeenCalledOnce()
      expect(engine.getViewport()).toEqual(camera)
      expect(engine.store.getNode('retained')?.position).toEqual(position)
    } finally {
      input.detach()
      engine.destroy()
    }
  })

  it('keeps a surviving selection when a source record had only focus', () => {
    const surface = new Window().document.createElement('div')
    const canvas = renderer()
    const engine = createGraphEngine({
      graph,
      renderer: canvas,
      interaction: {
        selectedNodeIds: ['retained'],
        focusedEdgeId: '12'
      }
    })
    const publish = vi.fn()
    const input = attachVanillaSourceSelection(
      surface as unknown as HTMLElement,
      engine,
      canvas,
      publish
    )
    try {
      expect(() =>
        input.reconcile({
          nodes,
          edges: [{ id: 12, source: 7, target: 'unknown' }]
        })
      ).toThrow()
      expect(engine.getInteractionState().focusedEdgeId).toBe('12')
      input.reconcile({ nodes, edges: [] })
      expect(engine.getInteractionState()).toMatchObject({
        selectedNodeIds: ['retained'],
        focusedEdgeId: null
      })
      expect(publish).not.toHaveBeenCalled()
    } finally {
      input.detach()
      engine.destroy()
    }
  })

  it.each(['preflight', 'restored'] as const)(
    'keeps selection when target membership is outside the failed batch (%s)',
    (scenario) => {
      const surface = new Window().document.createElement('div')
      const canvas = renderer()
      const engine = createGraphEngine({
        graph,
        renderer: canvas,
        interaction: { ...selection, focusedEdgeId: '12' }
      })
      const publish = vi.fn()
      const input = attachVanillaSourceSelection(
        surface as unknown as HTMLElement,
        engine,
        canvas,
        publish
      )
      const error = new Error('host error')
      const off =
        scenario === 'restored'
          ? engine.store.on('graph:batch-applied', () => {
              engine.store.addEdge(graph.edges[0])
              throw error
            })
          : undefined
      try {
        expect(() =>
          input.reconcile(
            { nodes, edges: [] },
            scenario === 'preflight'
              ? {
                  equalNodeData() {
                    engine.store.removeEdge(12)
                    throw error
                  }
                }
              : undefined
          )
        ).toThrow(error)
        expect(Boolean(engine.store.getEdge(12))).toBe(scenario === 'restored')
        expect(engine.getInteractionState()).toMatchObject({
          ...selection,
          focusedEdgeId: '12'
        })
        expect(publish).not.toHaveBeenCalled()
      } finally {
        off?.()
        input.detach()
        engine.destroy()
      }
    }
  )

  it.each([false, true])(
    'updates React host actions once per deletion (controlled=%s)',
    async (controlled) => {
      const canvas = renderer()
      const rendererFactory = () => canvas
      const surface = new Window().document.createElement('div')
      Object.defineProperties(surface, {
        clientWidth: { value: 320 },
        clientHeight: { value: 240 }
      })
      const committed = vi.fn()
      let root!: ReactTestRenderer
      let api!: GraphRef
      let hostSelection = selection
      let acceptSelection!: (next: SelectionState) => void
      function Host() {
        const [current, setCurrent] = React.useState(selection)
        acceptSelection = (next) => {
          committed(next)
          hostSelection = next
          setCurrent(next)
        }
        return React.createElement(Graph, {
          graph,
          rendererFactory,
          onReady: (ref) => {
            api = ref
          },
          defaultSelection: selection,
          selection: controlled ? current : undefined,
          defaultViewport: initialViewport,
          onSelectionChange: acceptSelection
        })
      }
      await act(async () => {
        root = create(React.createElement(Host), {
          createNodeMock: () => surface
        })
      })
      const engine = api.getEngine()!
      const writeSelection = vi.spyOn(api, 'setSelection')
      const owner = controlled
        ? {
            getSelection: () => hostSelection,
            commitSelection: acceptSelection
          }
        : undefined
      const camera = engine.getViewport()
      const position = engine.store.getNode('retained')?.position
      try {
        engine.setInteractionState({
          ...engine.getInteractionState(),
          focusedNodeId: '7',
          focusedEdgeId: '12'
        })
        engine.setViewFilters([
          {
            id: 'hide',
            kind: 'node-filter',
            predicate: (node) => node.id !== 7
          }
        ])
        expect(api.getSelection()).toEqual(selection)
        expect(committed).not.toHaveBeenCalled()

        const withoutEdge = { nodes, edges: [] }
        await act(async () => {
          reconcileReactSourceSelection(api, withoutEdge, owner)
        })
        expect(api.getSelection()).toEqual({
          selectedNodeIds: ['7', 'retained'],
          selectedEdgeIds: []
        })
        expect(engine.getInteractionState()).toMatchObject({
          focusedEdgeId: null,
          focusedNodeId: '7'
        })
        await act(async () => {
          reconcileReactSourceSelection(api, withoutEdge, owner)
          reconcileReactSourceSelection(api, { nodes: [nodes[1]] }, owner)
        })
        const finalSelection = {
          selectedNodeIds: ['retained'],
          selectedEdgeIds: []
        }
        expect(api.getSelection()).toEqual(finalSelection)
        expect(hostSelection).toEqual(finalSelection)
        expect(engine.getInteractionState().focusedNodeId).toBeNull()
        expect(committed.mock.calls).toEqual([
          [{ selectedNodeIds: ['7', 'retained'], selectedEdgeIds: [] }],
          [finalSelection]
        ])
        expect(writeSelection).toHaveBeenCalledTimes(controlled ? 0 : 2)
        expect(engine.getViewport()).toEqual(camera)
        expect(engine.store.getNode('retained')?.position).toEqual(position)
      } finally {
        await act(async () => root.unmount())
      }
    }
  )
})
