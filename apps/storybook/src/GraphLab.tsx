import { useEffect, useRef, useState } from 'react'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  createWaterpipeEdgeVisual
} from '@graphspotlight/renderer'
import {
  addServiceMarks,
  networkStates,
  storageTeal,
  serviceBlue
} from '../../../examples/shared/quick-start'
import { Source } from './Chrome'

type Traffic = { live: number; forecast: number }
type Metric = keyof Traffic
const services = [
  { id: 'gateway', label: 'Gateway', position: { x: -130, y: -30 } },
  { id: 'orders', label: 'Orders', position: { x: 0, y: -30 } },
  { id: 'payment', label: 'Payments', position: { x: 130, y: -30 } },
  { id: 'archive', label: 'Archive', position: { x: 0, y: 66 } }
]
const initialTraffic: Traffic = { live: 72, forecast: 40 }
const link = 'orders-to-payments'

function mountLab(
  host: HTMLElement,
  select: (id: string) => void,
  pipes: boolean
) {
  const renderer = new CanvasGraphRenderer<unknown, Traffic>({
    labels: { mode: 'all', nodeGap: 8 }
  })
  addServiceMarks(renderer)
  const engine = createGraphEngine({
    theme: { backgroundColor: 'transparent' },
    interactionStyles: networkStates,
    renderer,
    viewport: createViewport({ maxZoom: 1.65 }),
    graph: {
      nodes: services,
      edges: [
        {
          id: 'request',
          source: 'gateway',
          target: 'orders',
          data: { live: 85, forecast: 65 }
        },
        { id: link, source: 'orders', target: 'payment', data: initialTraffic },
        {
          id: 'audit',
          source: 'orders',
          target: 'archive',
          data: { live: 38, forecast: 28 }
        }
      ]
    }
  })
  const fit = () => {
    engine.resize({ width: host.clientWidth, height: host.clientHeight })
    engine.fitToView({
      padding: host.clientWidth < 410 ? 27 : 40,
      extent: 'rendered'
    })
  }
  const theme = () => {
    const dark =
      host.ownerDocument.documentElement.dataset.graphoraTheme === 'dark'
    engine.setStyleRules({
      nodes: [
        {
          id: 'node-colors',
          appearance: {
            node: {
              radius: 22,
              fill: pipes ? (dark ? '#174c64' : '#0f4661') : serviceBlue,
              stroke: pipes
                ? dark
                  ? '#8cbece'
                  : '#0b3046'
                : dark
                  ? '#d5e1ff'
                  : '#ffffff',
              strokeWidth: 2
            },
            label: {
              fill: dark ? '#f1f5fb' : '#152440',
              backgroundFill: getComputedStyle(host)
                .getPropertyValue('--product-subtle')
                .trim(),
              fontFamily: 'system-ui',
              fontSize: 14,
              fontWeight: '600'
            }
          }
        },
        {
          id: 'storage',
          when: (node) => node.id === 'archive',
          appearance: { node: { fill: storageTeal } }
        }
      ],
      edges: [
        {
          id: 'edge-colors',
          appearance: {
            edge: {
              stroke: dark ? '#aebfdf' : '#536586',
              strokeWidth: 2,
              arrow: { end: true, size: 9 }
            }
          }
        }
      ]
    })
  }
  engine.mount(host)
  theme()
  fit()
  const resize = new ResizeObserver(fit)
  resize.observe(host)
  const appearance = new MutationObserver(theme)
  appearance.observe(host.ownerDocument.documentElement, {
    attributeFilter: ['data-graphora-theme']
  })
  const detach = attachGraphInput(host, engine, renderer, {
    onSelectionChange(selection) {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        ...selection
      })
      select(String(selection.selectedNodeIds[0] ?? ''))
    }
  })
  return {
    select(id: string) {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: [id],
        selectedEdgeIds: []
      })
      select(id)
    },
    apply(traffic: Traffic, metric: Metric, width: number) {
      if (!pipes) return
      engine.store.updateEdgeData(link, traffic)
      renderer.setVisuals({
        edge: createWaterpipeEdgeVisual<unknown, Traffic>({
          utilization: metric,
          width
        })
      })
      engine.render()
    },
    close() {
      resize.disconnect()
      appearance.disconnect()
      detach()
      engine.destroy()
    }
  }
}

