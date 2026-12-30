import {
  createConnectionsQuestion,
  createConnectorsQuestion,
  createChainSearch,
  createCoreQuestion,
  createGroupsQuestion,
  createInfluenceQuestion,
  createLinksQuestion,
  createPartsQuestion,
  createRingSearch,
  createStarSearch,
  createTriangleSearch,
  createWeakPointsQuestion,
  findPatternInSlices
} from '@graphspotlight/analytics'
import type { GraphEdge, GraphNode, RawGraph } from '@graphspotlight/core'
import {
  attachGraphAnalysis,
  attachGraphChanges,
  attachGraphHistory,
  attachGraphNotes,
  attachGraphPatternFinder,
  attachGraphTimeline,
  type GraphChangesHandle,
  type GraphEngine,
  type GraphItem,
  type GraphPatternField,
  type GraphPatternFinderHandle,
  type GraphPatternFinderOptions,
  type GraphTimelineHandle
} from '@graphspotlight/engine'
import {
  attachGraphEventTimeline,
  type GraphEventTimelineHandle
} from '@graphspotlight/event-timeline'
import {
  createGraphAnnotations,
  type GraphAnnotation
} from '@graphspotlight/renderer'
import type { createToolbar } from './controls'
import type {
  ColumnValue,
  EdgeData,
  Earlier,
  Model,
  NodeData,
  Options
} from './model'

interface Parts {
  readonly engine: GraphEngine<NodeData, EdgeData>
  readonly model: Model
  readonly stage: HTMLElement
  /** Below the graph. */
  readonly timeline: HTMLElement
  readonly events: HTMLElement
  readonly toolbar: ReturnType<typeof createToolbar>
  readonly onSelectionChange: never
}

type Item = GraphNode<NodeData> | GraphEdge<EdgeData>

