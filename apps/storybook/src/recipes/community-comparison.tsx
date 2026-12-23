import { useEffect, useRef, useState } from 'react'
import {
  createWeaklyConnectedComponents,
  detectCommunities
} from '@graphspotlight/analytics'
import {
  createGraphStore,
  type GraphId,
  type GraphSnapshot,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

type Weight = { weight: number }
type WeightedGraph = RawGraph<unknown, Weight>
type Snapshot = GraphSnapshot<unknown, Weight>
type Groups = readonly (readonly GraphId[])[]

export const communityLimits = {
  seed: 42,
  nodes: 256,
  edges: 2048,
  iterations: 24,
  edgeVisits: 16_384
} as const

const methods = [
  'Unit votes',
  'Weighted votes',
  'Strong-link components'
] as const

function components(graph: Snapshot, edges: Snapshot['edges']) {
  return createWeaklyConnectedComponents(
    createGraphStore({
      nodes: graph.nodes.map(({ id }) => ({ id })),
      edges: edges.map(({ id, source, target, directed }) => ({
        id,
        source,
        target,
        directed
      }))
    }).snapshot()
  )
}

function scorePartition(
  graph: Snapshot,
  edges: Snapshot['edges'],
  groups: Groups
) {
  const groupOf = new Map<GraphId, number>()
  groups.forEach((group, index) => {
    group.forEach((id) => groupOf.set(id, index))
  })
  // A stored edge can reference a node using a different ID type.
  const groupOfKey = new Map(
    graph.nodes.map(({ id, key }) => [key, groupOf.get(id)!])
  )
  const internal = groups.map(() => 0)
  const volume = groups.map(() => 0)
  const inside = []
  let total = 0
  let cut = 0
  for (const edge of edges) {
    const a = groupOfKey.get(edge.sourceKey)!
    const b = groupOfKey.get(edge.targetKey)!
    const weight = edge.data!.weight
    total += weight
    volume[a] += weight
    volume[b] += weight
    if (a === b) {
      inside.push(edge)
      internal[a] += weight
    } else {
      cut += weight
    }
  }
  const componentCount = groups.map(() => 0)
  for (const component of components(graph, inside))
    componentCount[groupOf.get(component[0])!]++
  return {
    modularity: total
      ? internal.reduce(
          (sum, weight, index) =>
            sum + weight / total - (volume[index] / (2 * total)) ** 2,
          0
        )
      : null,
    disconnected: componentCount.filter((count) => count > 1).length,
    cut,
    total
  }
}

export function compareCommunities(
  input: WeightedGraph,
  minimumWeight: number,
  now = () => performance.now()
) {
  if (
    input.nodes.length > communityLimits.nodes ||
    (input.edges?.length ?? 0) > communityLimits.edges
  )
    throw new RangeError(
      'The recipe accepts up to 256 nodes and 2048 edge records.'
    )
  if (
    !Number.isFinite(minimumWeight) ||
    minimumWeight <= 0 ||
    minimumWeight > 10
  )
    throw new RangeError(
      'The minimum link weight must be above 0 and at most 10.'
    )
  for (const edge of input.edges ?? []) {
    const weight = edge.data?.weight
    if (
      typeof weight !== 'number' ||
      !Number.isFinite(weight) ||
      weight < 0 ||
      weight > 10
    )
      throw new RangeError('Every edge needs a finite weight from 0 to 10.')
  }

  const graph = createGraphStore(input).snapshot()
  const positive = graph.edges.filter(
    (edge) => edge.sourceKey !== edge.targetKey && edge.data!.weight > 0
  )
  // Both propagation runs skip zero weights and loops. Each positive record
  // gets one vote in the unit run, irrespective of its original direction.
  const order = new Map(graph.nodes.map(({ id }, index) => [id, index]))
  const options = {
    projection: 'undirected',
    seed: communityLimits.seed,
    maxIterations: communityLimits.iterations,
    maxEdgeVisits: communityLimits.edgeVisits
  } as const
  const rows = methods.map((method) => {
    const start = now()
    const propagation =
      method === 'Strong-link components'
        ? null
        : detectCommunities(graph, {
            ...options,
            weight: (edge) =>
              method === 'Unit votes'
                ? Number(edge.data!.weight > 0)
                : edge.data!.weight
          })
    const membership = propagation
      ? propagation.communities.map(({ nodeIds }) => nodeIds)
      : components(
          graph,
          positive.filter((edge) => edge.data!.weight >= minimumWeight)
        )
    const elapsedMs = now() - start
    const groups = membership
      .map((ids) => [...ids].sort((a, b) => order.get(a)! - order.get(b)!))
      .sort((a, b) => order.get(a[0])! - order.get(b[0])!)
    return {
      method,
      groups,
      elapsedMs,
      work: propagation && {
        seed: propagation.seed,
        status: propagation.status,
        iterations: propagation.iterations,
        edgeVisits: propagation.edgeVisits
      },
      ...scorePartition(graph, positive, groups)
    }
  })
  return { graph, rows }
}

type Link = [source: string, target: string, weight: number]
const withinBlocks: Link[] = [
  ['A1', 'A2', 3],
  ['A1', 'A3', 3],
  ['A2', 'A3', 3],
  ['B1', 'B2', 3],
  ['B1', 'B3', 3],
  ['B2', 'B3', 3]
]
const position = [
  { x: 45, y: 90 },
  { x: 103, y: 42 },
  { x: 112, y: 137 },
  { x: 222, y: 90 },
  { x: 278, y: 42 },
  { x: 288, y: 137 },
  { x: 335, y: 90 }
]

function scenario(
  title: string,
  question: string,
  links: Link[],
  directed = false
) {
  const ids = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', ...(directed ? ['QA'] : [])]
  const graph: WeightedGraph = {
    nodes: ids.map((id, index) => ({
      id,
      label: id,
      position: position[index]
    })),
    edges: links.map(([source, target, weight], index) => ({
      id: 'link-' + index,
      source,
      target,
      directed,
      data: { weight }
    }))
  }
  return { title, question, graph }
}

function crossLinks(weight: number) {
  return ['A1', 'A2', 'A3'].flatMap((from) =>
    ['B1', 'B2', 'B3'].map((to): Link => [from, to, weight])
  )
}

export const communityScenarios = [
  scenario(
    'Single bridge',
    'Do two tightly linked teams remain distinct when they share one occasional handoff?',
    [...withinBlocks, ['A3', 'B1', 1]]
  ),
  scenario(
    'Dense cross-links',
    'Which teams would still work together if we considered only their strongest links?',
    [...withinBlocks, ...crossLinks(2.25)]
  ),
  scenario(
    'Lighter cross-links',
    'The links are in the same places as in Dense cross-links. Does changing only their weights change the partition?',
    [...withinBlocks, ...crossLinks(1)]
  ),
  scenario(
    'One-way handoff',
    'A3 hands off to B1. Can weak communities tell us whether work can flow back to A3?',
    [...withinBlocks, ['A3', 'B1', 2], ['B3', 'QA', 0]],
    true
  )
]

const colors = [
  '#155e75',
  '#914120',
  '#374b91',
  '#5e3e72',
  '#396221',
  '#944167'
]
type Row = ReturnType<typeof compareCommunities>['rows'][number]

function CommunityDiagram({
  input,
  groups
}: {
  input: WeightedGraph
  groups: Groups
}) {
  const surface = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const groupById = new Map(
      groups.flatMap((ids, i) => ids.map((id) => [id, i] as const))
    )
    const engine = createGraphEngine<unknown, Weight>({
      graph: input,
      renderer: new CanvasGraphRenderer({ labels: { mode: 'all' } }),
      styleRules: {
        nodes: [
          {
            id: 'community-fill',
            appearance: (node) => ({
              node: {
                fill: colors[groupById.get(node.id)! % colors.length],
                radius: 12
              }
            })
          }
        ],
        edges: [
          {
            id: 'record-strength',
            appearance: (edge) => {
              const weight = edge.data!.weight
              return {
                edge: {
                  stroke: weight >= 3 ? '#425772' : '#895324',
                  strokeWidth: weight >= 3 ? 2.5 : 1.5,
                  strokeDash: weight >= 3 ? [] : [4, 4],
                  arrow: { end: edge.directed },
                  opacity: weight ? 1 : 0.32
                }
              }
            }
          }
        ]
      }
    })
    engine.mount(surface.current!)
    engine.fitToView({ padding: 32, extent: 'rendered' })
    return () => engine.destroy()
  }, [input, groups])

  return (
    <div
      role="img"
      aria-label="Original network colored by measured group. The memberships and original links are listed below."
      ref={surface}
      style={{
        position: 'relative',
        height: 212,
        minWidth: 0,
        background: '#f5f8fc',
        border: '1px solid #becbda',
        borderRadius: 8
      }}
    />
  )
}

