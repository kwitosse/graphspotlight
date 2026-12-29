/**
 * A React graph with several controls at once, and a random person who clicks,
 * types, drags, goes back and closes it again. The same seed does the same.
 */
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import {
  connectNodes,
  createStarSearch,
  createTriangleSearch,
  findPatternInSlices
} from '@graphspotlight/analytics'
import type { GraphId, RawGraph } from '@graphspotlight/core'
import {
  createAutoLayout,
  createHierarchicalLayout,
  createOrganicLayout,
  createOrthogonalLayout
} from '@graphspotlight/layouts'
import {
  Graph,
  GraphChanges,
  GraphEventTimeline,
  GraphFilter,
  GraphGrid,
  GraphHiddenNote,
  GraphHistory,
  GraphExpand,
  GraphPathFinder,
  GraphPatternFinder,
  GraphSearch,
  GraphTable,
  type GraphHistoryRef,
  type GraphRef
} from '@graphspotlight/react'

interface Item {
  readonly team: string
  readonly cost: number
}
interface Outcome {
  readonly problem: string
  readonly actions: readonly string[]
}
declare global {
  interface Window {
    explore(seed: number): Promise<Outcome>
  }
}

/** Longer than the history needs to finish a step. */
const REST = 520
const wait = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))

function createRandom(seed: number) {
  let state = seed * 7919 + 1
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647
  next()
  return {
    int: (limit: number) => Math.floor(next() * limit),
    chance: (probability: number) => next() < probability,
    pick: <T>(values: readonly T[]): T | undefined =>
      values[Math.floor(next() * values.length)]
  }
}
type Random = ReturnType<typeof createRandom>

function randomGraph({ int, chance }: Random): RawGraph<Item> {
  const count = int(14)
  return {
    nodes: Array.from({ length: count }, (_, index) => ({
      id: `n${index}`,
      label: chance(0.2) ? 'A much longer name' : `Node ${index}`,
      data: { team: `Team ${int(3)}`, cost: int(50) }
    })),
    edges: Array.from({ length: count && int(count * 2) }, (_, index) => ({
      id: `e${index}`,
      source: `n${int(count)}`,
      target: `n${int(count)}`,
      directed: true
    }))
  }
}

/** Several edges share a day, and every fifth edge has no time. */
const timeOf = ({ id }: { id: GraphId }) => {
  const index = Number(/\d+$/.exec(String(id))![0])
  return index % 5 === 4 ? undefined : Date.UTC(2026, 0, (index % 7) ** 2)
}

const facets = [
  { label: 'Team', nodeValue: ({ data }: { data?: Item }) => data?.team },
  {
    label: 'Cost',
    range: true,
    nodeValue: ({ data }: { data?: Item }) => data?.cost
  }
]

const shapes = [createTriangleSearch(), createStarSearch()]

// Firefox and WebKit capture only pointers of a real device.
Element.prototype.setPointerCapture = () => {}

