import type { Span } from './otlp'

/** Change these two limits to match your own service objectives. */
export const limits = { failingErrorRate: 0.05, slowP95: 1000 }

export type Health = 'failing' | 'slow' | 'healthy' | 'idle'
export type PeerKind = 'service' | 'database' | 'external'

export interface Peer {
  readonly id: string
  readonly name: string
  readonly kind: PeerKind
}
/** Every call between the same two peers belongs to one connection. */
export interface Connection {
  readonly id: string
  readonly source: string
  readonly target: string
  /** Messages through a queue. Their duration is the delivery delay. */
  readonly async: boolean
}
/** One observation: a request handled by a peer or a call on a connection. */
export interface Call {
  readonly operation: string
  readonly duration: number
  readonly failed: boolean
  readonly trace: Trace
}
export interface Trace {
  readonly id: string
  readonly start: number
  readonly end: number
  /** Parents before children, siblings by start time. */
  readonly spans: readonly TraceSpan[]
  readonly failed: boolean
  /** Peer where the chain of failed spans ends, if the trace failed. */
  readonly origin: string | undefined
}
export interface TraceSpan {
  readonly span: Span
  readonly depth: number
}
export interface ServiceMap {
  readonly peers: readonly Peer[]
  readonly connections: readonly Connection[]
  readonly traces: readonly Trace[]
  readonly start: number
  readonly end: number
  /** Calls keyed by peer ID or connection ID. */
  readonly calls: ReadonlyMap<string, readonly Call[]>
  /** The connection each span arrived through. */
  readonly hops: ReadonlyMap<Span, string>
}

export interface Metrics {
  readonly calls: number
  readonly perMinute: number
  readonly failed: number
  readonly errorRate: number
  readonly p50: number
  readonly p95: number
  readonly health: Health
}

