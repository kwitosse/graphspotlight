import { useMemo, useState } from 'react'
import type { GraphViewGroup } from '@graphspotlight/engine'
import {
  createCircularLayout,
  createForceLayout,
  createGroupedLayout,
  createTreeLayout
} from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

interface Job {
  wage: number
}
/** Departments, with what each person earns per day. */
const crew: Record<string, { tone: Tone; people: Record<string, number> }> = {
  Camera: {
    tone: 'blue',
    people: { Camerawoman: 640, 'Focus puller': 410, Drone: 380 }
  },
  Light: { tone: 'amber', people: { Gaffer: 450, Electrician: 320 } },
  Sound: { tone: 'violet', people: { 'Sound mixer': 430, Boom: 300 } },
  Looks: { tone: 'teal', people: { Costumes: 390, 'Make-up': 350, Props: 310 } }
}
/** Who tells whom what to do. */
const orders = {
  Director: ['Camerawoman', 'Sound mixer', 'Costumes', 'Assistant'],
  Camerawoman: ['Focus puller', 'Drone', 'Gaffer'],
  Gaffer: ['Electrician'],
  'Sound mixer': ['Boom'],
  Costumes: ['Make-up', 'Props']
}
const graph = {
  nodes: [
    ...['Director', 'Assistant'].map((id) => ({ id, label: id })),
    ...Object.values(crew).flatMap(({ people }) =>
      Object.entries(people).map(([id, wage]) => ({
        id,
        label: id,
        data: { wage }
      }))
    )
  ],
  edges: Object.entries(orders).flatMap(([source, targets]) =>
    targets.map((target) => ({ id: source + target, source, target }))
  )
}

// Any layout keeps a department together once it is wrapped.
const layouts = {
  tree: createGroupedLayout({
    layout: createTreeLayout({ mode: 'spanning', nodeGap: 70, levelGap: 60 })
  }),
  circle: createGroupedLayout({
    layout: createCircularLayout({ radius: 230 }),
    inside: createCircularLayout({ radius: 85 })
  }),
  forces: createGroupedLayout({
    layout: createForceLayout({
      linkDistance: 110,
      collisionRadius: 60,
      chargeStrength: -900
    })
  })
}

export function FilmCrew() {
  const look = useLook()
  const [layout, setLayout] = useState<keyof typeof layouts>('tree')
  const groups = useMemo(
    () =>
      Object.entries(crew).map(([id, { tone, people }]): GraphViewGroup => ({
        id,
        label: id,
        nodeIds: Object.keys(people),
        // The second line under the name while the group is closed.
        summary: (nodes) => {
          const wages = nodes.map(({ data }) => (data as Job).wage)
          return `${nodes.length} people, €${wages.reduce((a, b) => a + b)} a day`
        },
        style: {
          color: look.tones[tone].stroke,
          strokeWidth: 1.5,
          strokeDash: tone === 'amber' ? [6, 4] : undefined,
          label: {
            color: look.tones[tone].stroke,
            fontSize: 14,
            fontWeight: 700
          }
        }
      })),
    [look]
  )
  // Names take the color of their box when the background is a solid color.
  const theme = useMemo(
    () => ({
      ...look.theme,
      backgroundColor: look.mode === 'dark' ? '#0f172a' : '#f9faff',
      label: { ...look.theme.label, backgroundFill: undefined }
    }),
    [look]
  )
  const styleRules = useMemo(
    () => ({
      nodes: Object.entries(crew).map(([id, { tone, people }]) => ({
        id,
        when: (node: { id: string | number }) => String(node.id) in people,
        appearance: {
          node: { fill: look.tones[tone].stroke, radius: 14 }
        }
      }))
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <Choice
          label="Arrange as"
          value={layout}
          onChange={setLayout}
          options={[
            { value: 'tree', label: 'Tree' },
            { value: 'circle', label: 'Circle' },
            { value: 'forces', label: 'Web' }
          ]}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Departments of a film crew"
        graph={graph}
        groups={groups}
        defaultCollapsedGroupIds={['Sound']}
        layout={layouts[layout]}
        theme={theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered', maxZoom: 1.3 }}
      />
    </>
  )
}
