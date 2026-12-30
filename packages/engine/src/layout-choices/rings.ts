import type { GraphId } from '@graphspotlight/core'
import { createRadialLayout } from '@graphspotlight/layouts'

import { withGroups } from './with-groups.js'

/**
 * Rings around one node. Without it, or while it is not in view, the layout
 * finds the middle itself.
 */
export function createRings(rootId: GraphId | undefined) {
  const { name, capabilities } = createRadialLayout()
  return withGroups({
    name,
    capabilities,
    run: (input, context) =>
      createRadialLayout({
        // Nodes stay close to those that lead to them, so fewer edges cross.
        placement: 'subtree',
        ...(input.nodes.some(({ id }) => id === rootId) && { rootId })
      }).run(input, context)
  })
}
