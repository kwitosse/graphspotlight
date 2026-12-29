import { connectNodes } from '@graphspotlight/analytics'
import {
  attachGraphDescription,
  attachGraphHistory,
  attachGraphPathFinder,
  createGraphEngine,
  startInitialLayout,
  type GraphConnection,
  type GraphConnectNodes,
  type GraphDescriptionHandle,
  type GraphDescriptionOptions,
  type GraphHistoryHandle,
  type GraphHistoryOptions,
  type GraphHistoryStep,
  type GraphHistoryTexts,
  type GraphPathFinderChange,
  type GraphPathFinderHandle,
  type GraphPathFinderOptions,
  type GraphPathFinderTexts
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Trail {
  readonly minutes: number
}
// Invented trails between huts, with the time to walk them.
const trails: readonly [from: string, to: string, minutes: number][] = [
  ['Valley', 'Lower hut', 60],
  ['Valley', 'Lake', 45],
  ['Lake', 'Waterfall', 30],
  ['Waterfall', 'Lower hut', 25],
  ['Lower hut', 'Ridge', 90],
  ['Lake', 'Forest hut', 80],
  ['Forest hut', 'Ridge', 40],
  ['Ridge', 'Summit', 70]
]
const german: {
  finder: GraphPathFinderTexts
  history: GraphHistoryTexts
  description: GraphDescriptionOptions['text']
} = {
  finder: {
    title: 'Weg suchen',
    from: 'Von',
    to: 'Nach',
    choose: 'Klick auf einen Ort oder tippe seinen Namen.',
    swap: 'Tauschen',
    add: 'Ort hinzufügen',
    remove: 'Entfernen',
    between: 'Dazwischen',
    apart: (first, others) =>
      `Von ${first} führt kein Weg nach ${others.join(', ')}.`,
    close: 'Schließen',
    previous: 'Voriger Weg',
    next: 'Nächster Weg',
    steps: (count) => `${count} Etappen`,
    position: (position, count) => `Weg ${position} von ${count}`,
    same: 'Wähle zwei verschiedene Orte.',
    noPath: (reason, from, to) =>
      reason === 'none'
        ? `Von ${from} führt kein Weg nach ${to}.`
        : `Der Weg von ${from} nach ${to} ist hier nicht zu sehen.`,
    noResults: 'Keine Treffer',
    hidden: 'ausgeblendet',
    results: (count) => `${count} Treffer`
  },
  history: {
    group: 'Verlauf',
    back: 'Zurück',
    forward: 'Vor',
    steps: 'Schritte',
    step: ({ part, names, count }) =>
      count > 1
        ? `${count} Orte ausgewählt`
        : part === 'start'
          ? 'Anfang'
          : names.join(' bis ') || 'Ansicht bewegt'
  },
  description: (summary) =>
    [
      `${summary.nodeCount} Orte und ${summary.edgeCount} Wege.`,
      summary.partCount > 1 && `${summary.partCount} getrennte Teile.`,
      summary.nodesWithoutEdges > 0 &&
        `${summary.nodesWithoutEdges} Orte ohne Weg.`,
      ...summary.groups.map(
        ({ label, nodeCount }) => `Gebiet ${label} mit ${nodeCount} Orten.`
      ),
      ...summary.mostConnected.map(
        ({ label, edgeCount }) => `${label} hat ${edgeCount} Wege.`
      ),
      summary.direction === 'down' && 'Die Wege führen nach unten.',
      summary.hasLoops && 'Es gibt Rundwege.'
    ]
      .filter(Boolean)
      .join(' ')
}

/** Your own method can go here. It only has to give an answer of this shape. */
const connect: GraphConnectNodes<Trail> = (
  graph,
  nodeIds,
  { direction, weight, maxSteps }
) => {
  const found = connectNodes(graph, nodeIds, { direction, weight, maxSteps })
  if (!found) return null
  const { edgeIds, totalWeight, parts } = found
  return { nodeIds: found.nodeIds, edgeIds, totalWeight, parts }
}
const describe = ({ nodeIds, edgeIds, weight, parts }: GraphConnection) =>
  parts.length > 1
    ? 'Some places have no trail'
    : `${weight} minutes and ${edgeIds.length} trails through ${nodeIds.length} places`

/** The controls behind the React components, for an app without React. */
export function mountTrails(
  surface: HTMLElement,
  elements: {
    finder: HTMLElement
    history: HTMLElement
    description: HTMLElement
  },
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer<unknown, Trail>()
  const engine = createGraphEngine<unknown, Trail>({
    graph: {
      nodes: [...new Set(trails.flatMap(([from, to]) => [from, to]))].map(
        (id) => ({ id, label: id })
      ),
      edges: trails.map(([source, target, minutes]) => ({
        id: `${source} to ${target}`,
        source,
        target,
        label: `${minutes} min`,
        data: { minutes }
      }))
    },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    })
  })
  engine.mount(surface)
  startInitialLayout(engine)
  const input = attachGraphInput(surface, engine, renderer)

  const finderOptions: GraphPathFinderOptions<Trail> = {
    defaultOpen: false,
    weight: ({ data }) => data?.minutes ?? 0,
    formatWeight: (minutes) => `${minutes} min`,
    connect,
    moreIds: [],
    onPathChange: ({
      sourceId,
      targetId,
      moreIds,
      path,
      connection
    }: GraphPathFinderChange) =>
      report(
        connection
          ? `${describe(connection)}, with ${moreIds?.join(', ')}`
          : path
            ? `${path.weight} minutes and ${path.edgeIds.length} trails from ${sourceId} to ${targetId}`
            : 'No path'
      ),
    onError: (error) => report(String(error))
  }
  const finder: GraphPathFinderHandle<Trail> = attachGraphPathFinder(
    elements.finder,
    engine,
    finderOptions
  )
  const historyOptions: GraphHistoryOptions = {
    // Steps of an earlier visit, for example from your database.
    defaultState: { steps: [], current: -1 },
    onError: (error) => report(String(error)),
    onHistoryChange({ steps, current }) {
      const step: GraphHistoryStep | undefined = steps[current]
      report(step?.name ?? 'No steps')
    }
  }
  const history: GraphHistoryHandle = attachGraphHistory(
    elements.history,
    engine,
    historyOptions
  )
  const description: GraphDescriptionHandle = attachGraphDescription(
    elements.description,
    engine,
    { onError: (error) => report(String(error)) }
  )
  let saved = history.getState()

  return {
    toSummit: () => finder.open({ sourceId: 'Valley', targetId: 'Summit' }),
    toThreeHuts: () =>
      finder.open({
        sourceId: 'Valley',
        targetId: 'Lower hut',
        moreIds: ['Forest hut']
      }),
    close: () => finder.close(),
    back: () => history.back(),
    forward: () => history.forward(),
    save() {
      saved = history.getState()
      const { zoom } = saved.steps.at(-1)?.view.camera as { zoom: number }
      report(`Saved ${saved.steps.length} steps at zoom ${zoom.toFixed(1)}`)
    },
    load() {
      history.setState(saved)
      // Shows the graph as it was in that step.
      history.goTo(saved.current)
    },
    forget: () => history.clear(),
    translate() {
      finder.update({ ...finderOptions, labels: german.finder })
      history.update({ ...historyOptions, labels: german.history })
      description.update({ text: german.description })
    },
    destroy() {
      // Each part can also be removed on its own.
      finder()
      history()
      description()
      input()
      engine.destroy()
    }
  }
}