/** Panels that a view shows only when Python asks for them. */
export function attachPanels(parts: Parts) {
  const { engine, model, stage, toolbar, onSelectionChange } = parts
  const { ownerDocument: document } = stage
  const onError = (error: unknown) => console.error('GraphSpotlight:', error)
  const common = { openGroups: true, onError, onSelectionChange }
  const corners = {
    left: document.createElement('div'),
    right: document.createElement('div')
  }
  for (const [side, element] of Object.entries(corners)) {
    element.className = 'graphspotlight-panels'
    element.dataset.side = side
    stage.append(element)
  }

  /** Adds a control while its option is on. */
  const control = (
    parent: HTMLElement,
    attach: (element: HTMLElement) => () => void
  ) => {
    let remove: (() => void) | undefined
    return (isOn: boolean) => {
      if (isOn === !!remove) return
      if (remove) return void remove()
      const element = document.createElement('div')
      parent.append(element)
      const detach = attach(element)
      remove = () => {
        remove = undefined
        detach()
        element.remove()
      }
    }
  }

  let changes: GraphChangesHandle<NodeData, EdgeData> | undefined
  let earlier: Earlier | null | undefined
  let before: RawGraph<NodeData, EdgeData> | null = null
  const changeOptions = () => ({
    ...common,
    before,
    fields: (item: GraphItem<NodeData, EdgeData>) =>
      (item.type === 'node' ? item.node.data : item.edge.data)?.fields ?? {},
    formatValue: (value: unknown) =>
      Array.isArray(value) ? value.join(', ') : undefined
  })

  let patterns: GraphPatternFinderHandle<NodeData, EdgeData> | undefined
  let shownPatterns = ''
  let patternFields: readonly GraphPatternField<NodeData, EdgeData>[] = []
  let arePatternsChosen = false
  const patternOptions = (): GraphPatternFinderOptions<NodeData, EdgeData> => ({
    ...common,
    find: findPatternInSlices,
    shapes: [
      createTriangleSearch(),
      createStarSearch(),
      createRingSearch(),
      createChainSearch()
    ],
    fields: patternFields,
    ...(arePatternsChosen && {
      defaultFields: patternFields.map(({ id }) => id!)
    })
  })

  let events: GraphEventTimelineHandle<NodeData, EdgeData> | undefined
  let shownEvents = ''

  let time: GraphTimelineHandle<NodeData, EdgeData> | undefined
  let shownTime = ''

  const notes = createGraphAnnotations({ version: 1, annotations: [] })
  let isReading = false
  function readNotes() {
    const wanted = model.get('_notes') ?? []
    if (JSON.stringify(wanted) === JSON.stringify(notes.capture().annotations))
      return
    isReading = true
    try {
      notes.replace(wanted)
    } catch (error) {
      onError(error)
    } finally {
      isReading = false
    }
  }
  const stopNotes = notes.subscribe(({ annotations }) => {
    if (isReading) return
    model.set('_notes', annotations as GraphAnnotation[])
    model.save_changes()
  })
  readNotes()
  model.on('change:_notes', readNotes)

  const controls = {
    analysis: control(corners.left, (element) =>
      attachGraphAnalysis(element, engine, {
        ...common,
        questions: [
          createConnectionsQuestion(),
          createConnectorsQuestion(),
          createInfluenceQuestion(),
          createGroupsQuestion(),
          createWeakPointsQuestion(),
          createCoreQuestion(),
          createLinksQuestion(),
          createPartsQuestion()
        ]
      })
    ),
    changes: control(corners.left, (element) => {
      changes = attachGraphChanges(element, engine, changeOptions())
      return () => {
        changes?.()
        changes = undefined
      }
    }),
    patterns: control(corners.left, (element) => {
      patterns = attachGraphPatternFinder(element, engine, patternOptions())
      return () => {
        patterns?.()
        patterns = undefined
      }
    }),
    notes: control(corners.right, (element) =>
      attachGraphNotes(element, engine, { ...common, notes })
    ),
    history: control(toolbar.history, (element) =>
      attachGraphHistory(element, engine, { onSelectionChange, onError })
    )
  }

  return {
    update(options: Options) {
      controls.analysis(!!options.analysis)
      controls.notes(!!options.notes)
      controls.history(!!options.history)
      if (options.before !== earlier) {
        earlier = options.before
        before = earlier ? toEarlierGraph(earlier) : null
        changes?.update(changeOptions())
      }
      controls.changes(!!before)

      const nextPatterns = JSON.stringify([options.patterns, options.columns])
      if (nextPatterns !== shownPatterns) {
        shownPatterns = nextPatterns
        patternFields = toFields(options)
        arePatternsChosen = !!options.patterns?.chosen
        patterns?.update(patternOptions())
      }
      controls.patterns(!!options.patterns)

      const nextEvents = JSON.stringify(options.events ?? null)
      if (nextEvents !== shownEvents) {
        shownEvents = nextEvents
        events?.()
        events = undefined
        parts.events.replaceChildren()
        if (options.events) {
          const element = document.createElement('div')
          element.style.height = '100%'
          parts.events.append(element)
          events = attachGraphEventTimeline(element, engine, {
            ...common,
            edgeTime: read(options.events) as never
          })
        }
      }

      const { timeline } = options
      const next = JSON.stringify(timeline ?? null)
      if (next === shownTime) return
      shownTime = next
      time?.()
      time = undefined
      parts.timeline.style.display = timeline ? '' : 'none'
      if (!timeline) return
      const element = document.createElement('div')
      parts.timeline.replaceChildren(element)
      time = attachGraphTimeline(element, engine, {
        nodeTime: read(timeline.nodes) as never,
        edgeTime: read(timeline.edges) as never,
        onError
      })
    },
    dispose() {
      model.off('change:_notes', readNotes)
      stopNotes()
      time?.()
      events?.()
      for (const set of Object.values(controls)) set(false)
    }
  }
}

/** Reads one moment, or a start and an end. */
const read =
  (columns: readonly number[] | undefined) =>
  ({ data }: Item) => {
    if (!columns) return null
    const [from, to] = columns.map((index) => toTime(data?.values?.[index]))
    if (columns.length < 2) return from
    return from == null && to == null ? null : { from, to }
  }

/** The same name for nodes and edges stays two fields. */
function toFields({
  patterns,
  columns
}: Options): GraphPatternField<NodeData, EdgeData>[] {
  if (!patterns) return []
  const value =
    (index: number) =>
    ({ data }: Item) => {
      const found = data?.values?.[index]
      return typeof found === 'object' ? found?.join(', ') : found
    }
  return [
    ...patterns.nodes.map((index) => ({
      id: `nodes-${index}`,
      label: columns!.nodes[index]!.label,
      nodeValue: value(index)
    })),
    ...patterns.edges.map((index) => ({
      id: `edges-${index}`,
      label: columns!.edges[index]!.label,
      edgeValue: value(index)
    }))
  ]
}

const toTime = (value: ColumnValue | undefined) =>
  typeof value === 'string'
    ? new Date(value)
    : typeof value === 'number'
      ? value
      : null

const toEarlierGraph = ({
  nodes,
  edges
}: Earlier): RawGraph<NodeData, EdgeData> => ({
  nodes: nodes.map(({ id, label, fields }) => ({
    id,
    label,
    data: { fields }
  })),
  edges: edges.map(({ id, source, target, directed, label, fields }) => ({
    id,
    source,
    target,
    directed,
    ...(label && { label }),
    data: { fields }
  }))
})
