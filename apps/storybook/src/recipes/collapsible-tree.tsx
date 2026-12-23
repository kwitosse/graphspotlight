import { createTreeLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'

const reports: Record<string, string[]> = {
  Ada: ['Ben', 'Cleo'],
  Ben: ['Dana', 'Emil', 'Fay'],
  Cleo: ['Gus', 'Hana'],
  Emil: ['Ida', 'Jon']
}

const graph = {
  nodes: ['Ada', ...Object.values(reports).flat()].map((name) => ({
    id: name,
    label: name
  })),
  edges: Object.entries(reports).flatMap(([lead, people]) =>
    people.map((name) => ({ id: name, source: lead, target: name }))
  )
}

const layout = createTreeLayout({ nodeGap: 60, levelGap: 80 })

export function OrgChart() {
  return (
    <Graph
      graph={graph}
      layout={layout}
      collapsible
      defaultCollapsedNodeIds={['Emil']}
      groups={[{ id: 'support', label: 'Support', nodeIds: ['Gus', 'Hana'] }]}
      defaultCollapsedGroupIds={['support']}
      fitToViewOnLayout={{ padding: 32, extent: 'rendered', maxZoom: 1.25 }}
      ariaLabel="Org chart"
      style={{ width: '100%', height: 460 }}
    />
  )
}
