import type { GraphId, RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  For,
  Show,
  batch,
  createEffect,
  createSignal,
  on,
  onCleanup,
  onMount
} from 'solid-js'
import { render } from 'solid-js/web'
import './style.css'

const initial = {
  nodes: [
    { id: 'gateway', label: 'Gateway', position: { x: -85, y: -36 } },
    { id: 'queue', label: 'Queue', position: { x: 0, y: 0 } },
    { id: 'ledger', label: 'Ledger', position: { x: 85, y: -36 } }
  ],
  edges: [
    { id: 'route', source: 'gateway', target: 'queue' },
    { id: 'write', source: 'queue', target: 'ledger' }
  ]
} satisfies RawGraph
const withCache: RawGraph = {
  nodes: [
    ...initial.nodes,
    { id: 'cache', label: 'Cache', position: { x: 72, y: 58 } }
  ],
  edges: [...initial.edges, { id: 'warm', source: 'queue', target: 'cache' }]
}

interface SurfaceProps {
  graph: RawGraph
  selected: GraphId | undefined
  onChoose: (id: GraphId | undefined) => void
  focusRequest: Readonly<{ id: GraphId }> | undefined
}

// The Solid owner creates one renderer, engine and input attachment.
function GraphSurface(props: SurfaceProps) {
  let surface!: HTMLDivElement
  onMount(() => {
    const renderer = new CanvasGraphRenderer()
    const engine = createGraphEngine({
      graph: props.graph,
      renderer
    })
    let detachInput = () => {}
    onCleanup(() => {
      try {
        detachInput()
      } finally {
        engine.destroy()
      }
    })
    engine.mount(surface)
    const input = attachGraphInput(surface, engine, renderer, {
      policy: { drag: false },
      selectionControlled: true,
      onSelectionChange: ({ selectedNodeIds }) =>
        props.onChoose(selectedNodeIds[0])
    })
    detachInput = input

    createEffect(
      on(
        () => props.graph,
        (graph) => input.updateGraph(graph),
        { defer: true }
      )
    )
    createEffect(() => {
      const id = props.selected
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: id === undefined ? [] : [id]
      })
    })
    createEffect(
      on(
        () => props.focusRequest,
        (request) => {
          if (!request) return
          const node = engine
            .snapshot()
            .nodes.find((candidate) => candidate.id === request.id)
          if (!node?.position) return
          engine.setViewport({ center: node.position })
          engine.setInteractionState({
            ...engine.getInteractionState(),
            focusedNodeId: node.id
          })
          surface.focus({ preventScroll: true })
        },
        { defer: true }
      )
    )
  })
  return (
    <div
      ref={surface}
      data-solid-surface
      role="region"
      aria-label="Service graph"
      tabindex={0}
    />
  )
}

function App() {
  let host!: HTMLElement
  const [graph, setGraph] = createSignal<RawGraph>(initial)
  const [selected, setSelected] = createSignal<GraphId>()
  const [focusRequest, setFocusRequest] =
    createSignal<Readonly<{ id: GraphId }>>()
  const [mounted, setMounted] = createSignal(true)
  const service = () => graph().nodes.find((node) => node.id === selected())

  function toggleCache() {
    const next = graph() === initial ? withCache : initial
    batch(() => {
      setGraph(next)
      if (!next.nodes.some((node) => node.id === selected()))
        setSelected(undefined)
    })
  }

  function acceptGraphSelection(id: GraphId | undefined) {
    setSelected(id)
    host.dispatchEvent(
      new CustomEvent('solid-graph-selection', {
        detail: { id },
        bubbles: true
      })
    )
  }

  function focusSelected() {
    const id = selected()
    if (id !== undefined) setFocusRequest({ id })
  }

  return (
    <main ref={host}>
      <header>
        <h1>Service graph</h1>
        <p>Add the cache or select a service from the graph or the list.</p>
      </header>
      <div class="toolbar">
        <button type="button" onClick={toggleCache}>
          {graph() === initial ? 'Add cache' : 'Remove cache'}
        </button>
        <button
          type="button"
          disabled={!mounted() || !service()}
          onClick={focusSelected}
        >
          Focus selected service
        </button>
        <button type="button" onClick={() => setMounted(!mounted())}>
          {mounted() ? 'Unmount graph' : 'Mount graph'}
        </button>
      </div>
      <div class="workspace">
        <Show when={mounted()} fallback={<p>Graph is unmounted.</p>}>
          <GraphSurface
            graph={graph()}
            selected={selected()}
            onChoose={acceptGraphSelection}
            focusRequest={focusRequest()}
          />
        </Show>
        <section aria-label="Services">
          <h2>Services</h2>
          <ul>
            <For each={graph().nodes}>
              {(node) => (
                <li>
                  <button
                    type="button"
                    aria-pressed={node.id === selected()}
                    onClick={() => setSelected(node.id)}
                  >
                    {node.label}
                  </button>
                </li>
              )}
            </For>
          </ul>
          <p role="status">
            {service()
              ? 'Selected: ' + service()?.label
              : 'No service selected'}
          </p>
        </section>
      </div>
    </main>
  )
}

const dispose = render(() => <App />, document.getElementById('app')!)
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) dispose()
})
