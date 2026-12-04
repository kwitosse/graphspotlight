import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountDomSourceOwnership,
  type DomSourceAction
} from './recipes/dom-source-ownership'
import source from './recipes/dom-source-ownership?raw'

export default {
  title: 'API reference/Playgrounds/Input ownership',
  id: 'dom-source-ownership'
}

const controls: [DomSourceAction, string][] = [
  ['read', 'Read overlay input policy'],
  ['preserve', 'Refresh and preserve'],
  ['replace', 'Replace the graph'],
  ['reset camera', 'Reset the camera'],
  ['native menus', 'Use native menu timing'],
  ['toggle edge paint', 'Toggle edge paint'],
  ['detach', 'Detach input'],
  ['attach', 'Attach input']
]

export const HandleRefresh = {
  name: 'Refresh a graph during DOM pointer capture',
  render: function HandleRefresh() {
    const host = useRef<HTMLDivElement>(null)
    const screen = useRef<ReturnType<typeof mountDomSourceOwnership>>()
    const [result, setResult] = useState<unknown>()
    useEffect(() => {
      if (!host.current) return
      const sample = mountDomSourceOwnership(host.current, setResult)
      screen.current = sample
      return () => {
        screen.current = undefined
        sample.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Refresh a graph during DOM pointer capture</h1>
        <p>
          Drag Gateway and press U before releasing it. The refresh waits for
          release and the node keeps its dropped position. Double-click the
          background to zoom, or scroll over the overlay control to pass only
          wheel input to the graph. Toggle edge paint to inspect its anchor
          visibility.
        </p>
        <div className="catalog-controls">
          {controls.map(([action, label]) => (
            <button
              key={action}
              type="button"
              onClick={() => screen.current?.update(action)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="DOM input ownership graph"
          tabIndex={0}
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
