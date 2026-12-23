import { useEffect, useMemo, useRef, useState } from 'react'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { Chrome, Source } from './Chrome'
import {
  compareGuidance,
  guidanceBody,
  guidanceSeeds,
  guidanceShapes,
  guidanceVariants,
  type GuidanceShape,
  type GuidanceVariant
} from './recipes/layout-guidance'
import source from './recipes/layout-guidance?raw'

export default {
  title: 'Layouts/Choosing a layout',
  id: 'layout-guidance',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

type Preview = GuidanceVariant | 'start'

export const CompareShapePresets = {
  name: 'Compare layouts on known shapes',
  render: function CompareShapePresets() {
    const [shape, setShape] = useState<GuidanceShape>('star')
    const [seed, setSeed] = useState<number>(guidanceSeeds[0])
    const [preview, setPreview] = useState<Preview>('preset')
    const surface = useRef<HTMLDivElement>(null)
    const comparison = useMemo(
      () => compareGuidance(shape, seed),
      [shape, seed]
    )
    const { preset, explanation } = guidanceShapes[shape]

    useEffect(() => {
      if (!surface.current) return
      const graph = comparison.graph
      const positions = comparison.results.find(
        ({ variant }) => variant === preview
      )?.positions
      const byId = new Map(positions?.map(({ id, position }) => [id, position]))
      const engine = createGraphEngine({
        graph: {
          edges: graph.edges,
          nodes: graph.nodes.map((node) => ({
            ...node,
            position: byId.get(node.id) ?? node.position
          }))
        },
        renderer: new CanvasGraphRenderer(),
        theme: {
          backgroundColor: '#f8fafc',
          node: {
            shape: 'square',
            radius: guidanceBody.width / 2,
            fill: '#2563eb',
            strokeWidth: 0
          },
          edge: {
            stroke: '#475569',
            strokeWidth: 1.6,
            arrow: { end: shape === 'tree' }
          },
          label: { fill: '#10243a' }
        }
      })
      engine.mount(surface.current)
      engine.fitToView({ padding: 28, extent: 'rendered' })
      engine.render()
      return () => engine.destroy()
    }, [comparison, preview, shape])

    return (
      <Chrome>
        <h1>Compare layouts on known shapes</h1>
        <p>
          Choose a known graph shape and compare three layouts from the same
          starting positions.
        </p>
        <div className="catalog-controls">
          <label>
            Fixture shape{' '}
            <select
              value={shape}
              onChange={(event) =>
                setShape(event.target.value as GuidanceShape)
              }
            >
              {Object.entries(guidanceShapes).map(([id, { name }]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fixture seed{' '}
            <select
              value={seed}
              onChange={(event) => setSeed(Number(event.target.value))}
            >
              {guidanceSeeds.map((seed) => (
                <option key={seed}>{seed}</option>
              ))}
            </select>
          </label>
          <label>
            Preview layout{' '}
            <select
              value={preview}
              onChange={(event) => setPreview(event.target.value as Preview)}
            >
              <option value="start">Starting positions</option>
              {Object.entries(guidanceVariants).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => {
              setShape('star')
              setSeed(guidanceSeeds[0])
              setPreview('preset')
            }}
          >
            Reset comparison
          </button>
        </div>
        <p role="status">
          <strong>{preset}.</strong> {explanation}
        </p>
        <div
          ref={surface}
          className="catalog-preview catalog-canvas"
          style={{ height: 300 }}
          role="region"
          aria-label="Layout preview"
        />
        <table
          aria-label="Layout comparison"
          style={{ borderSpacing: '8px 6px', textAlign: 'left', width: '100%' }}
        >
          <caption>
            Padded node overlaps and movement from the seeded start in world
            units. Smaller drift preserves more of the starting arrangement.
          </caption>
          <thead>
            <tr>
              <th scope="col">Layout</th>
              <th scope="col">Overlaps / {comparison.inputQuality.pairs}</th>
              <th scope="col">Mean drift</th>
              <th scope="col">Max drift</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Starting positions</th>
              <td>{comparison.inputQuality.overlaps}</td>
              <td>0.0</td>
              <td>0.0</td>
            </tr>
            {comparison.results.map(({ variant, quality }) => (
              <tr key={variant}>
                <th scope="row">
                  {variant === 'preset' ? preset : guidanceVariants[variant]}
                </th>
                <td>{quality.overlaps}</td>
                <td>{quality.meanDrift.toFixed(1)}</td>
                <td>{quality.maxDrift.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          The force tick counts set the work budget. A finished run can still
          have overlaps.
        </p>
        <details>
          <summary>Seeded input and coordinates</summary>
          <pre aria-label="Comparison data" tabIndex={0}>
            {JSON.stringify(comparison, null, 2)}
          </pre>
        </details>
        <p>
          <a href="../docs/guides/layout-guidance.html" target="_top">
            Measurement method and layout limits
          </a>
        </p>
        <Source source={source} />
      </Chrome>
    )
  }
}
