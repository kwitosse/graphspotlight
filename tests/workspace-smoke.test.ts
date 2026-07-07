import { describe, expect, it } from 'vitest'

import {
  graphologyAdapterPackageDependencies,
  graphologyAdapterPackageName,
  graphologyToRawGraph
} from '@graphora/adapter-graphology'
import { corePackageInfo, corePackageName } from '@graphora/core'
import {
  GRAPHORA_CLUSTER_ATTRIBUTE,
  GRAPHORA_COLLAPSE_ATTRIBUTE,
  createCollapsedGraph,
  createClusteredGraph,
  createCollapseState,
  enginePackageDependencies,
  enginePackageInfo,
  enginePackageName
} from '@graphora/engine'
import {
  createSelectionState,
  createHoverState,
  clickEventFromPick,
  DEFAULT_NODE_DRAG_STATE,
  DEFAULT_PAN_STATE,
  interactionsPackageDependencies,
  interactionsPackageName,
  tooltipEventFromPick
} from '@graphora/interactions'
import {
  createCircularLayout,
  createForceLayout,
  createWorkerLayout,
  layoutsPackageDependencies,
  layoutsPackageName
} from '@graphora/layouts'
import {
  Graph,
  reactPackageDependencies,
  reactPackageName
} from '@graphora/react'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  rendererPackageDependencies,
  rendererPackageName,
  resolveRenderTheme
} from '@graphora/renderer'

describe('workspace package smoke test', () => {
  it('imports all planned package entrypoints', () => {
    expect(corePackageInfo).toEqual({
      name: '@graphora/core',
      area: 'core'
    })
    expect(enginePackageInfo).toEqual({
      name: '@graphora/engine',
      area: 'engine'
    })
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
    expect(rendererPackageName).toBe('@graphora/renderer')
    expect(GRAPHORA_STYLE_ATTRIBUTE).toBe('graphora:style')
    expect(resolveRenderTheme().node.visible).toBe(true)
    expect(layoutsPackageName).toBe('@graphora/layouts')
    expect(interactionsPackageName).toBe('@graphora/interactions')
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
    expect(reactPackageName).toBe('@graphora/react')
    expect(graphologyAdapterPackageName).toBe('@graphora/adapter-graphology')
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

  it('links internal package dependencies through package imports', () => {
    expect(enginePackageDependencies).toEqual([
      corePackageName,
      rendererPackageName,
      layoutsPackageName
    ])
    expect(rendererPackageDependencies).toEqual([corePackageName])
    expect(layoutsPackageDependencies).toEqual([corePackageName])
    expect(interactionsPackageDependencies).toEqual([
      corePackageName,
      rendererPackageName
    ])
    expect(reactPackageDependencies).toEqual([
      corePackageName,
      enginePackageName,
      rendererPackageName,
      layoutsPackageName,
      interactionsPackageName
    ])
    expect(graphologyAdapterPackageDependencies).toEqual([corePackageName])
  })
})
