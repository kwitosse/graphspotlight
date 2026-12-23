import { useEffect, useRef, useState } from 'react'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import { Chrome, Source } from './Chrome'
import { densityContourGraph } from './recipes/density-contour-fixture'
import {
  coreContour,
  createDensityContours,
  outerContour,
  type DensityFrame,
  type DensityMode
} from './recipes/density-contours'
import source from './recipes/density-contours?raw'

export default {
  title: 'Interaction and filtering/Minimap and overview',
  id: 'density-contours',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const CompareHotspots = {
  name: 'Show dense areas as contours or cells',
  render: function CompareDensity() {
    const host = useRef<HTMLDivElement>(null)
    const controls = useRef<{
      setMode: (mode: DensityMode) => void
      setCoreLevel: (next: number) => void
      zoom: () => void
      reset: () => void
    }>()
    const [mode, setMode] = useState<DensityMode>('contours')
    const [coreLevel, setCoreLevel] = useState(8)
    const [density, setDensity] = useState<DensityFrame>()
    const [picked, setPicked] = useState('None')
    const [selected, setSelected] = useState('None')

    useEffect(() => {
      const surface = host.current
      if (!surface) return
      const renderer = new CanvasGraphRenderer()
      const graph = densityContourGraph()
      const camera = { center: { x: 0, y: 16 }, zoom: 0.75 }
      const engine = createGraphEngine({
        graph,
        renderer,
        viewport: createViewport({ ...camera, maxZoom: 8 }),
        theme: {
          backgroundColor: '#f9faf7',
          node: { fill: '#334561', strokeWidth: 0, radius: 1.8 },
          edge: {
            stroke: '#8999ad',
            strokeWidth: 1,
            opacity: 0.5,
            arrow: { end: false }
          },
          label: { fill: '#25344c' }
        },
        styleRules: {
          nodes: [
            {
              id: 'hubs',
              when: (node) => Boolean(node.label),
              appearance: { node: { radius: 5, fill: '#25344c' } }
            }
          ]
        }
      })
      const contours = createDensityContours(setDensity)
      const layer = renderer.addLayer(contours.layer)
      engine.mount(surface)
      const detach = attachGraphInput(surface, engine, renderer, {
        policy: { drag: false },
        onClick(hit) {
          setPicked(
            hit?.type === 'node'
              ? `Node ${hit.nodeId}`
              : hit?.type === 'edge'
                ? `Edge ${hit.edgeId}`
                : 'Canvas'
          )
        },
        onSelectionChange(selection) {
          engine.setInteractionState(selection)
          setSelected(
            [...selection.selectedNodeIds, ...selection.selectedEdgeIds].join(
              ', '
            ) || 'None'
          )
        }
      })
      controls.current = {
        setMode(next) {
          contours.setMode(next)
          engine.render()
        },
        setCoreLevel(next) {
          contours.setCoreLevel(next)
          engine.render()
        },
        zoom() {
          engine.setViewport({ zoom: engine.getViewport().zoom * 2 })
        },
        reset() {
          engine.setViewport(camera)
        }
      }
      engine.render()
      return () => {
        controls.current = undefined
        detach()
        layer.dispose()
        engine.destroy()
      }
    }, [])

    return (
      <Chrome>
        <h1>Show dense areas as contours or cells</h1>
        <p>
          Two districts have dense centers with an empty gap between them. Use
          contours to follow each hotspot’s extent, then raise the core
          threshold to 12 to see that only the west district still has a core at
          overview zoom. Switch to density cells to compare individual bins.
        </p>
        <div className="catalog-controls">
          <label>
            Density view{' '}
            <select
              value={mode}
              onChange={(event) => {
                const next = event.target.value as DensityMode
                setMode(next)
                controls.current?.setMode(next)
              }}
            >
              <option value="contours">Contours</option>
              <option value="cells">Density cells</option>
              <option value="graph">Graph only</option>
            </select>
          </label>
          <label>
            Core threshold{' '}
            <select
              value={coreLevel}
              disabled={mode !== 'contours'}
              onChange={(event) => {
                const next = Number(event.target.value)
                setCoreLevel(next)
                controls.current?.setCoreLevel(next)
              }}
            >
              {[8, 12, 16, 20].map((level) => (
                <option key={level} value={level}>
                  {level} nodes per cell
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => controls.current?.zoom()}>
            Zoom in
          </button>
          <button type="button" onClick={() => controls.current?.reset()}>
            Reset camera
          </button>
        </div>
        {density?.mode === 'cells' ? (
          <p>Darker cells contain more nodes.</p>
        ) : density?.mode === 'contours' ? (
          <ul aria-label="Contour legend">
            {density.outer && (
              <li>
                <LegendLine color={outerContour.color} style="dashed" /> Dashed
                outline at {outerContour.level} nodes per cell
              </li>
            )}
            {density.coreLevel !== null && (
              <li>
                <LegendLine color={coreContour.color} style="solid" /> Solid
                core at {density.coreLevel} nodes per cell
              </li>
            )}
          </ul>
        ) : null}
        <div className="catalog-preview catalog-canvas">
          <div
            ref={host}
            role="region"
            aria-label="Two-district graph"
            aria-describedby="density-contour-result"
            tabIndex={0}
            style={{ width: '100%', height: '100%' }}
          />
        </div>
        <p id="density-contour-result" role="status">
          {density?.message}
        </p>
        <p role="status">
          Picked {picked}. Selected {selected}.
        </p>
        <Source source={source} label="Copy the Canvas density recipe" />
      </Chrome>
    )
  }
}

function LegendLine({
  color,
  style
}: {
  color: string
  style: 'dashed' | 'solid'
}) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width: '1.8em',
        verticalAlign: 'middle',
        borderTop: `3px ${style} ${color}`,
        boxShadow: '0 -1px #f9faf7'
      }}
    />
  )
}