window.explore = async (seed) => {
  const random = createRandom(seed)
  const { int, chance, pick } = random
  let graph = randomGraph(random)
  // The history does not keep data, so only half of the runs change it.
  const changesData = chance(0.5)
  const layouts = [
    undefined,
    createAutoLayout(),
    createHierarchicalLayout({ keepOrder: true }),
    createOrthogonalLayout(),
    createOrganicLayout({ shapes: true })
  ]
  const layout = pick(layouts)
  const others = chance(0.5) ? 'hide' : 'fade'
  const [groups, grid, path] = [chance(0.5), chance(0.3), chance(0.8)]
  const expands = seed % 2 === 0
  const searches = seed % 3 === 0
  const compares = chance(0.5)
  const first = graph
  const fadeOutside = chance(0.5)

  const problems: string[] = []
  const actions: string[] = []
  let view: GraphRef<Item> | null = null
  let history: GraphHistoryRef | null = null
  let show: (next: RawGraph<Item>) => void = () => {}
  const { createElement: h } = React
  function App() {
    const [shown, setShown] = React.useState(graph)
    const [ready, setReady] = React.useState<GraphRef<Item> | null>(null)
    show = setShown
    const ids = shown.nodes.map(({ id }) => id)
    return h(
      'div',
      { style: { width: 1000 } },
      h(
        Graph as React.ComponentType<Record<string, unknown>>,
        {
          graph: shown,
          layout,
          style: { height: 440 },
          ref: (next: GraphRef<Item> | null) => (view = next ?? view),
          onReady: setReady,
          onError: (error: Error) => problems.push(String(error)),
          groups:
            groups && ids.length > 5
              ? [{ id: 'group', label: 'Group', nodeIds: ids.slice(0, 3) }]
              : undefined
        },
        h(GraphFilter as never, { facets, others, defaultOpen: true }),
        path &&
          h(GraphPathFinder, { defaultOpen: true, connect: connectNodes }),
        searches &&
          h(GraphPatternFinder, {
            position: 'bottom-right',
            find: findPatternInSlices,
            shapes,
            defaultOpen: true
          }),
        expands &&
          h(GraphExpand, {
            load: ({ node }) => ({
              nodes: [0, 1, 2].map((place) => ({ id: `${node.id}/${place}` })),
              edges: [0, 1, 2].map((place) => ({
                id: `${node.id} to ${place}`,
                source: node.id,
                target: `${node.id}/${place}`
              }))
            }),
            pageSize: 2,
            buttons: 'all'
          }),
        h(GraphChanges, {
          position: 'bottom-left',
          before: compares ? first : null,
          defaultOpen: true
        }),
        h(GraphSearch),
        grid && h(GraphGrid),
        h(GraphHiddenNote),
        h(GraphHistory, {
          ref: (next: GraphHistoryRef | null) => (history = next)
        })
      ),
      ready && h(GraphTable, { view: ready as never, style: { height: 160 } }),
      ready &&
        h(GraphEventTimeline, {
          view: ready as never,
          edgeTime: timeOf,
          fadeOutside,
          style: { height: 200 }
        })
    )
  }
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host, {
    onUncaughtError: (error) => problems.push(String(error))
  })
  root.render(h(App))
  await wait(60)

  const engine = view!.getEngine()!
  const surface = view!.getElement()!
  const visible = () => engine.viewSnapshot().nodes
  const send = (type: string, x: number, y: number) => {
    const box = surface.getBoundingClientRect()
    const init = {
      bubbles: true,
      cancelable: true,
      clientX: box.x + x,
      clientY: box.y + y,
      button: 0
    }
    const target =
      document.elementFromPoint(init.clientX, init.clientY) ?? surface
    target.dispatchEvent(
      type.startsWith('pointer')
        ? new PointerEvent(type, {
            ...init,
            pointerId: 1,
            isPrimary: true,
            pointerType: 'mouse',
            buttons: type === 'pointerup' ? 0 : 1
          })
        : new MouseEvent(type, init)
    )
  }
  const somewhere = (): [number, number] => {
    const position = pick(visible())?.position
    if (!position) return [int(900), int(400)]
    const { width, height, center, zoom } = engine.getViewport()
    return [
      width / 2 + (position.x - center.x) * zoom,
      height / 2 + (position.y - center.y) * zoom
    ]
  }
  const press = () => {
    const button = pick(
      [
        ...host.querySelectorAll<HTMLElement>('button, input[type=checkbox]')
      ].filter((element) => element.offsetParent)
    )
    // It would save a file.
    if (!button || button.textContent!.includes('CSV')) return
    actions.push(button.getAttribute('aria-label') ?? button.textContent!)
    button.click()
  }
  const change = (ids: readonly GraphId[], next: () => void) => {
    if (ids.length === 0) return
    // A person clicks somewhere to do this.
    document.body.click()
    next()
  }
  const steps: Record<string, () => void> = {
    press,
    'press another': press,
    'press a third': press,
    type() {
      const input = pick([
        ...host.querySelectorAll<HTMLInputElement>('input:not([type=checkbox])')
      ])
      if (!input?.offsetParent) return
      const value =
        input.type === 'range' ? String(int(60)) : ['', 'node', 'xyz'][int(3)]
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      )!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
    },
    click() {
      const at = somewhere()
      for (const type of ['pointerdown', 'pointerup', 'click'])
        send(type, ...at)
    },
    drag() {
      const [x, y] = somewhere()
      send('pointerdown', x, y)
      send('pointermove', x + 20, y + 10)
      send('pointermove', x + int(100), y + int(100))
      send('pointerup', x + 50, y + 50)
    },
    hide() {
      const id = pick(visible())?.id
      if (id !== undefined)
        change([id], () => engine.hideItems({ nodeIds: [id] }))
    },
    showAll: () => change(['all'], () => engine.showAllItems()),
    back: () => void history?.back(),
    forward: () => void history?.forward(),
    ...(changesData && {
      replace: () => show((graph = randomGraph(random))),
      shrink: () => {
        const gone = pick(graph.nodes)?.id
        graph = {
          nodes: graph.nodes.filter(({ id }) => id !== gone),
          edges: graph.edges.filter(
            ({ source, target }) => source !== gone && target !== gone
          )
        }
        show(graph)
      }
    })
  }

  const look = () =>
    JSON.stringify([
      visible()
        .map(({ id }) => id)
        .sort(),
      engine.getHiddenItems(),
      engine.getInteractionState().selectedNodeIds
    ])
  const seen = new Map<unknown, string>()
  for (let count = 0; count < 16 && problems.length === 0; count++) {
    const name = pick(Object.keys(steps))!
    actions.push(name)
    try {
      steps[name]!()
    } catch (error) {
      problems.push(String(error))
    }
    await wait([0, 15, 40][int(3)]!)
    if (changesData || !chance(0.2)) continue
    await wait(REST)
    const { steps: known, current } = history!.getState()
    if (known[current]) seen.set(known[current].view, look())
  }
  if (!changesData && problems.length === 0) {
    await wait(REST)
    for (const [index, { name, view }] of history!.getState().steps.entries()) {
      const before = seen.get(view)
      if (before === undefined) continue
      history!.goTo(index)
      await wait(120)
      if (look() !== before)
        problems.push(`Step ${name} shows ${look()} instead of ${before}`)
    }
  }
  root.unmount()
  await wait(20)
  host.remove()
  return { problem: problems[0] ?? '', actions }
}
