import { useMemo, useState } from 'react'
import { Graph, GraphGrid, type GraphRef } from '@graphspotlight/react'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

/** Name, color, place and size of each bed. One unit is a centimeter. */
const beds: readonly (readonly [
  string,
  Tone,
  number,
  number,
  number,
  number
])[] = [
  ['Tomatoes', 'red', -240, -80, 160, 80],
  ['Beans', 'teal', -40, -80, 120, 80],
  ['Carrots', 'amber', 140, -80, 120, 80],
  ['Herbs', 'teal', -240, 80, 160, 40],
  ['Lavender', 'violet', -20, 80, 160, 40],
  ['Well', 'blue', 180, 80, 80, 80]
]
const garden = {
  nodes: beds.map(([id, tone, x, y, width, height]) => ({
    id,
    label: id,
    position: { x, y },
    attributes: { tone, [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width, height } }
  })),
  edges: ['Beans', 'Carrots', 'Lavender'].map((target) => ({
    id: target,
    source: 'Well',
    target
  }))
}
const patterns = { dots: 'Dots', lines: 'Lines', off: 'No grid' } as const
type Pattern = keyof typeof patterns
const distances = { 20: '20 cm', 40: '40 cm' } as const

export function GardenGrid() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [pattern, setPattern] = useState<Pattern>('dots')
  const [distance, setDistance] = useState<`${keyof typeof distances}`>('20')
  const [picture, setPicture] = useState('')
  const size = Number(distance)
  const styleRules = useMemo(
    () => ({
      nodes: Object.entries(look.tones).map(([tone, node]) => ({
        id: tone,
        when: ({ attributes }: { attributes: { tone?: unknown } }) =>
          attributes.tone === tone,
        appearance: { node: { ...node, shape: 'rounded-rect' as const } }
      }))
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Grid"
          options={Object.entries(patterns).map(([value, label]) => ({
            value: value as Pattern,
            label
          }))}
          value={pattern}
          onChange={setPattern}
        />
        <Choice
          label="Distance"
          options={Object.entries(distances).map(([value, label]) => ({
            value: value as `${keyof typeof distances}`,
            label
          }))}
          value={distance}
          onChange={setDistance}
        />
        <button
          type="button"
          disabled={!view}
          onClick={() =>
            setPicture(
              view!.exportSvg({
                scope: 'graph',
                backdrop: true,
                backgroundColor: getComputedStyle(
                  document.querySelector('.surface')!
                ).backgroundColor
              })!.dataUrl
            )
          }
        >
          Create a picture
        </button>
      </div>
      <Graph
        className="surface"
        ariaLabel="Beds of a garden"
        graph={garden}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        layout={null}
        interactive={{
          snapDrag: { grid: size, guides: false, spacing: false }
        }}
        onReady={setView}
        fitToViewOnLayout={{ padding: 60, extent: 'rendered' }}
      >
        {pattern !== 'off' && <GraphGrid pattern={pattern} size={size} />}
      </Graph>
      {picture && (
        <img
          src={picture}
          alt="Picture of the garden with its grid"
          style={{ display: 'block', maxWidth: '100%', margin: '12px auto' }}
        />
      )}
    </>
  )
}