function ResultCard({ row }: { row: Row }) {
  return (
    <section
      aria-label={row.method}
      style={{
        border: '1px solid #8997ab',
        borderRadius: 8,
        padding: '0.75rem'
      }}
    >
      <h3 style={{ marginTop: 0 }}>{row.method}</h3>
      <dl style={{ margin: 0 }}>
        <dt>Groups</dt>
        <dd>{row.groups.length}</dd>
        <dt>Disconnected groups (weak)</dt>
        <dd>{row.disconnected}</dd>
        <dt>Weighted modularity</dt>
        <dd>{row.modularity?.toFixed(3) ?? 'Undefined'}</dd>
        <dt>Weight across groups</dt>
        <dd>
          {row.cut} of {row.total}
        </dd>
        <dt>Algorithm time (this run)</dt>
        <dd>{row.elapsedMs.toFixed(2)} ms</dd>
      </dl>
      <p>
        {row.work
          ? `Seed ${row.work.seed} · ${row.work.status} · ${row.work.iterations} sweeps · ${row.work.edgeVisits} arc visits`
          : 'One weak-component scan after filtering by weight.'}
      </p>
      {row.work && row.work.status !== 'converged' && (
        <p>Partial result. The run reached its work limit.</p>
      )}
    </section>
  )
}

