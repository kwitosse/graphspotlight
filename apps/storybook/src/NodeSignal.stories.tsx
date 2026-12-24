import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountNodeSignal,
  signalLayerId,
  signalMessage,
  type SignalState
} from './recipes/node-signal'
import source from './recipes/node-signal?raw'

export default {
  id: 'node-signal',
  title: 'Nodes and edges/Badges and charts',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const phaseText = {
  ready: 'Ready for one synthetic acknowledgement.',
  active: signalMessage + ' Temporary contour active.',
  expired: signalMessage + ' Contour expired.',
  cancelled: signalMessage + ' Contour cancelled.',
  disposed: 'Graph disposed. Contour removed.'
}

const initial: SignalState = {
  phase: 'ready',
  motion: 'static',
  hovered: null,
  selection: [],
  frames: 0
}

export const AcknowledgeMessage = {
  name: 'Flash a message on a node',
  render: function AcknowledgeMessage() {
    const host = useRef<HTMLDivElement>(null)
    const handle = useRef<ReturnType<typeof mountNodeSignal>>()
    const [state, setState] = useState(initial)
    const [exports, setExports] = useState('')

    useEffect(() => {
      if (!host.current) return
      let mounted = true
      const graph = mountNodeSignal(host.current, (next) => {
        if (mounted) setState(next)
      })
      handle.current = graph
      return () => {
        mounted = false
        graph.destroy()
        handle.current = undefined
      }
    }, [])

    return (
      <Chrome>
        <h1>Flash a message on a node</h1>
        <p>
          Send a test message to Gateway and a dashed outline appears for a
          moment. Hover and selection keep their usual colors. With reduced
          motion, the outline stays still.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            aria-disabled={state.phase !== 'ready'}
            onClick={() => handle.current?.receive()}
          >
            Receive acknowledgement
          </button>
          <button
            type="button"
            disabled={state.phase !== 'active'}
            onClick={() => handle.current?.cancel()}
          >
            Cancel contour
          </button>
          <button
            type="button"
            disabled={state.phase === 'disposed'}
            onClick={() => handle.current?.zoom(1.25)}
          >
            Zoom 1.25×
          </button>
          <button
            type="button"
            disabled={state.phase === 'disposed'}
            onClick={() => handle.current?.destroy()}
          >
            Remove graph
          </button>
        </div>
        <div
          aria-label="Acknowledgement graph"
          role="region"
          className="catalog-preview catalog-canvas"
          ref={host}
          data-frames={state.frames}
          style={{ height: 250, overflow: 'hidden' }}
        />
        <p role="status" aria-label="Acknowledgement">
          {phaseText[state.phase]}{' '}
          {state.phase === 'active' &&
            (state.motion === 'pulse' ? 'Pulsing.' : 'Static.')}
        </p>
        <p aria-label="Graph interaction">
          Hover: {state.hovered ?? 'none'}. Selected:{' '}
          {state.selection.join(', ') || 'none'}.
        </p>
        <button
          type="button"
          disabled={state.phase === 'disposed'}
          onClick={() => {
            try {
              const { png, svg } = handle.current!.inspectExports()
              const omitted =
                png.omittedLayerIds?.includes(signalLayerId) &&
                svg.omittedLayerIds.includes(signalLayerId)
              setExports(
                omitted
                  ? 'PNG and SVG omitted the active HTML contour.'
                  : 'The export check found no active contour.'
              )
            } catch {
              setExports('Could not inspect PNG and SVG.')
            }
          }}
        >
          Inspect PNG and SVG
        </button>
        {exports && (
          <p role="status" aria-label="Last export check">
            {exports}
          </p>
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
