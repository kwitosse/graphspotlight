import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { RawGraph } from '@graphspotlight/core'
import {
  Graph,
  type GraphInteractionOptions,
  type GraphRef
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  type RenderThemeInput
} from '@graphspotlight/renderer'
import {
  analyzeNetwork,
  destinations,
  links,
  stations,
  type Destination,
  type Outage
} from './network-outage-model.js'
import './network-outage.css'

const baseline = analyzeNetwork(null)

const scenarios = [
  {
    id: 'baseline',
    outage: null,
    name: 'Baseline',
    detail: 'All six links active'
  },
  {
    id: 'sa',
    outage: 'sa',
    name: 'Disable S → A',
    detail: 'Closes access to hub A'
  },
  {
    id: 'at',
    outage: 'at',
    name: 'Disable A → T',
    detail: 'Closes the direct link from A to T'
  }
] as const

const theme: RenderThemeInput = {
  backgroundColor: 'transparent',
  node: { radius: 16, fill: '#172741', stroke: '#778ca7', strokeWidth: 1.7 },
  edge: { stroke: '#8394aa', strokeWidth: 1.7, arrow: { end: true, size: 9 } },
  label: {
    fill: '#eef3fd',
    fontFamily: 'system-ui, sans-serif',
    fontSize: 13,
    fontWeight: '700',
    backgroundFill: '#111d30',
    backgroundPadding: 4
  }
}

const interaction: GraphInteractionOptions = {
  click: true,
  touch: true,
  touchOwnership: 'graph',
  pan: false,
  zoom: false,
  drag: false,
  hover: false,
  selection: false,
  doubleClickZoom: false
}
const rendererFactory = () =>
  new CanvasGraphRenderer({ labels: { mode: 'all' } })

function changeLabel(value: number, original: number, unit: string) {
  return value === original
    ? 'Same as baseline'
    : `${value > original ? '+' : '−'}${Math.abs(value - original)} ${unit} vs baseline`
}

