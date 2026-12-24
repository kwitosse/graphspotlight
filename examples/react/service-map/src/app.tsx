import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import {
  colorMode,
  watchColorMode
} from '../../../shared/product-appearance.js'
import { parseOtlp, readSpans } from './otlp'
import { assumeCapacities, computeLoads } from './load'
import { createSampleTraces, sampleCapacities } from './sample'
import {
  buildServiceMap,
  findOrigin,
  inWindow,
  measure,
  splitTime,
  type ServiceMap,
  type Trace
} from './service-map'
import { DetailPanel } from './detail-panel'
import { Icon } from './icon'
import { ServiceGraph, type Mode, type Selection } from './service-graph'
import { Timeline } from './timeline'

const sampleMap = buildServiceMap(readSpans([createSampleTraces()]))
const lastWindow = (map: ServiceMap) => splitTime(map, 6).length - 1

export function App() {
  const [source, setSource] = useState({
    id: 0,
    map: sampleMap,
    name: 'Sample shop'
  })
  const [windowIndex, setWindowIndex] = useState(() => lastWindow(sampleMap))
  const [selection, setSelection] = useState<Selection>(null)
  const [replay, setReplay] = useState<Trace | null>(null)
  const [mode, setMode] = useState<Mode>('health')
  const [traffic, setTraffic] = useState(1)
  // Capacities the user changed, on top of the assumed ones.
  const [changed, setChanged] = useState<ReadonlyMap<string, number>>(new Map())
  const [error, setError] = useState('')
  const dark = useDarkMode()

  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    panel.current?.scrollTo(0, 0)
  }, [selection])

  const { map } = source
  const windows = useMemo(() => splitTime(map, 6), [map])
  const window = windows[windowIndex] ?? windows[0]!

  const { calls, metrics, origin } = useMemo(() => {
    const calls = new Map(
      [...map.calls].map(([id, list]) => [
        id,
        list.filter(({ trace }) => inWindow(trace, window))
      ])
    )
    const ids = [...map.peers, ...map.connections].map(({ id }) => id)
    return {
      calls,
      metrics: new Map(
        ids.map((id) => [id, measure(calls.get(id) ?? [], window)])
      ),
      origin: findOrigin(map.traces.filter((trace) => inWindow(trace, window)))
    }
  }, [map, window])

  const assumed = useMemo(
    () =>
      assumeCapacities(
        map,
        windows,
        map === sampleMap ? sampleCapacities : undefined
      ),
    [map, windows]
  )
  const loads = useMemo(
    () =>
      computeLoads(
        map.connections,
        metrics,
        new Map([...assumed, ...changed]),
        traffic
      ),
    [map, metrics, assumed, changed, traffic]
  )

  function show(next: ServiceMap, name: string) {
    setSource(({ id }) => ({ id: id + 1, map: next, name }))
    setWindowIndex(lastWindow(next))
    setSelection(null)
    setReplay(null)
    setTraffic(1)
    setChanged(new Map())
    setError('')
  }
  async function open(file: File) {
    try {
      show(buildServiceMap(parseOtlp(await file.text())), file.name)
    } catch (reason) {
      setError(
        `Could not open ${file.name}. ${reason instanceof Error ? reason.message : ''}`
      )
    }
  }

  return (
    <div className="app">
      <header className="top" data-embed-hide>
        <div className="title">
          <h1>Find a failing dependency in your traces</h1>
          <p>
            {source.name} · {map.traces.length.toLocaleString('en')}{' '}
            OpenTelemetry traces
            {map === sampleMap && ', synthetic data'}, times in UTC
          </p>
        </div>
        <div className="actions">
          {map !== sampleMap && (
            <button
              className="button quiet"
              type="button"
              onClick={() => show(sampleMap, 'Sample shop')}
            >
              Back to sample
            </button>
          )}
          <label className="button primary">
            <Icon name="file" />
            Open OTLP JSON
            <input
              className="sr-only"
              type="file"
              accept=".json,.jsonl,application/json"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (file) void open(file)
              }}
            />
          </label>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </header>
      <main>
        <ServiceGraph
          key={source.id}
          map={map}
          metrics={metrics}
          calls={calls}
          mode={mode}
          loads={loads}
          traffic={traffic}
          onMode={setMode}
          onTraffic={setTraffic}
          selection={selection}
          replay={replay}
          dark={dark}
          onReplay={setReplay}
          onSelect={setSelection}
        />
        <Timeline
          traces={map.traces}
          windows={windows}
          current={windowIndex}
          onChange={(index) => {
            setWindowIndex(index)
            setReplay(null)
          }}
        />
      </main>
      <aside ref={panel} aria-label="Details" tabIndex={-1}>
        <DetailPanel
          onPlay={setReplay}
          mode={mode}
          loads={loads}
          onCapacity={(id, value) =>
            setChanged((before) => new Map(before).set(id, value))
          }
          map={map}
          metrics={metrics}
          calls={calls}
          origin={origin}
          window={window}
          selection={selection}
          onSelect={(next) => {
            setSelection(next)
            // The pressed button disappears, so keep keyboard focus in here.
            panel.current?.focus()
          }}
        />
      </aside>
    </div>
  )
}

const root = document.documentElement
/** Follows the appearance control of the site, or the system without it. */
function useDarkMode() {
  return useSyncExternalStore(
    (notify) => watchColorMode(root, notify),
    () => colorMode(root) === 'dark'
  )
}
