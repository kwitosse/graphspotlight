import { createInitialLayout } from '@graphspotlight/layouts'

import { withGroups } from './with-groups.js'

/** The automatic layout, for a graph whose app chose another one. */
export function createOrganic() {
  const { name, capabilities } = createInitialLayout()
  return withGroups({
    name,
    capabilities,
    run(input, context) {
      const { fixedNodes, viewSize } = context ?? {}
      const fixed = new Set(fixedNodes?.map(({ key }) => key))
      // The places of another layout are nothing to start from.
      const nodes = input.nodes.map((node) =>
        fixed.has(node.key) ? node : { ...node, position: null }
      )
      return createInitialLayout({ viewSize }).run({ ...input, nodes }, context)
    }
  })
}
