import { useEffect, useMemo, useRef, useState } from 'react'
import { maximumFlow } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

type Lane = {
  readonly id: string
  readonly from: string
  readonly to: string
  readonly capacity: number
  readonly unitCents: number
}

export type TransportProblem = {
  // Positive balance is required supply, negative balance is required demand.
  readonly nodes: readonly { readonly id: string; readonly balance: number }[]
  readonly lanes: readonly Lane[]
}

const limits = {
  nodes: 12,
  lanes: 32,
  units: 24,
  unitCents: 10_000,
  scans: 30_000
} as const

function boundedInteger(value: number, minimum: number, maximum: number) {
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum
}

function prepare(problem: TransportProblem) {
  if (
    problem.nodes.length > limits.nodes ||
    problem.lanes.length > limits.lanes
  )
    throw new RangeError(
      'The pilot accepts up to 12 nodes and 32 directed lanes.'
    )

  const index = new Map(problem.nodes.map(({ id }, i) => [id, i]))
  if (
    index.size !== problem.nodes.length ||
    problem.nodes.some(({ id }) => !id)
  )
    throw new RangeError('Node IDs must be distinct and nonempty.')
  if (new Set(problem.lanes.map(({ id }) => id)).size !== problem.lanes.length)
    throw new RangeError('Lane IDs must be distinct.')

  const source = problem.nodes.length
  const sink = source + 1
  const arcs = problem.lanes.map(({ id, from, to, capacity, unitCents }) => {
    const tail = index.get(from)
    const head = index.get(to)
    if (!id || tail === undefined || head === undefined || tail === head)
      throw new RangeError(
        'A lane needs an ID and two distinct known endpoints.'
      )
    if (
      !boundedInteger(capacity, 0, limits.units) ||
      !boundedInteger(unitCents, 0, limits.unitCents)
    )
      throw new RangeError(
        'Use whole capacities from 0 to 24 and prices from 0 to 10,000 cents.'
      )
    return { tail, head, capacity, unitCents }
  })
  let supply = 0
  let demand = 0
  problem.nodes.forEach(({ balance }, node) => {
    if (!boundedInteger(balance, -limits.units, limits.units))
      throw new RangeError('Use whole balances between −24 and 24 units.')
    if (balance > 0) {
      supply += balance
      arcs.push({ tail: source, head: node, capacity: balance, unitCents: 0 })
    }
    if (balance < 0) {
      demand -= balance
      arcs.push({ tail: node, head: sink, capacity: -balance, unitCents: 0 })
    }
  })
  if (Math.max(supply, demand) > limits.units)
    throw new RangeError(
      'Total supply and total demand each have a limit of 24 units.'
    )
  return { arcs, source, sink, supply, demand }
}

type SearchWork = {
  scanned: number
  augmentations: number
  routedUnits: number
}
type TransportResult = SearchWork &
  (
    | {
        status: 'optimal'
        totalCents: number
        shipments: readonly { id: string; units: number }[]
      }
    | { status: 'infeasible'; reason: 'balance' | 'capacity' }
    | { status: 'budget-exhausted' }
  )

/** Bounded successive shortest augmentations for the integer host pilot. */
export function solveTransport(
  problem: TransportProblem,
  maxScans: number = limits.scans
): TransportResult {
  if (!boundedInteger(maxScans, 0, limits.scans))
    throw new RangeError(
      'Choose a whole work limit from 0 to 30,000 arc scans.'
    )
  const { arcs, source, sink, supply, demand } = prepare(problem)
  const work: SearchWork = { scanned: 0, augmentations: 0, routedUnits: 0 }
  if (supply !== demand)
    return { status: 'infeasible', reason: 'balance', ...work }

  // Forward arc 2e and reverse arc 2e + 1 represent the same original lane.
  const residual = arcs.flatMap(({ tail, head, capacity, unitCents }) => [
    { tail, head, remaining: capacity, unitCents },
    { tail: head, head: tail, remaining: 0, unitCents: -unitCents }
  ])
  const nodeCount = sink + 1
  while (work.routedUnits < demand) {
    const distance = Array<number>(nodeCount).fill(Infinity)
    const parent = Array<number>(nodeCount).fill(-1)
    distance[source] = 0
    // Bellman–Ford handles the negative price of undoing an earlier assignment.
    for (let pass = 0; pass < nodeCount - 1; pass++) {
      let changed = false
      for (const [index, arc] of residual.entries()) {
        if (work.scanned === maxScans)
          return { status: 'budget-exhausted', ...work }
        work.scanned++
        const candidate = distance[arc.tail] + arc.unitCents
        if (arc.remaining > 0 && candidate < distance[arc.head]) {
          distance[arc.head] = candidate
          parent[arc.head] = index
          changed = true
        }
      }
      if (!changed) break
    }
    if (!Number.isFinite(distance[sink]))
      return { status: 'infeasible', reason: 'capacity', ...work }

    const path: number[] = []
    let amount = demand - work.routedUnits
    for (let node = sink; node !== source;) {
      const index = parent[node]
      if (index < 0 || path.length >= nodeCount - 1)
        throw new Error('Expected a simple shortest residual path.')
      const arc = residual[index]
      path.push(index)
      amount = Math.min(amount, arc.remaining)
      node = arc.tail
    }
    for (const index of path) {
      residual[index].remaining -= amount
      residual[index ^ 1].remaining += amount
    }
    work.routedUnits += amount
    work.augmentations++
  }

  let totalCents = 0
  const shipments = problem.lanes.map(({ capacity, id, unitCents }, index) => {
    const units = capacity - residual[index * 2].remaining
    totalCents += units * unitCents
    return { id, units }
  })
  return { status: 'optimal', totalCents, shipments, ...work }
}

