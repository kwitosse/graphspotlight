import { useRef, useState } from 'react'
import type { GraphRef } from '@graphspotlight/react'
import type { BuiltInNodeShape } from '@graphspotlight/renderer'
import { Chrome, Source } from './Chrome'
import { FitNodesToText, type FitControls } from './recipes/fit-nodes-to-text'
import source from './recipes/fit-nodes-to-text?raw'

export default {
  title: 'Nodes and edges/Labels',
  id: 'fit-nodes-to-text'
}

const shapes: readonly BuiltInNodeShape[] = [
  'rounded-rect',
  'pill',
  'ellipse',
  'hexagon'
]

export const FromLabel = {
  name: 'Size nodes to fit their text',
  render: function FitNodes() {
    const view = useRef<GraphRef>(null)
    const [controls, setControls] = useState<FitControls>({
      shape: 'rounded-rect',
      padding: 10,
      maxWidth: 160
    })
    const [webgl, setWebgl] = useState(false)
    const [exported, setExported] = useState('')
    const change = (next: Partial<FitControls>) =>
      setControls({ ...controls, ...next })

    return (
      <Chrome>
        <h1>Size nodes to fit their text</h1>
        <p>
          Each node is as large as its name needs. Layouts, edges, clicks and
          exports use that size.
        </p>
        <div className="catalog-controls">
          <label>
            Shape{' '}
            <select
              value={controls.shape}
              onChange={(event) =>
                change({ shape: event.currentTarget.value as BuiltInNodeShape })
              }
            >
              {shapes.map((shape) => (
                <option key={shape}>{shape}</option>
              ))}
            </select>
          </label>
          <label>
            Largest text width{' '}
            <input
              type="range"
              min={80}
              max={400}
              step={20}
              value={controls.maxWidth}
              onChange={(event) =>
                change({ maxWidth: Number(event.currentTarget.value) })
              }
            />
          </label>
          <label>
            Padding{' '}
            <input
              type="range"
              min={2}
              max={30}
              value={Number(controls.padding)}
              onChange={(event) =>
                change({ padding: Number(event.currentTarget.value) })
              }
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={controls.maxLines === 1}
              onChange={(event) =>
                change({
                  maxLines: event.currentTarget.checked ? 1 : undefined
                })
              }
            />{' '}
            One line only
          </label>
          <label>
            <input
              type="checkbox"
              checked={webgl}
              onChange={(event) => setWebgl(event.currentTarget.checked)}
            />{' '}
            Draw with WebGL
          </label>
          <button
            type="button"
            onClick={() =>
              setExported(
                view.current?.exportSvg({ scope: 'graph', scale: 1 })?.svg ?? ''
              )
            }
          >
            Export SVG
          </button>
        </div>
        <div className="catalog-preview" style={{ height: 420 }}>
          <FitNodesToText {...controls} webgl={webgl} view={view} />
        </div>
        {exported && (
          <img
            className="catalog-preview"
            alt="Exported graph"
            src={'data:image/svg+xml,' + encodeURIComponent(exported)}
          />
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
