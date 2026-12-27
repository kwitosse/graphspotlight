import { useState } from 'react'
import type { SharedScrollOptions } from '@graphspotlight/interactions'
import { createCircularLayout } from '@graphspotlight/layouts'
import {
  Graph,
  type GraphInteractionOptions,
  type GraphTooltipItem,
  type GraphTooltipRender,
  type HighlightNeighborsTrigger
} from '@graphspotlight/react'

interface Service {
  team: string
}

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway', data: { team: 'Platform' } },
    { id: 'orders', label: 'Orders', data: { team: 'Shop' } },
    { id: 'payments', label: 'Payments', data: { team: 'Finance' } },
    { id: 'stock', label: 'Stock', data: { team: 'Shop' } },
    { id: 'mail', label: 'Mail', data: { team: 'Platform' } }
  ],
  edges: [
    { source: 'gateway', target: 'orders', label: 'HTTP' },
    { source: 'orders', target: 'payments', label: 'HTTP' },
    { source: 'orders', target: 'stock', label: 'gRPC' },
    { source: 'payments', target: 'mail', label: 'Queue' }
  ]
}

const describe: GraphTooltipRender<Service> = (
  item: GraphTooltipItem<Service>
) => {
  if (item.type === 'edge:tooltip')
    return `${item.edge.sourceId} calls ${item.edge.targetId}`
  return (
    <>
      <strong>{item.node.label}</strong>
      <br />
      Team: {item.node.data?.team}
    </>
  )
}

// Your own words for the short hint. Leave them out for the English default.
const scrollHints: SharedScrollOptions = {
  wheelHint: 'Hold Ctrl or ⌘ and scroll to zoom the services',
  touchHint: 'Move the services with two fingers'
}

export function ServiceExplorer() {
  const [wheelAction, setWheelAction] = useState<
    NonNullable<GraphInteractionOptions['wheelAction']> | 'shared'
  >('page')
  const [ownTooltip, setOwnTooltip] = useState(true)
  const [neighbors, setNeighbors] = useState<
    HighlightNeighborsTrigger | 'never'
  >('hover')
  const [glide, setGlide] = useState(false)
  const [dark, setDark] = useState(false)

  return (
    <>
      <label>
        Mouse wheel{' '}
        <select
          value={wheelAction}
          onChange={(event) =>
            setWheelAction(event.target.value as typeof wheelAction)
          }
        >
          <option value="page">scrolls the page</option>
          <option value="pan">moves the graph</option>
          <option value="zoom">zooms the graph</option>
          <option value="auto">zooms, a trackpad moves the graph</option>
          <option value="shared">scrolls the page, with a hint</option>
        </select>
      </label>{' '}
      <label>
        Highlight neighbors{' '}
        <select
          value={neighbors}
          onChange={(event) =>
            setNeighbors(event.target.value as typeof neighbors)
          }
        >
          <option value="hover">under the pointer</option>
          <option value="selection">of the selected service</option>
          <option value="both">both</option>
          <option value="never">never</option>
        </select>
      </label>{' '}
      <label>
        <input
          type="checkbox"
          checked={ownTooltip}
          onChange={(event) => setOwnTooltip(event.target.checked)}
        />{' '}
        Show the team in the tooltip
      </label>{' '}
      <label>
        <input
          type="checkbox"
          checked={glide}
          onChange={(event) => setGlide(event.target.checked)}
        />{' '}
        Glide on after moving the graph
      </label>{' '}
      <label>
        <input
          type="checkbox"
          checked={dark}
          onChange={(event) => setDark(event.target.checked)}
        />{' '}
        Dark background
      </label>
      {/* The inline layout and theme keep zoom, selection and moved nodes. */}
      <Graph<Service>
        graph={graph}
        layout={createCircularLayout({ radius: 120 })}
        fitToViewOnLayout={{ padding: 40, extent: 'rendered' }}
        theme={
          dark
            ? { backgroundColor: '#0f172a', label: { fill: '#f8fafc' } }
            : { backgroundColor: '#ffffff' }
        }
        interactive={
          wheelAction === 'shared'
            ? { sharedScroll: scrollHints, panInertia: glide }
            : { wheelAction, panInertia: glide }
        }
        highlightNeighbors={neighbors !== 'never'}
        highlightNeighborsOn={neighbors === 'never' ? 'hover' : neighbors}
        cursorFeedback
        tooltip={ownTooltip ? describe : true}
        ariaLabel="Services"
        style={{ width: '100%', height: 360 }}
      />
    </>
  )
}