export function NetworkOutage({
  onGraphReady
}: { onGraphReady?: (graph: GraphRef) => void } = {}) {
  const [outage, setOutage] = useState<Outage>(null)
  const [target, setTarget] = useState<Destination>('T')
  const [zoom, setZoom] = useState(0.82)
  const instanceId = useId()
  const frame = useRef<HTMLDivElement>(null)
  const scenario = useMemo(
    () => (outage === null ? baseline : analyzeNetwork(outage)),
    [outage]
  )
  const result = scenario.targets[target]
  const before = baseline.targets[target]
  const viewport = useMemo(
    () => ({ center: { x: 0, y: -9 }, zoom, minZoom: 0.1 }),
    [zoom]
  )

  useEffect(() => {
    const element = frame.current
    if (!element) return
    const resize = () => {
      const { width, height } = element.getBoundingClientRect()
      if (width > 0 && height > 0)
        setZoom(Math.min(1.48, width / 330, height / 268))
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()
    return () => observer.disconnect()
  }, [])

  const graph = useMemo<RawGraph>(() => {
    const route = new Set(result.route?.edgeIds)
    return {
      nodes: stations.map(({ id, position }) => {
        const unreachable = !scenario.reachable.has(id)
        const selected = id === target
        return {
          id,
          label: id,
          position: { ...position },
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              shape:
                id === 'S'
                  ? 'diamond'
                  : id === 'D' || id === 'T'
                    ? 'rounded-rect'
                    : 'circle',
              fill: unreachable ? '#2a2334' : selected ? '#173a43' : '#172741',
              stroke: unreachable
                ? '#f3949e'
                : selected || id === 'S'
                  ? '#62dbc1'
                  : '#8394aa',
              strokeWidth: selected ? 2.8 : 1.7,
              label: { fill: unreachable ? '#ffc3c9' : '#eef3fd' }
            }
          }
        }
      }),
      edges: links.map(({ id, source, target: end, capacity, minutes }) => {
        const disabled = id === outage
        const onRoute = route.has(id)
        const stroke = disabled ? '#f3949e' : onRoute ? '#62dbc1' : '#8496ae'
        return {
          id,
          source,
          target: end,
          directed: true,
          label: `${disabled ? '×  ' : ''}${capacity} / ${minutes}`,
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              stroke,
              strokeWidth: onRoute ? 4 : 1.7,
              ...(disabled ? { strokeDash: [5, 5] } : {}),
              label: {
                fill: disabled ? '#ffc3c9' : onRoute ? '#abf7e7' : '#d4deed'
              }
            }
          }
        }
      })
    }
  }, [outage, result.route, scenario, target])

  function reset() {
    setOutage(null)
    setTarget('T')
  }

  return (
    <section className="outage-demo" aria-label="Depot route example">
      <header className="outage-header">
        <h1>Reroute a depot trip</h1>
        <p>
          This demo sets the links, travel times and capacities. Disable a link.
          GraphSpotlight draws the network and uses graph algorithms to check
          reachability, find the fastest route and calculate maximum flow to the
          selected destination.
        </p>
      </header>

      <div className="outage-workspace">
        <section
          className="outage-map outage-panel"
          aria-labelledby={instanceId + '-map'}
        >
          <div className="outage-panel-heading">
            <h2 id={instanceId + '-map'}>Directed network</h2>
            <span>Depot S → T and D</span>
          </div>
          <div className="outage-frame" ref={frame}>
            <Graph
              className="outage-canvas"
              graph={graph}
              graphUpdatePolicy="preserve"
              viewport={viewport}
              theme={theme}
              rendererFactory={rendererFactory}
              interactive={interaction}
              focusOnPointerDown={false}
              // Same tap and native scroll behavior as WaterpipeCapacity.
              style={{ touchAction: 'auto' }}
              ariaLabel="Directed network. Use the scenario and target controls for keyboard access."
              onReady={(graph) => onGraphReady?.(graph)}
              onEdgeClick={({ edgeId }) => {
                if (edgeId === 'sa' || edgeId === 'at')
                  setOutage((current) => (current === edgeId ? null : edgeId))
              }}
              onNodeClick={({ nodeId }) => {
                if (nodeId === 'T' || nodeId === 'D') setTarget(nodeId)
              }}
            />
          </div>
          <ul className="outage-legend" aria-label="Legend">
            <li>
              <span className="legend-route" aria-hidden="true" /> Shortest
              route
            </li>
            <li>
              <span className="legend-closed" aria-hidden="true" /> Disabled
            </li>
            <li>Link labels show units/h and minutes</li>
          </ul>
        </section>

        <section
          className="outage-controls outage-panel"
          aria-labelledby={instanceId + '-controls'}
        >
          <div className="outage-panel-heading">
            <h2 id={instanceId + '-controls'}>Scenario</h2>
            <button type="button" className="outage-reset" onClick={reset}>
              Reset scenario
            </button>
          </div>
          <fieldset className="outage-options" aria-label="Outage scenario">
            {scenarios.map((item) => (
              <label className="outage-option" key={item.id}>
                <input
                  type="radio"
                  name={instanceId + '-outage'}
                  checked={outage === item.outage}
                  onChange={() => setOutage(item.outage)}
                />
                <span>
                  <strong>{item.name}</strong>
                  <small>{item.detail}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <fieldset className="outage-targets">
            <legend>Target to analyze</legend>
            <div className="outage-target-options">
              {destinations.map((id) => (
                <label key={id}>
                  <input
                    type="radio"
                    name={instanceId + '-target'}
                    checked={target === id}
                    onChange={() => setTarget(id)}
                  />
                  <span>
                    Target {id}
                    <small data-unreachable={!scenario.targets[id].reachable}>
                      {scenario.targets[id].reachable
                        ? 'Reachable'
                        : 'Unreachable'}
                    </small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </section>

        <section
          className="outage-impact outage-panel"
          aria-labelledby={instanceId + '-impact'}
        >
          <div className="outage-panel-heading">
            <h2 id={instanceId + '-impact'}>Impact on target {target}</h2>
            <span>From depot S</span>
          </div>
          <div aria-live="polite" aria-atomic="true">
            <p className="outage-sr-only">
              Target D is{' '}
              {scenario.targets.D.reachable ? 'reachable' : 'unreachable'}.
            </p>
            <dl
              className="outage-metrics"
              aria-label={`Metrics for target ${target}`}
            >
              <div>
                <dt>Reachability</dt>
                <dd data-testid="reachability">
                  {result.reachable ? 'Reachable' : 'Unreachable'}
                </dd>
                <dd className="metric-context">
                  {result.reachable
                    ? 'A directed route exists.'
                    : 'No directed route from S.'}
                </dd>
              </div>
              <div>
                <dt>Shortest travel time</dt>
                <dd data-testid="minutes">
                  {result.route
                    ? `${result.route.totalWeight} min`
                    : 'No route'}
                </dd>
                <dd className="metric-context">
                  {result.route && before.route
                    ? changeLabel(
                        result.route.totalWeight,
                        before.route.totalWeight,
                        'min'
                      )
                    : 'Target is disconnected from S'}
                </dd>
              </div>
              <div>
                <dt>Maximum throughput</dt>
                <dd data-testid="throughput">{result.throughput} units/h</dd>
                <dd className="metric-context">
                  {changeLabel(result.throughput, before.throughput, 'units/h')}
                </dd>
              </div>
            </dl>
            <p className="outage-route">
              <strong>Fastest route</strong>
              <span data-testid="route">
                {result.route?.nodeIds.join(' → ') ?? 'No route'}
              </span>
            </p>
          </div>
          <p className="outage-note">
            Throughput is calculated for one destination at a time.
          </p>
        </section>
      </div>
      <details className="outage-data">
        <summary>Links in the model</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Link</th>
              <th scope="col">units/h</th>
              <th scope="col">Minutes</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {links.map((link) => (
              <tr key={link.id}>
                <th scope="row">
                  {link.source} → {link.target}
                </th>
                <td>{link.capacity}</td>
                <td>{link.minutes}</td>
                <td>{link.id === outage ? 'Disabled' : 'Active'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}

export function inspectOutageView(graph: GraphRef) {
  if (new URLSearchParams(location.search).get('inspect') !== 'outage') return
  Object.assign(window, {
    __graphspotlightOutageView: () => ({
      viewport: graph.getViewport(),
      positions: graph
        .getEngine()
        ?.snapshot()
        .nodes.map(({ id, position }) => ({
          id,
          position
        }))
    })
  })
}
