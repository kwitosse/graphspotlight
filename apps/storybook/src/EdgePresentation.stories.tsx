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
  title: 'Nodes and edges/Edge routing',
  id: 'edge-presentation',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const CrossingsAndMarkers = {
  name: 'Show edge crossings and arrowheads',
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
        <h1>Show edge crossings and arrowheads</h1>
        <p>
          Two service links cross in the graph. See how the crossing, the
          arrowheads and the label positions are drawn, and read the matching
          SVG paths.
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
          style={{ maxWidth: '100%', height: 'auto' }}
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
