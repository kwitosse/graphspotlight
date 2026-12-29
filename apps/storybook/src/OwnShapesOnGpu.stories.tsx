import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountOwnShapes } from './recipes/own-shapes-on-gpu'
import source from './recipes/own-shapes-on-gpu?raw'

export default {
  title: 'Nodes and edges/Own shapes with WebGL',
  id: 'own-shapes-on-gpu'
}

export const DrawOwnShapes = {
  name: 'Draw your own shapes with WebGL',
  render: function DrawOwnShapes() {
    const host = useRef<HTMLDivElement>(null)
    const sample = useRef<ReturnType<typeof mountOwnShapes>>()
    const [result, setResult] = useState<unknown>()
    const [saved, setSaved] = useState<unknown>()
    useEffect(() => {
      if (!host.current) return
      const shapes = mountOwnShapes(host.current, setResult)
      sample.current = shapes
      return () => {
        sample.current = undefined
        shapes.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Draw your own shapes with WebGL</h1>
        <p>
          The databases, the arrows along edges and the dashes are drawn once
          into a texture, so 2,400 nodes stay quick while you pan and zoom.
          Canvas and exported images show the same drawings.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => sample.current?.show('webgl')}>
            Draw with WebGL
          </button>
          <button type="button" onClick={() => sample.current?.show('canvas')}>
            Draw with Canvas
          </button>
          <button type="button" onClick={() => sample.current?.changeLids()}>
            Change the color of the lids
          </button>
          <button
            type="button"
            onClick={() => setSaved(sample.current?.save())}
          >
            Export PNG
          </button>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Graph with own shapes"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify({ ...(result as object), saved }, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
