import {
  createPatternSearch,
  createStarSearch,
  findPattern,
  findPatternInSlices,
  type ChainSearchOptions,
  type FindPatternOptions,
  type FindPatternResult,
  type GraphPattern,
  type GraphPatternEdge,
  type GraphPatternNode,
  type OwnPatternSearchOptions,
  type PatternMatch,
  type PatternSearch,
  type PatternSearchTexts,
  type RingSearchOptions,
  type StarSearchOptions
} from '@graphspotlight/analytics'
import {
  createChainSearch,
  createRingSearch,
  createTriangleSearch
} from '@graphspotlight/analytics'
import type { GraphEdge, GraphNode } from '@graphspotlight/core'
import {
  attachGraphPatternFinder,
  createGraphEngine,
  startInitialLayout,
  type GraphFindPattern,
  type GraphFoundPattern,
  type GraphPatternField,
  type GraphPatternFinderChange,
  type GraphPatternFinderHandle,
  type GraphPatternFinderOptions,
  type GraphPatternFinderTarget,
  type GraphPatternFinderTexts,
  type GraphPatternMatch,
  type GraphPatternShape,
  type GraphSearchedPattern
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Part {
  type: string
  hours: number
}
interface Joint {
  type: 'drives' | 'sits on'
  isLeaking: boolean
}
// An invented plant. Each motor drives a pump, and both sit on a frame.
const units = [1, 2, 3, 4, 5]
const parts = units.flatMap((unit) =>
  ['Motor', 'Pump', 'Frame'].map((type) => ({
    id: `${type} ${unit}`,
    label: `${type} ${unit}`,
    data: { type, hours: unit * 900 } satisfies Part
  }))
)
const joints = units.flatMap((unit) => [
  joint(`Motor ${unit}`, `Pump ${unit}`, 'drives', unit % 2 === 0),
  joint(`Motor ${unit}`, `Frame ${unit}`, 'sits on', false),
  // The third pump stands on the frame of the second.
  joint(`Pump ${unit}`, `Frame ${unit === 3 ? 2 : unit}`, 'sits on', false),
  ...(unit > 1
    ? [joint(`Pump ${unit - 1}`, `Pump ${unit}`, 'drives', false)]
    : [])
])
function joint(
  source: string,
  target: string,
  type: Joint['type'],
  isLeaking: boolean
) {
  const data: Joint = { type, isLeaking }
  return { id: `${source} ${type} ${target}`, source, target, data }
}

const is =
  (type: string) =>
  ({ data }: GraphNode<Part>) =>
    data?.type === type
const motor: GraphPatternNode<Part> = { id: 'motor', where: is('Motor') }
const pump: GraphPatternNode<Part> = { id: 'pump', where: is('Pump') }
const frame: GraphPatternNode<Part> = { id: 'frame', where: is('Frame') }
const drives: GraphPatternEdge<Joint> = {
  source: 'motor',
  target: 'pump',
  where: ({ data }) => data?.type === 'drives'
}
/** A motor on a frame that its pump does not share. */
const crooked: GraphPattern<Part, Joint> = {
  nodes: [motor, pump, frame],
  edges: [
    drives,
    { source: 'motor', target: 'frame' },
    { source: 'pump', target: 'frame', directed: false, absent: true }
  ]
}
const leaking: GraphPattern<Part, Joint> = {
  nodes: [motor, pump],
  edges: [{ ...drives, where: ({ data }) => data?.isLeaking === true }]
}
const leakTexts: OwnPatternSearchOptions = {
  id: 'leaks',
  label: 'Leaky gaskets',
  meaning: 'A motor and a pump with a leak between them.'
}
const leaks: PatternSearch<Part, Joint> = createPatternSearch(
  leaking,
  leakTexts
)

/** One pump drives the next. The panel makes patterns of this form as well. */
const pumpRow: GraphSearchedPattern<Part, Joint> = {
  nodes: [
    { id: 'first', where: is('Pump') },
    { id: 'second', where: is('Pump') }
  ],
  edges: [
    {
      source: 'first',
      target: 'second',
      directed: true,
      where: ({ data }) => data?.type === 'drives'
    }
  ]
}
const rows: PatternSearch<Part, Joint> = {
  id: 'rows',
  label: 'Pumps in a row',
  meaning: 'A pump that drives another one.',
  run: (graph, { maxMatches, signal } = {}) =>
    findPatternInSlices(graph, pumpRow, { maxMatches, signal })
}

const starOptions: StarSearchOptions = { minLeaves: 2 }
const chainOptions: ChainSearchOptions = { minNodes: 3 }
const ringOptions: RingSearchOptions = { minNodes: 4, maxNodes: 5 }
const triangleTexts: PatternSearchTexts = { label: 'Complete units' }

/** Looks at one kind of part, like a server that knows them all. */
const oldest: GraphPatternShape<Part, Joint> = {
  id: 'oldest',
  label: 'Oldest motor',
  run: async ({ nodes }, { signal }): Promise<GraphFoundPattern> => {
    signal.throwIfAborted()
    const [first] = nodes
      .filter(is('Motor'))
      .sort((a, b) => (b.data?.hours ?? 0) - (a.data?.hours ?? 0))
    const matches: GraphPatternMatch[] = first
      ? [{ nodeIds: [first.id], edgeIds: [] }]
      : []
    return { matches, status: 'complete' }
  }
}

const limits: FindPatternOptions = { maxMatches: 200, maxSteps: 5_000_000 }
/** The panel gives the pattern. The app can set limits and watch. */
const find: GraphFindPattern<Part, Joint> = (
  graph,
  pattern: GraphSearchedPattern<Part, Joint>,
  { maxMatches, signal }
) => findPatternInSlices(graph, pattern, { ...limits, maxMatches, signal })

const fields: GraphPatternField<Part, Joint>[] = [
  { id: 'part', label: 'Part', nodeValue: ({ data }) => data?.type },
  {
    id: 'joint',
    label: 'Joint',
    edgeValue: ({ data }: GraphEdge<Joint>) => data?.type
  }
]
const texts: GraphPatternFinderTexts = { title: 'Find parts' }
const unit: GraphPatternFinderTarget = {
  nodeIds: ['Motor 1', 'Pump 1', 'Frame 1']
}

/** The panel behind the React component, for an app without React. */
export function mountParts(
  surface: HTMLElement,
  element: HTMLElement,
  report: (text: string) => void
): () => void {
  const renderer = new CanvasGraphRenderer<Part, Joint>()
  const engine = createGraphEngine<Part, Joint>({
    graph: { nodes: parts, edges: joints },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    })
  })
  engine.mount(surface)
  startInitialLayout(engine)
  const input = attachGraphInput(surface, engine, renderer)

  // Without a panel, one call gives the answer.
  const { matches, status, steps }: FindPatternResult = findPattern(
    engine.snapshot(),
    crooked
  )
  const nameOf = ({ nodeIds, edgeIds }: PatternMatch) =>
    `${nodeIds.join(', ')} with ${edgeIds.length} joints`
  report(`${matches.map(nameOf).join('; ')} (${status}, ${steps} steps)`)

  const reportChange = (change: GraphPatternFinderChange | null) =>
    report(
      change ? `${change.matches.length} places, ${change.status}` : 'No search'
    )
  const options: GraphPatternFinderOptions<Part, Joint> = {
    find,
    shapes: [
      leaks,
      rows,
      createTriangleSearch(triangleTexts),
      createStarSearch(starOptions),
      createRingSearch(ringOptions),
      createChainSearch(chainOptions),
      oldest
    ],
    fields,
    defaultFields: ['part', 'joint'],
    onError: (error) => report(String(error))
  }
  const finder: GraphPatternFinderHandle<Part, Joint> =
    attachGraphPatternFinder(element, engine, options)
  finder.open(unit)
  // From here on, the app hears about each search.
  finder.update({ ...options, labels: texts, onMatchChange: reportChange })
  return () => {
    finder.close()
    finder()
    input()
    engine.destroy()
  }
}
