import { useCallback, useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import type { BindingAction } from './recipes/binding-event-fixture'
import fixture from './recipes/binding-event-fixture?raw'
import { ReactEventBridge } from './recipes/react-event-bridge'
import reactSource from './recipes/react-event-bridge?raw'
import { mountVueEventBridge } from './recipes/vue-event-bridge'
import vueSource from './recipes/vue-event-bridge?raw'

export default {
  title: 'Frameworks and performance/Binding events',
  id: 'binding-events',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

type RecordItem = { kind: string; result: unknown }
type Command = (action: BindingAction) => Promise<void>

const commands: [BindingAction, string][] = [
  ['selection', 'Select both services'],
  ['viewport', 'Zoom the graph to 125%'],
  ['layout', 'Lay out both services'],
  ['clear', 'Clear selection and remembered positions']
]

function BindingEventInspector({ framework }: { framework: 'React' | 'Vue' }) {
  const host = useRef<HTMLDivElement>(null)
  const control = useRef<Command>()
  const [useFactory, setUseFactory] = useState(false)
  const [invalidInput, setInvalidInput] = useState(false)
  const [events, setEvents] = useState<RecordItem[]>([])
  const publish = useCallback((kind: string, result?: unknown) => {
    setEvents((current) => [...current.slice(-24), { kind, result }])
  }, [])
  const expose = useCallback((command: Command) => {
    control.current = command
  }, [])
  useEffect(() => {
    if (framework !== 'Vue' || !host.current) return
    const binding = mountVueEventBridge(host.current, publish)
    expose(binding.update)
    return () => {
      control.current = undefined
      binding.destroy()
    }
  }, [expose, framework, publish])

  return (
    <Chrome>
      <h1>Listen to graph events in {framework}</h1>
      <p>
        Move across the service graph, click a node or link, or drag a selected
        service. The event log shows the application record beside graph and
        pointer coordinates.
      </p>
      <div className="catalog-controls">
        {commands.map(([action, label]) => (
          <button
            type="button"
            key={action}
            onClick={() => void control.current?.(action)}
          >
            {label}
          </button>
        ))}
        <button type="button" onClick={() => setEvents([])}>
          Clear event log
        </button>
        {framework === 'Vue' && (
          <>
            <button
              type="button"
              onClick={() => void control.current?.('vue controlled')}
            >
              Control Vue selection and camera
            </button>
            <button
              type="button"
              onClick={() => void control.current?.('vue constrain')}
            >
              Limit Vue group dragging
            </button>
            <button
              type="button"
              onClick={() => void control.current?.('vue invalid')}
            >
              Try duplicate Vue input
            </button>
            <button
              type="button"
              onClick={() => void control.current?.('vue restore')}
            >
              Restore Vue input
            </button>
            <button
              type="button"
              onClick={() => void control.current?.('vue filter')}
            >
              Hide or show Storage
            </button>
            <button
              type="button"
              onClick={() => void control.current?.('vue locate')}
            >
              Center on Storage and take a picture
            </button>
          </>
        )}
        {framework === 'React' && (
          <button
            type="button"
            onClick={() => setInvalidInput((value) => !value)}
          >
            {invalidInput ? 'Restore graph input' : 'Try duplicate graph input'}
          </button>
        )}
        {framework === 'React' && (
          <label>
            <input
              type="checkbox"
              checked={useFactory}
              onChange={(event) => setUseFactory(event.target.checked)}
            />
            Use a renderer factory
          </label>
        )}
      </div>
      <section
        aria-label={framework + ' graph input canvas'}
        ref={host}
        style={{ height: 280 }}
      >
        {framework === 'React' && (
          <ReactEventBridge
            key={String(useFactory)}
            publish={publish}
            expose={expose}
            useFactory={useFactory}
            invalidInput={invalidInput}
          />
        )}
      </section>
      <pre role="status" tabIndex={0}>
        {JSON.stringify(events, null, 2)}
      </pre>
      <Source source={framework === 'React' ? reactSource : vueSource} />
      <details>
        <summary>Service graph fixture</summary>
        <pre>{fixture}</pre>
      </details>
    </Chrome>
  )
}

export const ReactEvents = {
  name: 'Listen to graph events in React',
  render: () => <BindingEventInspector framework="React" />
}
export const VueEvents = {
  name: 'Listen to graph events in Vue',
  render: () => <BindingEventInspector framework="Vue" />
}
