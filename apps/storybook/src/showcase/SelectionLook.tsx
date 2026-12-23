import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

const huts = {
  Birkhaus: [-330, 90],
  'Lake Hut': [-230, -20],
  'Fern Lodge': [-190, 130],
  'Eagle Rest': [-110, -120],
  'Old Mill': [-80, 40],
  'Ridge Hut': [30, -60],
  'Glacier View': [80, -160],
  'Pine Camp': [60, 130],
  'High Pass': [180, -40],
  'Summit House': [280, -130],
  'Falls Inn': [220, 100],
  'Valley End': [340, 20]
} as const
const trails =
  'Birkhaus-Lake Hut, Birkhaus-Fern Lodge, Lake Hut-Eagle Rest, Lake Hut-Old Mill, Fern Lodge-Old Mill, Fern Lodge-Pine Camp, Eagle Rest-Ridge Hut, Eagle Rest-Glacier View, Old Mill-Ridge Hut, Old Mill-Pine Camp, Ridge Hut-High Pass, Glacier View-Summit House, High Pass-Summit House, High Pass-Valley End, High Pass-Falls Inn, Pine Camp-Falls Inn, Falls Inn-Valley End'
/** Use the height of a phone and the width of a desktop. */
const [wide, tall] = innerWidth < 600 ? [0.5, 1.4] : [1, 1]
const graph = {
  nodes: Object.entries(huts).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x: x * wide, y: y * tall }
  })),
  edges: trails.split(', ').map((id) => {
    const [source, target] = id.split('-')
    return { id, source, target, directed: false }
  })
}
const hike = {
  selectedNodeIds: [
    'Birkhaus',
    'Lake Hut',
    'Old Mill',
    'Ridge Hut',
    'High Pass'
  ],
  selectedEdgeIds: [
    'Birkhaus-Lake Hut',
    'Lake Hut-Old Mill',
    'Old Mill-Ridge Hut',
    'Ridge Hut-High Pass'
  ]
}

export function SelectionLook() {
  const look = useLook()
  const [style, setStyle] = useState<'ring' | 'fill' | 'large'>('fill')

  const interactionStyles = useMemo(() => {
    const { fill, stroke } = look.tones.amber
    const selection = {
      ring: {
        node: { stroke, strokeWidth: 6 },
        edge: { stroke, strokeWidth: 3 }
      },
      fill: {
        node: { fill: stroke, stroke },
        edge: { stroke, strokeWidth: 5 }
      },
      large: {
        node: { fill, stroke, strokeWidth: 3, radius: 32 },
        edge: { stroke, strokeWidth: 3, strokeDash: [9, 6] }
      }
    }[style]
    const hover = { node: { stroke, strokeWidth: 3 }, edge: { stroke } }
    return { selection, hover }
  }, [look, style])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Selected hike"
          options={[
            { value: 'fill', label: 'Solid' },
            { value: 'ring', label: 'Ring' },
            { value: 'large', label: 'Larger' }
          ]}
          value={style}
          onChange={setStyle}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Mountain huts and the trails between them"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={interactionStyles}
        defaultSelection={hike}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
    </>
  )
}
