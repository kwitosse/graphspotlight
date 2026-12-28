import type { GraphId } from '@graphspotlight/core'
import type { CustomGraphLayout } from '@graphspotlight/layouts'

import type { EngineState } from './engine-state.js'

/** Runs a layout for some of the nodes and leaves all others in place. */
export interface PartLayout<NodeData, EdgeData> extends CustomGraphLayout<
  NodeData,
  EdgeData
> {
  /** Call this once the result is in the graph. */
  applied?: () => void
  /** Tells an edit history where the nodes were. */
  reportMove?: () => void
}

let kernel: typeof import('./part-layout-kernel.js') | undefined

export function createPartLayout<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  layout: CustomGraphLayout<NodeData, EdgeData>,
  nodeIds: readonly GraphId[]
): PartLayout<NodeData, EdgeData> {
  if (!Array.isArray(nodeIds))
    throw new TypeError('nodeIds must be an array of node ids.')
  const part: PartLayout<NodeData, EdgeData> = {
    name: layout.name,
    capabilities: { ...layout.capabilities, abortSignal: true },
    async run(view, context) {
      kernel ??= await import('./part-layout-kernel.js')
      return kernel.runPartLayout(runtime, part, layout, nodeIds, view, context)
    }
  }
  return part
}