export function GraphLab({ pipes = false }: { pipes?: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const graph = useRef<ReturnType<typeof mountLab>>()
  const [selected, select] = useState('')
  const [rawQuery, setQuery] = useState('')
  const [traffic, setTraffic] = useState(initialTraffic)
  const [metric, setMetric] = useState<Metric>('live')
  const [width, setWidth] = useState(18)
  const [version, reset] = useState(0)
  useEffect(() => {
    if (!host.current) return
    const lab = mountLab(host.current, select, pipes)
    graph.current = lab
    return () => {
      graph.current = undefined
      lab.close()
    }
  }, [pipes, version])
  useEffect(
    () => graph.current?.apply(traffic, metric, width),
    [traffic, metric, width, version]
  )

  const query = rawQuery.trim().toLowerCase()
  const matched = services.filter(({ label }) =>
    label.toLowerCase().includes(query)
  )
  const service = services.find(({ id }) => id === selected)

  return (
    <section
      className="graph-lab"
      aria-label={
        pipes ? 'Waterpipe playground' : 'Service dependency playground'
      }
    >
      <div className="graph-lab-surface">
        <div
          ref={host}
          className="graph-lab-canvas"
          role="group"
          aria-label={
            pipes ? 'Interactive Waterpipe graph' : 'Interactive service graph'
          }
        />
        {pipes && (
          <output
            className="graph-lab-reading"
            aria-label="Orders to Payments utilization"
          >
            {traffic[metric]}%
          </output>
        )}
      </div>
      <div className="graph-lab-controls">
        {pipes ? (
          <>
            <strong>Orders → Payments</strong>
            <label>
              Utilization property
              <select
                value={metric}
                onChange={(event) =>
                  setMetric(event.target.value === 'live' ? 'live' : 'forecast')
                }
              >
                <option value="live">Live traffic</option>
                <option value="forecast">Forecast</option>
              </select>
            </label>
            <label htmlFor="traffic-utilization">
              Utilization <output>{traffic[metric]}%</output>
              <input
                id="traffic-utilization"
                type="range"
                min="0"
                max="100"
                value={traffic[metric]}
                onChange={(event) =>
                  setTraffic({
                    ...traffic,
                    [metric]: event.target.valueAsNumber
                  })
                }
              />
            </label>
            <label htmlFor="traffic-width">
              Maximum width <output>{width} px</output>
              <input
                id="traffic-width"
                type="range"
                min="6"
                max="28"
                value={width}
                onChange={(event) => setWidth(event.target.valueAsNumber)}
              />
            </label>
          </>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (matched[0] && query) graph.current?.select(matched[0].id)
            }}
          >
            <label htmlFor="service-search">Find a service</label>
            <input
              id="service-search"
              type="search"
              value={rawQuery}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Payments"
            />
            {query && (
              <ul className="graph-lab-matches">
                {matched.map(({ id, label }) => (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => graph.current?.select(id)}
                    >
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p role="status">
              {service
                ? service.label + ' selected'
                : query && !matched.length
                  ? 'No matching services'
                  : 'Select a node to inspect it.'}
            </p>
          </form>
        )}
        <button
          type="button"
          onClick={() => {
            setTraffic(initialTraffic)
            setWidth(18)
            setMetric('live')
            setQuery('')
            select('')
            reset((current) => current + 1)
          }}
        >
          Reset graph
        </button>
      </div>
      {pipes && (
        <Source
          label="Waterpipe configuration"
          source={`import { createWaterpipeEdgeVisual } from '@graphspotlight/renderer'

type LinkTraffic = { live: number; forecast: number }
const edge = createWaterpipeEdgeVisual<unknown, LinkTraffic>({
  utilization: '${metric}',
  width: ${width}
})

// Use this data on the Orders to Payments edge.
const traffic: LinkTraffic = { live: ${traffic.live}, forecast: ${traffic.forecast} }

// Pass { visuals: { edge } } to CanvasGraphRenderer.`}
        />
      )}
    </section>
  )
}