export function CommunityComparison() {
  const [fixtureIndex, setFixtureIndex] = useState(1)
  const [minimum, setMinimum] = useState(3)
  const [method, setMethod] = useState(2)
  const fixture = communityScenarios[fixtureIndex]
  const [comparison, setComparison] = useState(() =>
    compareCommunities(communityScenarios[1].graph, 3)
  )
  const selected = comparison.rows[method]

  return (
    <section aria-label="Community comparison">
      <h1>Compare two ways to find communities</h1>
      <p>
        Compare communities found by an algorithm with groups formed by a
        minimum link weight.
      </p>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem 1.25rem',
          alignItems: 'end'
        }}
      >
        <label>
          Network
          <br />
          <select
            value={fixtureIndex}
            onChange={(event) => {
              const index = Number(event.currentTarget.value)
              setFixtureIndex(index)
              setComparison(
                compareCommunities(communityScenarios[index].graph, minimum)
              )
            }}
          >
            {communityScenarios.map(({ title }, index) => (
              <option key={title} value={index}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Minimum link weight
          <br />
          <select
            value={minimum}
            onChange={(event) => {
              const weight = Number(event.currentTarget.value)
              setMinimum(weight)
              setComparison(compareCommunities(fixture.graph, weight))
            }}
          >
            {[1, 2, 3, 4].map((weight) => (
              <option key={weight}>{weight}</option>
            ))}
          </select>
        </label>
        <label>
          Color network by
          <br />
          <select
            value={method}
            onChange={(event) => setMethod(Number(event.currentTarget.value))}
          >
            {methods.map((label, index) => (
              <option key={label} value={index}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>{fixture.question}</p>
      <p role="status">
        {selected.method} · {selected.groups.length}{' '}
        {selected.groups.length === 1 ? 'group' : 'groups'} ·{' '}
        {comparison.graph.nodes.length} nodes · {comparison.graph.edges.length}{' '}
        original links
      </p>
      <CommunityDiagram input={fixture.graph} groups={selected.groups} />
      <p>
        Arrows show original direction. Dashed lines have weight below 3. The
        cutoff changes group membership while all original links stay visible.
        Weak groups give no evidence of a return route.
      </p>
      <h2>Memberships</h2>
      <ol
        aria-label="Group memberships"
        style={{ paddingInlineStart: '1.5rem' }}
      >
        {selected.groups.map((ids, index) => (
          <li key={ids[0]}>
            <span
              aria-hidden="true"
              style={{
                display: 'inline-block',
                width: '0.8em',
                height: '0.8em',
                background: colors[index % colors.length],
                marginInlineEnd: '0.4em'
              }}
            />
            {ids.join(', ')}
          </li>
        ))}
      </ol>
      <h2>Quality and work on the same input</h2>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            'repeat(auto-fit, minmax(min(100%, 15rem), 1fr))',
          gap: '0.75rem'
        }}
      >
        {comparison.rows.map((row) => (
          <ResultCard key={row.method} row={row} />
        ))}
      </div>
      <p>
        Modularity, cut weight and connectivity use all positive non-loop links
        for every method. Higher modularity is one comparison, and a cutoff can
        answer a finer question even when its score falls. Timing excludes
        scoring and drawing.
      </p>
      <details>
        <summary>Original links and weights</summary>
        <ul>
          {comparison.graph.edges.map((edge) => (
            <li key={edge.key}>
              {edge.source} {edge.directed ? '→' : '↔'} {edge.target} · weight{' '}
              {edge.data!.weight}
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}