// The public SDK supplies a separate capacity benchmark on the same network.
export function compareCapacity(problem: TransportProblem) {
  const { arcs, source, sink } = prepare(problem)
  const graph = createGraphStore({
    nodes: Array.from({ length: sink + 1 }, (_, id) => ({ id })),
    edges: arcs.map(({ tail, head, capacity, unitCents }, id) => ({
      id,
      source: tail,
      target: head,
      directed: true,
      data: { capacity, unitCents }
    }))
  })
  const result = maximumFlow(graph.snapshot(), source, sink, {
    projection: 'directed',
    capacity: (edge) => edge.data!.capacity,
    maxEdgeVisits: limits.scans
  })
  if (!result?.minimumCut)
    throw new Error('Expected a complete capacity benchmark.')
  return {
    units: result.value,
    cut: result.minimumCut.capacity,
    totalCents: result.edgeFlows.reduce(
      (sum, edge) => sum + edge.flow * arcs[Number(edge.edgeId)].unitCents,
      0
    )
  }
}

const nodes = [
  { id: 'North', balance: 4 },
  { id: 'South', balance: 3 },
  { id: 'Hub', balance: 0 },
  { id: 'East', balance: -3 },
  { id: 'West', balance: -4 }
]

const lanes: readonly Lane[] = [
  { id: 'north-hub', from: 'North', to: 'Hub', capacity: 3, unitCents: 100 },
  { id: 'hub-east', from: 'Hub', to: 'East', capacity: 3, unitCents: 100 },
  { id: 'hub-west', from: 'Hub', to: 'West', capacity: 3, unitCents: 250 },
  { id: 'north-west', from: 'North', to: 'West', capacity: 4, unitCents: 700 },
  { id: 'south-east', from: 'South', to: 'East', capacity: 3, unitCents: 300 },
  { id: 'south-west', from: 'South', to: 'West', capacity: 3, unitCents: 600 }
]

export const transportCases: readonly {
  label: string
  problem: TransportProblem
}[] = [
  { label: 'Standard routes', problem: { nodes, lanes } },
  {
    label: 'Restricted hub',
    problem: {
      nodes,
      lanes: lanes.map((lane) =>
        lane.id === 'north-hub' ? { ...lane, capacity: 1 } : lane
      )
    }
  },
  {
    label: 'Infeasible lanes',
    problem: {
      nodes,
      lanes: lanes.map((lane) => {
        if (lane.id === 'north-hub') return { ...lane, capacity: 1 }
        if (lane.id === 'north-west') return { ...lane, capacity: 0 }
        return lane
      })
    }
  },
  {
    label: 'Unbalanced orders',
    problem: {
      nodes: nodes.map((node) =>
        node.id === 'West' ? { ...node, balance: -5 } : node
      ),
      lanes
    }
  }
]

const locations = [
  { x: 5, y: 22 },
  { x: 5, y: 108 },
  { x: 111, y: 5 },
  { x: 227, y: 22 },
  { x: 227, y: 108 }
]
const money = (cents: number) => '€' + (cents / 100).toFixed(2)
const usedColor = '#16616d'
const fullColor = '#984614'
type ShipmentMap = ReadonlyMap<string, number> | null

function TransportDiagram({
  problem,
  used
}: {
  problem: TransportProblem
  used: ShipmentMap
}) {
  const surface = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const engine = createGraphEngine<
      unknown,
      { units?: number; capacity: number }
    >({
      graph: {
        nodes: problem.nodes.map(({ id }, index) => ({
          id,
          position: locations[index],
          label: id
        })),
        edges: problem.lanes.map((lane) => ({
          id: lane.id,
          source: lane.from,
          target: lane.to,
          directed: true,
          data: { capacity: lane.capacity, units: used?.get(lane.id) }
        }))
      },
      renderer: new CanvasGraphRenderer({ labels: { mode: 'all' } }),
      styleRules: {
        edges: [
          {
            id: 'transport-use',
            appearance: (edge) => {
              const { units, capacity } = edge.data!
              const full = !!units && units === capacity
              return {
                edge: {
                  arrow: { end: true, size: 9 },
                  stroke: full ? fullColor : units ? usedColor : '#596a80',
                  strokeWidth: units ? 2 + units : 1.5,
                  strokeDash: units ? [] : [4, 3]
                }
              }
            }
          }
        ]
      }
    })
    engine.mount(surface.current!)
    engine.fitToView({ padding: 28, extent: 'rendered' })
    return () => engine.destroy()
  }, [problem, used])

  return (
    <div
      ref={surface}
      role="img"
      aria-label="Directed transport network. The lane table provides capacity, price and shipped units."
      style={{
        position: 'relative',
        height: 190,
        background: '#f5f8fc',
        border: '1px solid #aebdca',
        borderRadius: 8
      }}
    />
  )
}

