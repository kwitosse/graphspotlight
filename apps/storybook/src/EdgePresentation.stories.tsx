import { useEffect, useMemo, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  paintPresentation,
  preparePresentation,
  presentationHit,
  type CrossingCase
} from './recipes/edge-presentation'
import source from './recipes/edge-presentation?raw'

export default {
  title: 'Style and render/Inspect edge geometry',
  id: 'edge-presentation'
}

export const CrossingsAndMarkers = {
  name: 'Inspect edge crossings, markers and label anchors',
  render: function EdgePresentation() {
    const [mode, setMode] = useState<CrossingCase>('bridged')
    const [dashed, setDashed] = useState(false)
    const [hit, setHit] = useState(false)
    const [trace, setTrace] = useState<ReturnType<typeof paintPresentation>>()
    const canvas = useRef<HTMLCanvasElement>(null)
    const result = useMemo(
      () => preparePresentation(mode, dashed),
      [mode, dashed]
    )
    useEffect(() => {
      if (canvas.current) setTrace(paintPresentation(canvas.current, result))
    }, [result])
    return (
      <Chrome>
        <h1>Inspect edge crossings, markers and label anchors</h1>
        <p>
          Compare two crossing service links in the Canvas. Inspect their SVG
          paths, markers and label anchor positions.
        </p>
        <label>
          Crossing policy{' '}
          <select
            value={mode}
            onChange={(event) => {
              setMode(event.target.value as CrossingCase)
              setHit(false)
            }}
          >
            <option value="bridged">Draw crossing bridge</option>
            <option value="limited">One-edge budget</option>
            <option value="minimum zoom">Below required zoom</option>
            <option value="off">Disable bridges</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={dashed}
            onChange={(event) => setDashed(event.target.checked)}
          />{' '}
          Dashes with diamond marker
        </label>
        <canvas
          aria-label="Crossing service links"
          ref={canvas}
          width={400}
          height={300}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            setHit(
              presentationHit(result, {
                x: ((event.clientX - rect.left) * 400) / rect.width,
                y: ((event.clientY - rect.top) * 300) / rect.height
              })
            )
          }}
        />
        <p>
          {hit ? 'Bridge hit' : 'Click near the bridge to check hit testing.'}
        </p>
        <pre role="status" tabIndex={0}>
          {JSON.stringify({ ...result.summaries, canvasTrace: trace }, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
