import { useEffect, useRef } from 'react'
import type { RawGraph } from '@graphspotlight/core'
import type { GraphViewGroup } from '@graphspotlight/engine'
import { Chrome, Source } from './Chrome'
import { mountPackedGroups } from './recipes/packed-groups'
import layoutSource from './recipes/packed-group-layout?raw'
import recipeSource from './recipes/packed-groups?raw'

export default {
  title: 'Groups/Clustering and packing',
  id: 'packed-groups',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const graph: RawGraph<{ units: number }> = {
  nodes: [
    {
      id: 'archive',
      label: 'Archive',
      data: { units: 81 },
      position: { x: -150, y: -45 }
    },
    { id: 7, label: 'API', data: { units: 25 }, position: { x: -40, y: -85 } },
    { id: 'db', label: 'DB', data: { units: 16 }, position: { x: -40, y: 20 } },
    {
      id: 'probe',
      label: 'Probe',
      data: { units: 0.04 },
      position: { x: 40, y: -85 }
    },
    ...Array.from({ length: 12 }, (_, index) => ({
      id: 'relay-' + (index + 1),
      label: 'R' + (index + 1),
      data: { units: index + 1 },
      position: {
        x: 140 + (index % 4) * 48,
        y: -90 + Math.floor(index / 4) * 74
      }
    }))
  ],
  edges: [
    { id: 'read', source: 7, target: 'db', directed: true },
    { id: 'backup', source: 'db', target: 'archive', directed: true },
    { id: 'check', source: 'probe', target: 7, directed: true },
    { id: 'ingress', source: 'relay-1', target: 7, directed: true },
    { id: 'forward', source: 'relay-4', target: 'relay-8', directed: true }
  ]
}

const groups: readonly GraphViewGroup[] = [
  { id: 'platform', label: 'Platform', nodeIds: ['archive'] },
  {
    id: 'orders',
    label: 'Orders',
    parentId: 'platform',
    nodeIds: [7, 'db', 'probe']
  },
  { id: 'reserve', label: 'Reserve', parentId: 'platform' },
  {
    id: 'field',
    label: 'Field',
    nodeIds: graph.nodes.slice(4).map(({ id }) => id)
  }
]

export const CompareInventory = {
  name: 'Show nested groups as packed circles',
  render: function CompareInventory() {
    const host = useRef<HTMLDivElement>(null)
    useEffect(() => {
      if (!host.current) return
      const mounted = mountPackedGroups(host.current, {
        graph,
        groups,
        weight: (node) => node.data?.units ?? 1
      })
      return () => mounted.destroy()
    }, [])

    return (
      <Chrome>
        <h1>Show nested groups as packed circles</h1>
        <p>
          Which Platform item accounts for the most inventory? In Packed
          circles, Archive has the largest item area. Open Orders to compare its
          items and use Grouped topology to trace what feeds the Archive. Both
          views use the same inventory and group IDs.
        </p>
        <p>
          Circle area represents item weight. Outer circles show membership,
          with space for separation. Dashed groups are empty and very light
          items have a minimum size. Click a circle or use its named button to
          open a group or select an item. Escape goes back.
        </p>
        <div ref={host} />
        <Source
          source={recipeSource}
          label="Copy the Canvas and keyboard recipe"
        />
        <Source source={layoutSource} label="Copy the circle layout" />
      </Chrome>
    )
  }
}
