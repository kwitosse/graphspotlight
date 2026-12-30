import {
  createCircularLayout,
  createGroupedLayout,
  type GraphLayout
} from '@graphspotlight/layouts'

/** Keeps the boxes of open groups apart, for a layout that knows no groups. */
export function withGroups(
  layout: GraphLayout<unknown, unknown>
): GraphLayout<unknown, unknown> {
  const grouped = createGroupedLayout({
    layout,
    inside: createCircularLayout({ circles: 'parts' })
  })
  return {
    name: layout.name,
    capabilities: {
      ...grouped.capabilities,
      ...layout.capabilities,
      groups: true
    },
    run: (input, context) =>
      (context?.groups?.length ? grouped : layout).run(input, context)
  }
}
