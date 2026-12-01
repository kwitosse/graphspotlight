import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  createGraphExploration,
  type ExplorationItem,
  type ExplorationTarget,
  type GraphExploration,
  type GraphResultListRow,
  type GraphResultListState
} from '@graphspotlight/interactions'
import { effectScope, nextTick, ref } from 'vue'
import type { GraphSnapshot } from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphEngine,
  type GraphExtension
} from '@graphspotlight/engine'
import {
  createReactEdgeOverlayLayer,
  createReactHtmlNodeLayer,
  GraphResultList,
  type GraphResultListProps,
  type ReactEdgeOverlayVisual,
  type ReactHtmlNodeLayerOptions,
  reactPackageInfo,
  useGraphExtension as useReactExtension,
  useGraphSelector as useReactSelector
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type EdgeOverlayContext,
  type GraphLayer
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

function searchRow(item: ExplorationItem): GraphResultListRow {
  return {
    key: item.key,
    target: item.target,
    label: item.label,
    description: item.focused
      ? 'Focused on graph'
      : item.target.type === 'edge'
        ? 'Service link'
        : 'Service node',
    available: item.visible,
    unavailableReason: item.hiddenReason
  }
}

function orderedRow({
  key,
  label,
  target,
  description,
  ...status
}: GraphResultListRow) {
  return { key, label, target, description, ...status }
}

const trafficBadge: ReactEdgeOverlayVisual = {
  kind: 'html',
  component: TrafficOverlay,
  anchor: 0.45,
  interactive: true
}

const trafficMarker: ReactEdgeOverlayVisual = {
  kind: 'svg',
  anchor: 0.45,
  component: () => (
    <text x={4} y={12} aria-label="SVG traffic marker">
      Traffic
    </text>
  )
}

type CardAction = 'show cards' | 'move API' | 'rename API'

export function InspectBindingLifecycle() {
  const host = useRef<HTMLDivElement>(null)
  const explore = useRef<GraphExploration>()
  const workWithCards = useRef<(action: CardAction) => void>()
  const [resultState, setResults] = useState<GraphResultListState>({
    status: 'idle',
    message: 'Search the service graph.',
    rows: []
  })
  const [focused, setFocused] = useState('')
  const [cardReport, setCardReport] = useState('')
  const [engine, setEngine] = useState<GraphEngine | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [reactPhase, setReactPhase] = useState('disabled')
  const [overlayVisible, setOverlayVisible] = useState(true)
  const [svgOverlay, setSvgOverlay] = useState(false)
  const svgPolicy = useRef(false)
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
    const explorer = createGraphExploration(mounted, {
      edgeText: (edge) => (edge.id === 'traffic' ? 'Requests per minute' : '')
    })
    explore.current = explorer
    const renderRows = () => {
      const state = explorer.getState()
      setResults({
        status: state.stale ? 'stale' : state.visibleCount ? 'ready' : 'empty',
        message: state.announcement,
        rows: state.items.map((item) => orderedRow(searchRow(item)))
      })
    }
    const stopResults = explorer.subscribe(renderRows)
    let paints = 0
    const cardText = (node: {
      label?: string
      attributes: Readonly<Record<string, unknown>>
    }) =>
      typeof node.attributes.cardLabel === 'string'
        ? node.attributes.cardLabel
        : node.label
    const cardOptions: ReactHtmlNodeLayerOptions = {
      id: 'react-service-cards',
      measurements: mounted,
      shouldRender: (node) => node.id === 'api',
      estimatedSize: { width: 76, height: 24 },
      maxCardSize: { width: 180, height: 64 },
      createRoot(element) {
        const root = createRoot(element)
        return {
          render: (children) => root.render(children),
          unmount: () => queueMicrotask(() => root.unmount())
        }
      },
      getCardRenderKey: ({ node }) => cardText(node),
      renderCard({ node }) {
        paints++
        return <strong>{cardText(node)}</strong>
      }
    }
    const cardLayer: GraphLayer = createReactHtmlNodeLayer(cardOptions)
    const cards = renderer.addLayer(cardLayer, { enabled: false })
    workWithCards.current = (action) => {
      const previous = paints
      if (action === 'show cards') cards.enable()
      if (action === 'move API')
        mounted.store.updateNodePosition('api', { x: -82, y: 0 })
      if (action === 'rename API')
        mounted.store.updateNodeAttributes('api', { cardLabel: 'Gateway API' })
      mounted.render()
      setCardReport(
        action + ' · ' + String(paints - previous) + ' card renders'
      )
    }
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
        overlay: trafficBadge,
        override: (edge) => {
          if (edge.id !== 'traffic') return undefined
          if (!overlayPolicy.current) return null
          return svgPolicy.current ? trafficMarker : undefined
        },
        focusFallback: () => target
      })
    )
    mounted.render()
    setEngine(mounted)
    return () => {
      workWithCards.current = undefined
      explore.current = undefined
      stopResults()
      explorer.destroy()
      cards.dispose()
      handle.dispose()
      mounted.destroy()
    }
  }, [])

  const resultList: GraphResultListProps = {
    className: 'catalog-traffic-results',
    label: 'Traffic search results',
    state: resultState,
    onActivate(target: ExplorationTarget) {
      if (!explore.current?.focus(target) || !engine) return
      engine.render()
      const hit = engine.pickFocused()
      setFocused(
        hit?.type === 'node'
          ? String(hit.nodeId)
          : hit?.type === 'edge'
            ? String(hit.edgeId)
            : ''
      )
    }
  }
  return (
    <>
      <h2>React</h2>
      <label>
        <input
          type="checkbox"
          checked={svgOverlay}
          onChange={(event) => {
            svgPolicy.current = event.target.checked
            setSvgOverlay(event.target.checked)
            engine?.render()
          }}
        />{' '}
        SVG traffic marker
      </label>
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
      <details>
        <summary>Inspect a result and its companion card</summary>
        <label>
          Search traffic graph{' '}
          <input
            type="search"
            onChange={(event) => explore.current?.setQuery(event.target.value)}
          />
        </label>
        <GraphResultList {...resultList} />
        <p aria-label="Focused graph owner">{focused}</p>
        <div className="catalog-controls">
          <button
            type="button"
            onClick={() => workWithCards.current?.('show cards')}
          >
            Show the API card
          </button>
          <button
            type="button"
            onClick={() => workWithCards.current?.('move API')}
          >
            Move API without changing its card
          </button>
          <button
            type="button"
            onClick={() => workWithCards.current?.('rename API')}
          >
            Change API card label
          </button>
        </div>
        <p role="status" aria-label="Card render report">
          {cardReport}
        </p>
      </details>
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