/** Spans in, peers and connections out. The topology covers all traces. */
export function buildServiceMap(spans: readonly Span[]): ServiceMap {
  const peers = new Map<string, Peer>()
  const connections = new Map<string, Connection>()
  const calls = new Map<string, Call[]>()
  const hops = new Map<Span, string>()
  const bySpanId = new Map(spans.map((span) => [key(span), span]))
  const byTrace = new Map<string, Span[]>()
  const children = new Map<string, Span[]>()
  for (const span of spans) {
    append(byTrace, span.traceId, span)
    if (span.parentSpanId) {
      append(children, `${span.traceId}/${span.parentSpanId}`, span)
    }
  }
  const childrenOf = (span: Span) => children.get(key(span)) ?? []

  /** The uninstrumented peer behind an outgoing call, such as a database. */
  function remotePeer(span: Span): Peer | undefined {
    if (span.kind !== 'client') return undefined
    if (childrenOf(span).some((child) => child.service !== span.service)) {
      return undefined
    }
    const { attributes } = span
    const system = attributes['db.system.name'] ?? attributes['db.system']
    const name =
      attributes['server.service.name'] ??
      attributes['peer.service'] ??
      (system === undefined ? undefined : attributes['db.namespace']) ??
      attributes['server.address'] ??
      system
    if (name === undefined) return undefined
    // A call to a known service whose own span is missing from the export.
    const service = servicePeers.get(String(name))
    if (service) return service
    const kind = system === undefined ? 'external' : 'database'
    return { id: `${kind}:${name}`, name: String(name), kind }
  }

  const servicePeers = new Map<string, Peer>()
  for (const { service } of spans) {
    if (!servicePeers.has(service)) {
      servicePeers.set(service, {
        id: `service:${service}`,
        name: service,
        kind: 'service'
      })
    }
  }
  const servicePeer = (span: Span) => servicePeers.get(span.service)!

  const traces: Trace[] = []
  for (const [id, members] of byTrace) {
    const roots = members
      .filter(
        (span) =>
          !span.parentSpanId || !bySpanId.has(`${id}/${span.parentSpanId}`)
      )
      .sort(byStart)
    const ordered: TraceSpan[] = []
    // An explicit stack handles deep traces. `seen` guards against cycles.
    const seen = new Set<Span>()
    const stack = roots.map((span) => ({ span, depth: 0 })).reverse()
    while (stack.length > 0) {
      const entry = stack.pop()!
      if (seen.has(entry.span)) continue
      seen.add(entry.span)
      ordered.push(entry)
      for (const span of [...childrenOf(entry.span)].sort(byStart).reverse()) {
        stack.push({ span, depth: entry.depth + 1 })
      }
    }
    if (ordered.length === 0) continue
    const failedRoot = roots.find((span) => span.failed)
    let last = failedRoot
    const chain = new Set<Span>()
    while (last && !chain.has(last)) {
      chain.add(last)
      last =
        [...childrenOf(last)].sort(byStart).find((span) => span.failed) ?? last
    }
    traces.push({
      id,
      start: ordered.reduce(
        (min, { span }) => Math.min(min, span.start),
        Infinity
      ),
      end: ordered.reduce(
        (max, { span }) => Math.max(max, span.start + span.duration),
        0
      ),
      spans: ordered,
      failed: failedRoot !== undefined,
      origin: last && (remotePeer(last) ?? servicePeer(last)).id
    })
  }
  traces.sort((a, b) => a.start - b.start)

  function connect(
    span: Span,
    source: Peer,
    target: Peer,
    async: boolean,
    call: Call
  ) {
    peers.set(source.id, source)
    peers.set(target.id, target)
    const id = `${source.id} > ${target.id}${async ? ' (async)' : ''}`
    if (!connections.has(id)) {
      connections.set(id, { id, source: source.id, target: target.id, async })
    }
    append(calls, id, call)
    hops.set(span, id)
  }

  for (const trace of traces) {
    for (const { span } of trace.spans) {
      const self = servicePeer(span)
      peers.set(self.id, self)
      const parent = span.parentSpanId
        ? bySpanId.get(`${span.traceId}/${span.parentSpanId}`)
        : undefined
      const observed = {
        operation: span.name,
        duration: span.duration,
        failed: span.failed,
        trace
      }

      if (
        span.kind === 'server' ||
        span.kind === 'consumer' ||
        parent?.service !== span.service
      ) {
        append(calls, self.id, observed)
      }
      const callers =
        parent !== undefined
          ? [parent]
          : span.links.flatMap(
              (link) => bySpanId.get(`${link.traceId}/${link.spanId}`) ?? []
            )
      for (const caller of callers) {
        if (caller.service === span.service) continue
        const async = caller.kind === 'producer' || span.kind === 'consumer'
        connect(span, servicePeer(caller), self, async, {
          operation: span.name,
          duration: async
            ? Math.max(0, span.start - caller.start)
            : caller.kind === 'client'
              ? caller.duration
              : span.duration,
          // A message's delivery succeeded once its consumer started.
          failed: async
            ? false
            : span.failed || (caller.kind === 'client' && caller.failed),
          trace
        })
      }
      const remote = remotePeer(span)
      if (remote && remote !== self) {
        connect(span, self, remote, false, observed)
        append(calls, remote.id, observed)
      }
    }
  }

  return {
    peers: [...peers.values()],
    connections: [...connections.values()],
    traces,
    start: traces[0]?.start ?? 0,
    end: traces.reduce((max, trace) => Math.max(max, trace.start), 0),
    calls,
    hops
  }
}

export interface TimeWindow {
  readonly start: number
  readonly end: number
}

/** Equal windows across the data. The last one includes the last trace. */
export function splitTime(map: ServiceMap, count: number): TimeWindow[] {
  const minute = 60_000
  const start = Math.floor(map.start / minute) * minute
  const size = Math.max(
    minute,
    Math.ceil((map.end + 1 - start) / count / minute) * minute
  )
  return Array.from({ length: count }, (_, index) => ({
    start: start + index * size,
    end: start + (index + 1) * size
  })).filter((window) => window.start <= map.end)
}

export const inWindow = (trace: Trace, window: TimeWindow) =>
  trace.start >= window.start && trace.start < window.end

