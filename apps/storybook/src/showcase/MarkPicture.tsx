import { useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { addWatermark, type WatermarkPosition } from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook } from './look'

const steps = ['Idea', 'Sketch', 'Prototype', 'Test', 'Launch']
const graph = {
  nodes: steps.map((id, index) => ({
    id,
    label: id,
    position: { x: index * 130 - 260, y: index % 2 ? 40 : -40 }
  })),
  edges: steps.slice(1).map((target, index) => ({
    id: target,
    source: steps[index]!,
    target
  }))
}
type Format = 'SVG' | 'PNG'
const places = {
  center: { text: 'DRAFT', position: 'center' },
  'bottom-right': { text: 'Plan of 3 May', position: 'bottom-right' }
} as const satisfies Partial<Record<WatermarkPosition, object>>
type Place = keyof typeof places

export function MarkPicture() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [place, setPlace] = useState<Place>('center')
  const [picture, setPicture] = useState({ url: '', format: '' })

  async function create(format: Format) {
    const options = {
      scope: 'graph',
      scale: 'fit',
      padding: 24,
      backgroundColor: getComputedStyle(document.querySelector('.surface')!)
        .backgroundColor
    } as const
    const { dataUrl } =
      format === 'SVG'
        ? addWatermark(view!.exportSvg(options)!, places[place])
        : await addWatermark(view!.exportImage(options)!, places[place])
    setPicture({ url: dataUrl, format })
  }

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Text"
          options={[
            { value: 'center', label: 'Large across' },
            { value: 'bottom-right', label: 'Small in a corner' }
          ]}
          value={place}
          onChange={setPlace}
        />
        {(['SVG', 'PNG'] as const).map((format) => (
          <button
            key={format}
            type="button"
            disabled={!view}
            onClick={() => void create(format)}
          >
            Create {format}
          </button>
        ))}
      </div>
      <Graph
        className="surface"
        style={{ height: 260 }}
        ariaLabel="Steps of a product"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        layout={null}
        onReady={setView}
        fitToViewOnLayout={{ padding: 40, extent: 'rendered' }}
      />
      {picture.url && (
        <img
          src={picture.url}
          alt={`${picture.format} picture with a watermark`}
          style={{ display: 'block', maxWidth: '100%', margin: '12px auto' }}
        />
      )}
    </>
  )
}
