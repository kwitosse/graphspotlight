import type { GraphId } from '@graphspotlight/core'
import type { ViewportState } from '@graphspotlight/renderer'

import type { GraphEngineViewportAnimationOptions } from './engine-options.js'
import type { GraphEngine } from './graph-engine.js'

export interface GraphCenterOptions extends GraphEngineViewportAnimationOptions {
  /** Defaults to the current zoom. */
  readonly zoom?: number
}

/**
 * Moves the camera to a visible node. Returns false when the node is hidden,
 * unknown or has no position.
 *
 * @internal
 */
export function centerGraphOnNode<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  nodeId: GraphId,
  options: GraphCenterOptions = {},
  onViewportChange?: (viewport: ViewportState) => void
): boolean {
  const node = engine
    .viewSnapshot()
    .nodes.find(({ key }) => key === String(nodeId))
  if (!node?.position) return false
  const { zoom = engine.getViewport().zoom, ...animation } = options
  const target = { center: node.position, zoom }
  if (animation.durationMs)
    void engine
      .animateViewport(target, animation)
      .finished.then(({ status }) => {
        if (status === 'completed') onViewportChange?.(engine.getViewport())
      })
  else onViewportChange?.(engine.setViewport(target))
  return true
}
