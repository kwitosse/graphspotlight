import type { GraphId } from '@graphspotlight/core'
import { createRadialLayout } from '@graphspotlight/layouts'

import { withGroups } from './with-groups.js'

/**
 * Rings around one node. Without it, or while it is not in view, the node with
 * the most neighbors is in the middle.
 */
export function createRings(rootId: GraphId | undefined) {
  const { name, capabilities } = createRadialLayout()
  let middle = rootId
  return withGroups({
    name,
    capabilities,
    async run(input, context) {
      const layout = createRadialLayout({
        ...(input.nodes.some(({ id }) => id === middle) && { rootId: middle })
      })
      const result = await layout.run(input, context)
      // New data can give another node more neighbors. The picture stays calm.
      middle ??= layout.getDiagnostics()?.components[0]?.rootId ?? undefined
      return result
    }
  })
}
