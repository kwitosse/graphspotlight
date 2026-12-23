import { useMemo, useState } from 'react'
import {
  exampleCall,
  findOrigin,
  inWindow,
  waitingShare,
  measure,
  type Call,
  type Health,
  type Metrics,
  type ServiceMap,
  type TimeWindow,
  type Trace
} from './service-map'
import {
  duration,
  healthMark,
  healthText,
  kindText,
  percent,
  rate,
  summary
} from './format'
import { Icon } from './icon'
import { busyLoad, loadHealth, type Load } from './load'
import type { Mode, Selection } from './service-graph'

interface Props {
  map: ServiceMap
  metrics: ReadonlyMap<string, Metrics>
  calls: ReadonlyMap<string, readonly Call[]>
  origin: ReturnType<typeof findOrigin>
  window: TimeWindow
  mode: Mode
  loads: ReadonlyMap<string, Load>
  onCapacity: (connectionId: string, callsPerMinute: number) => void
  selection: Selection
  onSelect: (selection: Selection) => void
  onPlay: (trace: Trace) => void
}

export function DetailPanel(props: Props) {
  const { map, selection } = props
  const peer = selection && map.peers.find(({ id }) => id === selection.id)
  const connection =
    selection && map.connections.find(({ id }) => id === selection.id)
  if (!selection || (!peer && !connection)) {
    return props.mode === 'load' ? (
      <LoadOverview {...props} />
    ) : (
      <Overview {...props} />
    )
  }

  const metrics = props.metrics.get(selection.id)!
  const calls = props.calls.get(selection.id) ?? []
  const name = (id: string) =>
    map.peers.find((item) => item.id === id)?.name ?? id
  return (
    <>
      <button
        className="button quiet back"
        type="button"
        onClick={() => props.onSelect(null)}
      >
        <Icon name="back" />
        {props.mode === 'load' ? 'All connections' : 'All services'}
      </button>
      <header className="detail-head">
        <p className="kind">
          {peer
            ? kindText[peer.kind]
            : connection?.async
              ? 'Messages'
              : 'Calls'}
        </p>
        <h2>
          {peer
            ? peer.name
            : `${name(connection!.source)} → ${name(connection!.target)}`}
        </h2>
        <HealthBadge health={metrics.health} />
      </header>
      {props.mode === 'load' && connection && (
        <Capacity
          key={connection.id}
          load={props.loads.get(connection.id)!}
          onChange={(value) => props.onCapacity(connection.id, value)}
        />
      )}
      {calls.length === 0 ? (
        <p>No calls in this time window. Pick another one below the map.</p>
      ) : (
        <>
          <dl className="stats">
            <Stat label="Calls per min" value={rate(metrics.perMinute)} />
            <Stat label="Errors" value={percent(metrics.errorRate)} />
            <Stat
              label={connection?.async ? 'p50 delay' : 'p50'}
              value={duration(metrics.p50)}
            />
            <Stat
              label={connection?.async ? 'p95 delay' : 'p95'}
              value={duration(metrics.p95)}
            />
          </dl>
          {connection && !connection.async && (
            <p className="waiting">
              {name(connection.source)} spends{' '}
              <b>{percent(waitingShare(connection, props.calls) ?? 0)}</b> of
              its time waiting for {name(connection.target)}.
            </p>
          )}
          <Latency
            calls={calls}
            title={connection?.async ? 'Delivery delay' : 'Latency'}
          />
        </>
      )}
      {peer && <Neighbors {...props} peerId={peer.id} />}
      {calls.length > 0 && (
        <>
          <Operations calls={calls} window={props.window} />
          <ExampleTrace calls={calls} onPlay={props.onPlay} />
        </>
      )}
    </>
  )
}

const severity: Record<Health, number> = {
  failing: 0,
  slow: 1,
  healthy: 2,
  idle: 3
}

function Overview({ map, metrics, origin, window, onSelect }: Props) {
  const traces = map.traces.filter((trace) => inWindow(trace, window))
  const failed = traces.filter((trace) => trace.failed).length
  const rows = map.peers
    .map((peer) => ({ peer, metrics: metrics.get(peer.id)! }))
    .sort(
      (a, b) =>
        severity[a.metrics.health] - severity[b.metrics.health] ||
        b.metrics.errorRate - a.metrics.errorRate ||
        b.metrics.p95 - a.metrics.p95
    )
  const failing = rows.filter(
    ({ peer, metrics: values }) =>
      peer.kind === 'service' && values.health === 'failing'
  ).length
  const source = map.peers.find(({ id }) => id === origin?.peerId)
  return (
    <>
      {origin && source ? (
        <section className="lead">
          <h2>Most failures start at {source.name}</h2>
          <p>
            In {origin.count} of {origin.failed} failed traces, it is the last
            step that failed. Look here first. The traces alone do not prove the
            cause.
          </p>
          <button
            className="button"
            type="button"
            onClick={() => onSelect({ type: 'peer', id: source.id })}
          >
            Inspect {source.name}
          </button>
        </section>
      ) : (
        <section className="lead">
          <h2>No failed traces</h2>
          <p>Every request in this time window succeeded.</p>
        </section>
      )}
      <dl className="stats">
        <Stat
          label="Failed traces"
          value={percent(failed / Math.max(1, traces.length))}
        />
        <Stat label="Traces" value={String(traces.length)} />
        <Stat label="Failing services" value={String(failing)} />
      </dl>
      <h3 data-embed-hide>Services and dependencies</h3>
      <ul className="rows" data-embed-hide>
        {rows.map(({ peer, metrics: values }) => (
          <li key={peer.id}>
            <Row
              name={peer.name}
              metrics={values}
              onClick={() => onSelect({ type: 'peer', id: peer.id })}
            />
          </li>
        ))}
      </ul>
    </>
  )
}

