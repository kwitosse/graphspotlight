import { useMemo, useState } from 'react'
import {
  GRAPHORA_EDGE_GROUPS_ATTRIBUTE,
  type EdgeGroups
} from '@graphspotlight/core'
import type { GraphViewGroup } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

const places: Record<string, { tone: Tone; stops: string[] }> = {
  'Class 4b': { tone: 'violet', stops: ['Mia', 'Noah', 'Ella'] },
  Museum: { tone: 'teal', stops: ['Dinosaurs', 'Planets', 'Lunch'] }
}

/** An edge connects two nodes. The groups say at which box it ends. */
const step = (source: string, target: string, groups?: EdgeGroups) => ({
  id: `${source}-${target}`,
  source,
  target,
  directed: true,
  ...(groups && { attributes: { [GRAPHORA_EDGE_GROUPS_ATTRIBUTE]: groups } })
})

const graph = {
  nodes: [
    'Teacher',
    ...Object.values(places).flatMap(({ stops }) => stops),
    'Bus',
    'Home'
  ].map((id) => ({ id, label: id })),
  edges: [
    step('Teacher', 'Mia', { target: 'Class 4b' }),
    step('Mia', 'Bus', { source: 'Class 4b' }),
    step('Bus', 'Dinosaurs', { target: 'Museum' }),
    step('Dinosaurs', 'Lunch'),
    step('Planets', 'Lunch'),
    step('Lunch', 'Home', { source: 'Museum' })
  ]
}
const layout = createHierarchicalLayout({
  direction: 'LR',
  nodeSpacing: 70,
  rankSpacing: 80
})

export function SchoolTrip() {
  const look = useLook()
  const [closed, setClosed] = useState<readonly string[]>([])
  const groups = useMemo(
    () =>
      Object.entries(places).map(([id, { tone, stops }]): GraphViewGroup => ({
        id,
        label: id,
        nodeIds: stops,
        style: { color: look.tones[tone].stroke }
      })),
    [look]
  )
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="A school trip, from the class to the museum and home"
        graph={graph}
        groups={groups}
        collapsedGroupIds={closed}
        onCollapsedGroupsChange={setClosed}
        layout={layout}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered', maxZoom: 1.2 }}
      />
      <p className="status" role="status">
        {closed.length === 0
          ? 'Both groups are open.'
          : `Closed: ${closed.join(' and ')}.`}
      </p>
    </>
  )
}
