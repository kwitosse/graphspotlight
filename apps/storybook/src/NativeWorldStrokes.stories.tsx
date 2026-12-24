import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountNativeWorldStrokes } from './recipes/native-world-strokes'
import source from './recipes/native-world-strokes?raw'

export default {
  title: 'Nodes and edges/Edge drawing',
  id: 'native-world-strokes',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const CompareRenderers = {
  name: 'Compare line widths in Canvas and WebGL',
  render: function NativeWorldStrokes() {
    const surface = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<typeof mountNativeWorldStrokes> | null>(null)
    const [backend, setBackend] = useState<'canvas' | 'webgl'>('canvas')
    const [world, setWorld] = useState(true)
    const [zoom, setZoom] = useState(1)
    const [dashed, setDashed] = useState(false)
    const [paint, setPaint] = useState({ backend: 'canvas', edgeWidth: 7 })
    useEffect(() => {
      if (!surface.current) return
      demo.current = mountNativeWorldStrokes(surface.current, backend, world)
      return () => {
        demo.current?.destroy()
        demo.current = null
      }
    }, [backend, world])
    useEffect(() => {
      const scene = demo.current
      if (!scene) return
      scene.setZoom(zoom)
      scene.setDashed(dashed)
      setPaint({
        backend: scene.activeBackend(),
        edgeWidth: scene.edgeCssWidth()
      })
    }, [backend, world, zoom, dashed])

    return (
      <Chrome>
        <h1>Compare line widths in Canvas and WebGL</h1>
        <label>
          Renderer{' '}
          <select
            value={backend}
            onChange={(event) =>
              setBackend(event.target.value === 'webgl' ? 'webgl' : 'canvas')
            }
          >
            <option value="canvas">Canvas</option>
            <option value="webgl">WebGL</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={world}
            onChange={(event) => setWorld(event.target.checked)}
          />{' '}
          World stroke widths
        </label>
        <label>
          <input
            type="checkbox"
            checked={dashed}
            onChange={(event) => setDashed(event.target.checked)}
          />{' '}
          Dashed edge
        </label>
        <label>
          Zoom{' '}
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.01}
            value={zoom}
            onChange={(event) => setZoom(event.target.valueAsNumber)}
          />
        </label>
        <div
          ref={surface}
          aria-label="Native strokes graph"
          style={{ width: '100%', maxWidth: 520, height: 240 }}
        />
        <output aria-label="Native stroke status">
          {paint.backend === 'webgl' ? 'WebGL' : 'Canvas'} ·{' '}
          {paint.edgeWidth.toFixed(2)} CSS px edge stroke
        </output>
        <Source source={source} />
      </Chrome>
    )
  }
}