/** Connections by load, updated while the traffic slider moves. */
function LoadOverview({ map, loads, onSelect }: Props) {
  const name = (id: string) =>
    map.peers.find((item) => item.id === id)?.name ?? id
  const rows = map.connections
    .map((connection) => ({ connection, load: loads.get(connection.id)! }))
    .sort((a, b) => b.load.share - a.load.share)
  const over = rows.filter(({ load }) => load.share > 1)
  const busy = rows.filter(
    ({ load }) => load.share >= busyLoad && load.share <= 1
  ).length
  const [first] = rows
  return (
    <>
      <section className="lead">
        <h2>
          {over.length > 0
            ? `${over.length} of ${rows.length} connections over capacity`
            : 'All connections within capacity'}
        </h2>
        {first && (
          <p>
            {first.load.share > 0 &&
              `${name(first.connection.target)} fills up first. `}
            Capacities are assumed, because traces do not contain them. Select a
            connection to change its capacity.
          </p>
        )}
      </section>
      <dl className="stats">
        <Stat label="Over capacity" value={String(over.length)} />
        <Stat label="Busy" value={String(busy)} />
        <Stat label="Highest load" value={percent(first?.load.share ?? 0)} />
      </dl>
      <h3>Connections by load</h3>
      <ul className="rows">
        {rows.map(({ connection, load }) => (
          <li key={connection.id}>
            <button
              className="row load-row"
              type="button"
              onClick={() =>
                onSelect({ type: 'connection', id: connection.id })
              }
            >
              <span className="row-name">
                {name(connection.source)} → {name(connection.target)}
              </span>
              <span className="row-value">{percent(load.share)}</span>
              <Meter share={load.share} />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function Meter({ share }: { share: number }) {
  return (
    <span className="meter" aria-hidden="true">
      <span
        className={`meter-${loadHealth(share)}`}
        style={{ width: `${Math.min(1, share) * 100}%` }}
      />
    </span>
  )
}

function Capacity(props: { load: Load; onChange: (value: number) => void }) {
  const { calls, capacity, share } = props.load
  // Fixed on opening, so the scale does not move under the pointer.
  const [max] = useState(() => Math.max(20, Math.ceil(capacity * 2)))
  return (
    <section className="capacity">
      <p>
        <b>{percent(share)}</b> load: {rate(calls)} of {capacity} calls per min
      </p>
      <Meter share={share} />
      <label>
        Capacity
        <input
          className="range"
          type="range"
          style={{ '--fill': `${((capacity - 1) / (max - 1)) * 100}%` }}
          min={1}
          max={max}
          value={capacity}
          onChange={(event) => props.onChange(Number(event.target.value))}
        />
      </label>
    </section>
  )
}

function Neighbors({
  map,
  metrics,
  onSelect,
  peerId
}: Props & { peerId: string }) {
  const name = (id: string) =>
    map.peers.find((item) => item.id === id)?.name ?? id
  const groups = [
    {
      title: 'Called by',
      items: map.connections.filter(({ target }) => target === peerId),
      other: 'source' as const
    },
    {
      title: 'Calls',
      items: map.connections.filter(({ source }) => source === peerId),
      other: 'target' as const
    }
  ]
  return groups.map(
    ({ title, items, other }) =>
      items.length > 0 && (
        <section key={title}>
          <h3>{title}</h3>
          <ul className="rows">
            {items.map((connection) => (
              <li key={connection.id}>
                <Row
                  name={
                    name(connection[other]) +
                    (connection.async ? ' (messages)' : '')
                  }
                  metrics={metrics.get(connection.id)!}
                  async={connection.async}
                  onClick={() =>
                    onSelect({ type: 'connection', id: connection.id })
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      )
  )
}

function Row(props: {
  name: string
  metrics: Metrics
  async?: boolean
  onClick: () => void
}) {
  const { health } = props.metrics
  return (
    <button className="row" type="button" onClick={props.onClick}>
      <span
        className={`mark mark-${health}`}
        role="img"
        aria-label={healthText[health]}
      >
        {healthMark[health]}
      </span>
      <span className="row-name">{props.name}</span>
      <span className="row-value">
        {summary(props.metrics, props.async ? { async: true } : undefined)}
      </span>
    </button>
  )
}

function HealthBadge({ health }: { health: Health }) {
  return (
    <span className={`badge badge-${health}`}>
      <span aria-hidden="true">{healthMark[health]}</span> {healthText[health]}
    </span>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

/** Each step is about twice the last, so fast and slow calls both show. */
const steps = [0, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, Infinity]

function Latency({ calls, title }: { calls: readonly Call[]; title: string }) {
  const [active, setActive] = useState<number | null>(null)
  const bins = steps.slice(1).map((end, index) => {
    const start = steps[index]!
    const inside = calls.filter(
      (call) => call.duration >= start && call.duration < end
    )
    return {
      range:
        end === Infinity
          ? `over ${duration(start)}`
          : `${round(start)} to ${round(end)}`,
      total: inside.length,
      failed: inside.filter((call) => call.failed).length
    }
  })
  const most = Math.max(...bins.map(({ total }) => total))
  const shown = active === null ? undefined : bins[active]
  return (
    <section>
      <h3>{title}</h3>
      <div className="histogram" onPointerLeave={() => setActive(null)}>
        {bins.map(({ range, total, failed }, index) => (
          <button
            key={range}
            type="button"
            className="bin"
            aria-label={`${range}: ${total} calls, ${failed} failed`}
            onPointerEnter={() => setActive(index)}
            onFocus={() => setActive(index)}
            onBlur={() => setActive(null)}
          >
            <span
              className="bar-ok"
              style={{ height: `${((total - failed) / most) * 100}%` }}
            />
            <span
              className="bar-failed"
              style={{ height: `${(failed / most) * 100}%` }}
            />
          </button>
        ))}
      </div>
      <div className="axis" aria-hidden="true">
        <span>0</span>
        <span>100 ms</span>
        <span>over 2.5 s</span>
      </div>
      <p className="readout">
        {shown ? (
          `${shown.range}: ${shown.total} calls, ${shown.failed} failed`
        ) : (
          <>
            <i className="key key-ok" /> Succeeded{' '}
            <i className="key key-failed" /> Failed
          </>
        )}
      </p>
    </section>
  )
}
const round = (ms: number) => (ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`)

function Operations({
  calls,
  window
}: {
  calls: readonly Call[]
  window: TimeWindow
}) {
  const rows = useMemo(() => {
    const groups = Map.groupBy(calls, (call) => call.operation)
    return [...groups]
      .map(([operation, group]) => ({
        operation,
        metrics: measure(group, window)
      }))
      .sort((a, b) => b.metrics.calls - a.metrics.calls)
      .slice(0, 8)
  }, [calls, window])
  return (
    <section>
      <h3>Operations</h3>
      <table>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Calls</th>
            <th scope="col">Errors</th>
            <th scope="col">p95</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ operation, metrics }) => (
            <tr key={operation}>
              <th scope="row">{operation}</th>
              <td>{metrics.calls}</td>
              <td>{percent(metrics.errorRate)}</td>
              <td>{duration(metrics.p95)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

const shownSpans = 40

/** The slowest failed trace here, or the slowest one if nothing failed. */
function ExampleTrace({
  calls,
  onPlay
}: {
  calls: readonly Call[]
  onPlay: (trace: Trace) => void
}) {
  const example = useMemo(() => exampleCall(calls)!, [calls])
  const { trace } = example
  const total = Math.max(trace.end - trace.start, 0.001)
  const message = lastMessage(trace)
  return (
    <section>
      <h3>{example.failed ? 'Slowest failed trace' : 'Slowest trace'}</h3>
      <p className="trace-meta">
        {duration(total)} in total{message && <> · {message}</>}
      </p>
      <button className="button" type="button" onClick={() => onPlay(trace)}>
        <Icon name="play" />
        Play on map
      </button>
      <ol className="trace">
        {trace.spans.slice(0, shownSpans).map(({ span, depth }) => (
          <li
            key={span.spanId}
            className={span.failed ? 'span span-failed' : 'span'}
          >
            <span
              className="span-name"
              style={{ paddingLeft: Math.min(depth, 9) * 7 }}
            >
              {span.failed && (
                <span role="img" aria-label="Failed">
                  ✕{' '}
                </span>
              )}
              <b>{span.service}</b> {span.name}
            </span>
            <span className="span-track" aria-hidden="true">
              <span
                style={{
                  left: `${((span.start - trace.start) / total) * 100}%`,
                  width: `${(span.duration / total) * 100}%`
                }}
              />
            </span>
            <span className="span-time">{duration(span.duration)}</span>
          </li>
        ))}
      </ol>
      {trace.spans.length > shownSpans && (
        <p className="trace-meta">
          Showing {shownSpans} of {trace.spans.length} spans.
        </p>
      )}
    </section>
  )
}

/** The message of the last failed span in tree order is closest to the cause. */
function lastMessage(trace: Trace): string | undefined {
  return trace.spans.findLast(({ span }) => span.failed && span.message)?.span
    .message
}