export function measure(calls: readonly Call[], window: TimeWindow): Metrics {
  const durations = calls.map((call) => call.duration).sort((a, b) => a - b)
  const failed = calls.filter((call) => call.failed).length
  const errorRate = calls.length === 0 ? 0 : failed / calls.length
  const p95 = percentile(durations, 0.95)
  return {
    calls: calls.length,
    perMinute: calls.length / ((window.end - window.start) / 60_000),
    failed,
    errorRate,
    p50: percentile(durations, 0.5),
    p95,
    health:
      calls.length === 0
        ? 'idle'
        : errorRate >= limits.failingErrorRate
          ? 'failing'
          : p95 >= limits.slowP95
            ? 'slow'
            : 'healthy'
  }
}

/**
 * How much of a caller's time passes while it waits for this connection, from
 * 0 to 1. Messages have no value, because their sender does not wait.
 */
export function waitingShare(
  connection: Connection,
  calls: ReadonlyMap<string, readonly Call[]>
): number | undefined {
  if (connection.async) return undefined
  const sum = (id: string) =>
    (calls.get(id) ?? []).reduce((total, { duration }) => total + duration, 0)
  const callerTime = sum(connection.source)
  // Parallel calls can add up to more than the caller's own time.
  return callerTime > 0 ? Math.min(1, sum(connection.id) / callerTime) : 0
}

/** One call in a trace, with the connections that led to it. */
export interface TraceStep {
  readonly span: Span
  readonly connection: string
  readonly path: readonly string[]
}

/** The calls between peers in the order they started. */
export function traceSteps(map: ServiceMap, trace: Trace): TraceStep[] {
  const steps: TraceStep[] = []
  // Spans come parents first, so the open path per depth is always known.
  const open: string[][] = []
  for (const { span, depth } of trace.spans) {
    const before = depth > 0 ? (open[depth - 1] ?? []) : []
    const connection = map.hops.get(span)
    const path = connection === undefined ? before : [...before, connection]
    open[depth] = path
    if (connection !== undefined) steps.push({ span, connection, path })
  }
  return steps.sort((a, b) => a.span.start - b.span.start)
}

/** The slowest failed call, or the slowest one if nothing failed. */
export function exampleCall(calls: readonly Call[]): Call | undefined {
  const failed = calls.filter((call) => call.failed)
  return (failed.length > 0 ? failed : calls).reduce<Call | undefined>(
    (slowest, call) =>
      slowest && slowest.duration >= call.duration ? slowest : call,
    undefined
  )
}

/** Nearest-rank percentile of ascending values. */
export function percentile(sorted: readonly number[], share: number): number {
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? 0
}

/** The peer where most failed traces end, with its share of them. */
export function findOrigin(traces: readonly Trace[]) {
  const counts = new Map<string, number>()
  let failed = 0
  for (const { origin } of traces) {
    if (origin === undefined) continue
    failed++
    counts.set(origin, (counts.get(origin) ?? 0) + 1)
  }
  const top = [...counts].sort((a, b) => b[1] - a[1])[0]
  return top ? { peerId: top[0], count: top[1], failed } : undefined
}

/** Everything a request can reach from here, and everything that reaches it. */
export function findPath(map: ServiceMap, peerId: string) {
  const nodes = new Set([peerId])
  const edges = new Set<string>()
  for (const [from, to] of [
    ['source', 'target'],
    ['target', 'source']
  ] as const) {
    const queue = [peerId]
    const seen = new Set(queue)
    for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
      for (const connection of map.connections) {
        if (connection[from] !== id) continue
        edges.add(connection.id)
        nodes.add(connection[to])
        if (!seen.has(connection[to])) {
          seen.add(connection[to])
          queue.push(connection[to])
        }
      }
    }
  }
  return { nodes: [...nodes], edges: [...edges] }
}

const key = (span: Span) => `${span.traceId}/${span.spanId}`
const byStart = (a: Span, b: Span) => a.start - b.start

function append<K, V>(map: Map<K, V[]>, id: K, value: V) {
  const list = map.get(id)
  if (list) list.push(value)
  else map.set(id, [value])
}
