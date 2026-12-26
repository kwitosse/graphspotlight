import { useMemo, useState } from 'react'
import { createRegionLayer } from '@graphspotlight/engine'
import { createTreemapLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

// Gigabytes on a phone.
const storage = {
  'Photos and videos': 'Videos:38, Photos:21, Screenshots:4',
  Apps: 'Games:17, Maps:7, Social:9, Bank:3',
  Music: 'Playlists:11, Podcasts:6',
  System: 'Updates:8, Other:5'
}
type Item = { inside: string | null; size: number }
const nodes = Object.entries(storage).flatMap(([group, list]) => {
  const items = list.split(', ').map((entry) => {
    const [name, size] = entry.split(':')
    return card<Item>(name, { inside: group, size: Number(size) })
  })
  const size = items.reduce((sum, { data }) => sum + data.size, 0)
  return [card<Item>(group, { inside: null, size }), ...items]
})
const graph = { nodes, edges: [] }
const total = nodes.reduce(
  (sum, { data }) => sum + (data.inside ? data.size : 0),
  0
)

const tall = window.innerWidth < 700
const layout = createTreemapLayout<Item>({
  parentId: 'inside',
  value: 'size',
  width: tall ? 420 : 1000,
  height: tall ? 600 : 460
})
const colors = {
  'Photos and videos': '#3b76e0',
  Apps: '#8a5bd6',
  Music: '#12957f',
  System: '#7c8aa0'
}
const groupOf = (id: string) =>
  nodes.find((node) => node.id === id)!.data.inside ?? id
const rendererFactory = cardRenderer<Item>(
  createRegionLayer({
    layout,
    // The nodes already show the names.
    labels: false,
    fill: ({ id, depth }) =>
      colors[groupOf(id) as keyof typeof colors] + (depth ? '40' : '20'),
    stroke: ({ id }) => colors[groupOf(id) as keyof typeof colors] + '90'
  })
)

export function PhoneTreemap() {
  const look = useLook()
  const [name, setName] = useState('Videos')
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'text-only',
          appearance: ({ id }: { id: string | number }) =>
            cardStyle({
              fill: 'transparent',
              stroke: id === name ? look.tones.amber.stroke : 'transparent'
            })
        }
      ]
    }),
    [look, name]
  )
  const { size } = nodes.find(({ id }) => id === name)!.data
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="What takes up space on a phone"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false, selection: false }}
        fitToViewOnLayout={{ padding: 16, extent: 'rendered' }}
        onNodeClick={({ nodeId }) => setName(String(nodeId))}
      />
      <p className="status" role="status">
        <strong>{name}</strong> takes {size} of {total} GB, which is{' '}
        {Math.round((size / total) * 100)}%.
      </p>
    </>
  )
}
