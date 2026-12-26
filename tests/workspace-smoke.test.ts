import { describe, expect, it } from 'vitest'

import { graphologyToRawGraph } from '@graphspotlight/adapter-graphology'
import { shortestPath } from '@graphspotlight/analytics'
import {
  GRAPHORA_CLUSTER_ATTRIBUTE,
  GRAPHORA_COLLAPSE_ATTRIBUTE,
  createCollapsedGraph,
  createClusteredGraph,
  createCollapseState
} from '@graphspotlight/engine'
import {
  createSelectionState,
  createHoverState,
  clickEventFromPick,
  DEFAULT_NODE_DRAG_STATE,
  DEFAULT_PAN_STATE,
  tooltipEventFromPick
} from '@graphspotlight/interactions'
import {
  createCircularLayout,
  createForceLayout,
  createWorkerLayout
} from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  resolveRenderTheme
} from '@graphspotlight/renderer'

describe('workspace package smoke test', () => {
  it('imports all planned package entrypoints', () => {
    expect(GRAPHORA_CLUSTER_ATTRIBUTE).toBe('graphora:cluster')
    expect(GRAPHORA_COLLAPSE_ATTRIBUTE).toBe('graphora:collapse')
    expect(
      createClusteredGraph(
        {
          version: 1,
          nodes: [],
          edges: [],
          bounds: null
        },
        { getClusterId: () => null }
      )
    ).toEqual({ nodes: [], edges: [] })
    expect(
      createCollapsedGraph(
        {
          version: 1,
          nodes: [],
          edges: [],
          bounds: null
        },
        {
          getGroupId: () => null,
          state: createCollapseState()
        }
      )
    ).toEqual({ nodes: [], edges: [] })
    expect(CanvasGraphRenderer).toBeTypeOf('function')
    expect(GRAPHORA_STYLE_ATTRIBUTE).toBe('graphora:style')
    expect(resolveRenderTheme().node.visible).toBe(true)
    expect(createHoverState()).toEqual({
      hoveredNodeId: null,
      hoveredEdgeId: null
    })
    expect(createSelectionState()).toEqual({
      selectedNodeIds: [],
      selectedEdgeIds: []
    })
    expect(DEFAULT_NODE_DRAG_STATE.draggingNodeId).toBeNull()
    expect(DEFAULT_PAN_STATE.currentViewport).toBeNull()
    expect(clickEventFromPick(null, { width: 1 } as never)).toBeNull()
    expect(tooltipEventFromPick(null, { width: 1 } as never)).toBeNull()
    expect(Graph).toBeDefined()
    expect(
      graphologyToRawGraph({
        forEachNode(callback) {
          callback('node-a', {})
        },
        forEachEdge() {}
      })
    ).toEqual({
      nodes: [{ id: 'node-a', attributes: {}, data: {} }],
      edges: []
    })
    expect(
      shortestPath(
        {
          version: 1,
          nodes: [
            {
              id: 'node-a',
              key: 'node-a',
              attributes: {},
              position: null,
              needsLayout: true,
              index: 0
            },
            {
              id: 'node-b',
              key: 'node-b',
              attributes: {},
              position: null,
              needsLayout: true,
              index: 1
            }
          ],
          edges: [
            {
              id: 'node-a-node-b',
              key: 'node-a-node-b',
              source: 'node-a',
              target: 'node-b',
              sourceKey: 'node-a',
              targetKey: 'node-b',
              directed: true,
              attributes: {},
              generatedId: false,
              index: 0
            }
          ],
          bounds: null
        },
        'node-a',
        'node-b'
      )
    ).toEqual(['node-a', 'node-b'])
    expect(createCircularLayout().name).toBe('circular')
    expect(createForceLayout().name).toBe('force')
    expect(
      createWorkerLayout({
        transport: {
          async run() {
            return { positions: [], bounds: null }
          }
        }
      }).name
    ).toBe('worker')
  })
})
