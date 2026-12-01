import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { effectScope, nextTick, ref } from 'vue'
import type { GraphSnapshot } from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphEngine,
  type GraphExtension
} from '@graphspotlight/engine'
import {
  createReactEdgeOverlayLayer,
  reactPackageInfo,
  useGraphExtension as useReactExtension,
  useGraphSelector as useReactSelector
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type EdgeOverlayContext
} from '@graphspotlight/renderer'
import {
  resolveInteractionOptions,
  useGraphExtension as useVueExtension,
  useGraphSelector as useVueSelector,
  vuePackageDependencies,
  vuePackageInfo,
  vuePackageName,
  type GraphInteractionOptions
} from '@graphspotlight/vue'

const graph = {
  nodes: [
    { id: 'api', label: 'API', position: { x: -100, y: 0 } },
    { id: 'storage', label: 'Storage', position: { x: 100, y: 0 } }
  ],
  edges: [
    { id: 'traffic', label: 'Daily requests', source: 'api', target: 'storage' }
  ]
}

function activeServiceSummary(snapshot: GraphSnapshot | null) {
  return { count: snapshot?.nodes.length ?? 0 }
}

const byCount = (before: { count: number }, after: { count: number }) =>
  before.count === after.count

function ownedExtension(
  id: string,
  observe: (phase: string) => void
): GraphExtension {
  return {
    id,
    category: 'behavior',
    activate({ engine, signal, onCleanup }) {
      observe('active')
      const stop = engine.on('graph:changed', () =>
        observe(signal.aborted ? 'cancelled' : 'observed edit')
      )
      onCleanup(stop)
      onCleanup(() => observe(signal.aborted ? 'cleaned up' : 'released'))
    },
    dispose() {
      observe('disposed')
    }
  }
}

function TrafficOverlay({
  edge,
  anchor,
  path,
  snapshot,
  signal,
  invalidate
}: EdgeOverlayContext) {
  const [revealed, setRevealed] = useState(false)
  return (
    <button
      type="button"
      disabled={signal.aborted}
      onClick={() => {
        setRevealed((previous) => !previous)
        invalidate()
      }}
      title={path}
    >
      {revealed
        ? edge.label +
          ' · ' +
          snapshot.edges.length +
          ' link · x=' +
          Math.round(anchor.x)
        : 'Inspect traffic overlay'}
    </button>
  )
}

export function InspectBindingLifecycle() {
  const host = useRef<HTMLDivElement>(null)
  const [engine, setEngine] = useState<GraphEngine | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [reactPhase, setReactPhase] = useState('disabled')
  const [overlayVisible, setOverlayVisible] = useState(true)
  const overlayPolicy = useRef(true)
  const selected = useReactSelector(engine, activeServiceSummary, {
    isEqual: byCount
  })
  const factory = useRef(() =>
    ownedExtension('react-service-audit', setReactPhase)
  ).current
  useReactExtension(engine, factory, { enabled })

  useEffect(() => {
    if (!host.current) return
    const target = host.current
    const renderer = new CanvasGraphRenderer()
    const mounted = createGraphEngine({ renderer, graph })
    mounted.mount(target)
    const handle = renderer.addLayer(
      createReactEdgeOverlayLayer({
        id: 'react-request-badge',
        createRoot(element) {
          const root = createRoot(element)
          return {
            render: (children) => root.render(children),
            unmount: () => queueMicrotask(() => root.unmount())
          }
        },
        overlay: {
          kind: 'html',
          component: TrafficOverlay,
          anchor: 0.45,
          interactive: true
        },
        override: (edge) =>
          edge.id === 'traffic' && !overlayPolicy.current ? null : undefined,
        focusFallback: () => target
      })
    )
    mounted.render()
    setEngine(mounted)
    return () => {
      handle.dispose()
      mounted.destroy()
    }
  }, [])

  return (
    <>
      <h2>React</h2>
      <p>
        {reactPackageInfo.name} · {reactPackageInfo.area}
      </p>
      <div className="catalog-controls">
        <label>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />{' '}
          Enable React extension
        </label>
        <button
          type="button"
          onClick={() => {
            if (engine && !engine.store.getNode('audit'))
              engine.store.addNode({ id: 'audit', position: { x: 0, y: 70 } })
          }}
        >
          Add monitored service
        </button>
        <button
          type="button"
          onClick={() => {
            overlayPolicy.current = !overlayPolicy.current
            setOverlayVisible(overlayPolicy.current)
            engine?.render()
          }}
        >
          {overlayVisible ? 'Hide traffic overlay' : 'Show traffic overlay'}
        </button>
      </div>
      <div
        ref={host}
        className="catalog-preview catalog-canvas"
        role="group"
        tabIndex={0}
        aria-label="React traffic graph"
      />
      <p role="status" aria-label="React binding readout">
        {selected.count} services · {reactPhase}
      </p>
      <VueLifecycle />
    </>
  )
}

function startVueAudit(observe: (message: string) => void) {
  const scope = effectScope()
  const engine = createGraphEngine({ graph })
  const enabled = ref(false)
  let phase = 'disabled'
  const state = scope.run(() => ({
    handle: useVueExtension(
      engine,
      () =>
        ownedExtension('vue-service-audit', (message) => {
          phase = message
        }),
      { enabled }
    ),
    selected: useVueSelector(engine, activeServiceSummary, { isEqual: byCount })
  }))
  if (!state) throw new Error('Could not start Vue scope.')
  const report = () =>
    observe(
      state.selected.value.count +
        ' services · ' +
        phase +
        (state.handle.value?.enabled ? ' · enabled' : '')
    )
  report()
  return {
    async toggle(on: boolean) {
      enabled.value = on
      await nextTick()
      report()
    },
    async change() {
      if (!engine.store.getNode('audit')) engine.store.addNode({ id: 'audit' })
      await nextTick()
      report()
    },
    dispose() {
      scope.stop()
      engine.destroy()
    }
  }
}

function VueLifecycle() {
  const [message, setMessage] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [interactive, setInteractive] = useState(true)
  const audit = useRef<ReturnType<typeof startVueAudit>>()
  useEffect(() => {
    const mounted = startVueAudit(setMessage)
    audit.current = mounted
    return () => {
      audit.current = undefined
      mounted.dispose()
    }
  }, [])
  const custom: GraphInteractionOptions = { drag: false, pan: true, zoom: true }
  const { click, hover, selection, drag, pan, zoom, touch } =
    resolveInteractionOptions(interactive ? custom : false)
  return (
    <>
      <h2>Vue</h2>
      <details>
        <summary>Vue package and dependencies</summary>
        <p>
          {vuePackageName} · {vuePackageInfo.area}
        </p>
        <ul>
          {vuePackageDependencies.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </details>
      <div className="catalog-controls">
        <label>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => {
              setEnabled(event.target.checked)
              void audit.current?.toggle(event.target.checked)
            }}
          />{' '}
          Enable Vue extension
        </label>
        <button type="button" onClick={() => void audit.current?.change()}>
          Add Vue service
        </button>
        <label>
          <input
            type="checkbox"
            checked={interactive}
            onChange={(event) => setInteractive(event.target.checked)}
          />{' '}
          Allow Vue interaction policy
        </label>
      </div>
      <p role="status" aria-label="Vue binding readout">
        {message}
      </p>
      <pre aria-label="Resolved Vue interaction policy" tabIndex={0}>
        {JSON.stringify(
          { click, hover, selection, drag, pan, zoom, touch },
          null,
          2
        )}
      </pre>
    </>
  )
}