function resultMessage(
  result: TransportResult | null,
  supply: number,
  demand: number
) {
  if (!result) return 'Ready to compute a shipment plan.'
  if (result.status === 'optimal')
    return `Optimal · ${result.routedUnits} of ${demand} units shipped · Total transport cost ${money(result.totalCents)}.`
  if (result.status === 'budget-exhausted')
    return `Work limit reached after ${result.scanned} arc scans. Feasibility unresolved for this run.`
  if (result.reason === 'balance')
    return `Infeasible · ${supply} units of supply and ${demand} of demand do not balance.`
  return `Infeasible · Lanes can carry only ${result.routedUnits} of ${demand} required units.`
}

export function MinCostTransport() {
  const [caseIndex, setCaseIndex] = useState(0)
  const [limited, setLimited] = useState(false)
  const [result, setResult] = useState<TransportResult | null>(null)
  const [benchmark, setBenchmark] = useState<ReturnType<
    typeof compareCapacity
  > | null>(null)
  const { problem } = transportCases[caseIndex]
  const supply = problem.nodes.reduce(
    (total, node) => total + Math.max(node.balance, 0),
    0
  )
  const demand = problem.nodes.reduce(
    (total, node) => total + Math.max(-node.balance, 0),
    0
  )
  const used = useMemo(
    () =>
      result?.status === 'optimal'
        ? new Map(result.shipments.map(({ id, units }) => [id, units]))
        : null,
    [result]
  )

  return (
    <section aria-label="Transport planner">
      <h1>Plan the lowest-cost shipment</h1>
      <p>Send each depot’s supply to the stores at the lowest total cost.</p>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'end',
          gap: '0.55rem 1rem'
        }}
      >
        <label>
          Network
          <br />
          <select
            value={caseIndex}
            onChange={(event) => {
              setCaseIndex(Number(event.currentTarget.value))
              setResult(null)
              setBenchmark(null)
            }}
          >
            {transportCases.map(({ label }, index) => (
              <option key={label} value={index}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() =>
            setResult(solveTransport(problem, limited ? 100 : limits.scans))
          }
        >
          Solve shipment
        </button>
      </div>
      <p role="status">{resultMessage(result, supply, demand)}</p>
      <TransportDiagram problem={problem} used={used} />
      <p>
        Solid arrows carry shipments. Wider arrows carry more units. The table
        identifies full lanes in text.
      </p>
      <label>
        <input
          type="checkbox"
          checked={limited}
          onChange={(event) => {
            setLimited(event.currentTarget.checked)
            setResult(null)
          }}
        />{' '}
        Try a 100-scan work limit
      </label>
      {result && (
        <p>
          Search used {result.scanned} arc scans and {result.augmentations}{' '}
          augmentations.
          {result.status !== 'optimal' &&
            ' A certified shipment plan is unavailable.'}
        </p>
      )}
      <h2>Supply and demand</h2>
      <ul aria-label="Node balances">
        {problem.nodes.map(({ id, balance }) => (
          <li key={id}>
            {id} ·{' '}
            {balance > 0
              ? 'supply ' + balance
              : balance < 0
                ? 'demand ' + -balance
                : 'transfer only'}
          </li>
        ))}
      </ul>
      <table style={{ width: '100%', fontVariantNumeric: 'tabular-nums' }}>
        <caption>Lane costs and shipments</caption>
        <thead>
          <tr>
            <th scope="col">Lane</th>
            <th scope="col">Cap.</th>
            <th scope="col">Per unit</th>
            <th scope="col">Shipped</th>
          </tr>
        </thead>
        <tbody>
          {problem.lanes.map((lane) => {
            const units = used?.get(lane.id)
            return (
              <tr key={lane.id}>
                <th scope="row">
                  {lane.from} → {lane.to}
                </th>
                <td>{lane.capacity}</td>
                <td>{money(lane.unitCents)}</td>
                <td>
                  {units ?? '—'}
                  {units !== undefined && units > 0 && units === lane.capacity
                    ? ' (full)'
                    : ''}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <h2>Capacity-only comparison</h2>
      <button
        type="button"
        onClick={() => setBenchmark(compareCapacity(problem))}
      >
        Compare maximum flow
      </button>
      <p aria-live="polite">
        {benchmark &&
          `Maximum throughput ${benchmark.units} units · Minimum cut ${benchmark.cut} units · Cost of this capacity-only allocation ${money(benchmark.totalCents)}.`}
      </p>
    </section>
  )
}
