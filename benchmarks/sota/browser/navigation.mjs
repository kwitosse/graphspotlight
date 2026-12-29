// A React app with the ready-made parts for exploring, as the guides show them.
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import {
  getHideMenuItems,
  Graph,
  GraphContextMenu,
  GraphControls,
  GraphDetails,
  GraphFilter,
  GraphHiddenNote,
  GraphMinimap,
  GraphNeighborhood,
  GraphSearch
} from '@graphspotlight/react'

// An older build that this one is compared with can lack a name.
import * as analytics from '@graphspotlight/analytics'
import * as core from '@graphspotlight/core'

import { createCompany, groupByTeam } from './company.mjs'

const element = React.createElement
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

let engine
let graph
let longest = 0
new window.PerformanceObserver((list) => {
  for (const { duration } of list.getEntries())
    longest = Math.max(longest, duration)
}).observe({ type: 'longtask', buffered: true })

const facets = ['department', 'team', 'status'].map((field) => ({
  label: field[0].toUpperCase() + field.slice(1),
  nodeValue: (node) => node.data?.[field]
}))

function App({ graph, ...grouping }) {
  const [near, setNear] = React.useState(null)
  return element(
    Graph,
    {
      graph,
      ...grouping,
      onReady: (view) => (engine = view.getEngine()),
      style: { width: 1280, height: 800 }
    },
    element(GraphSearch, { openGroups: true }),
    element(GraphFilter, { facets }),
    element(GraphMinimap),
    element(GraphControls),
    element(GraphDetails, { openGroups: true }),
    element(GraphHiddenNote, { filtered: true }),
    element(GraphNeighborhood, { nodeId: near }),
    element(GraphContextMenu, {
      items: (target, engine) => [
        target.type === 'node' && {
          label: 'Show neighbors',
          onSelect: () => setNear(target.node.id)
        },
        near !== null && {
          label: 'Show everything',
          onSelect: () => setNear(null)
        },
        ...getHideMenuItems(engine, target)
      ]
    })
  )
}

window.bench = {
  findsGroups: 'createOverviewGroups' in analytics,
  prepare(nodes) {
    graph = createCompany(nodes)
    return graph.nodes.length
  },
  /** A node with a neighbor in another team, and what a person looks for. */
  target() {
    const nodes = new Map(graph.nodes.map((node) => [node.id, node]))
    for (const { source, target } of graph.edges.slice(graph.nodes.length / 2))
      if (nodes.get(source).data.team !== nodes.get(target).data.team) {
        const node = nodes.get(source)
        return {
          node,
          far: nodes.get(target),
          failed: graph.nodes
            .filter(
              ({ data }) =>
                data.team === node.data.team && data.status === 'failed'
            )
            .map(({ id }) => id)
        }
      }
  },
  /**
   * `setup` is `plain`, `teams` with the groups of the app, or `overview` with
   * groups that the library finds. Both start with all groups closed.
   */
  async open(setup) {
    longest = 0
    const before = performance.now()
    // Older versions read the data in one go.
    await core.prepareGraph?.(graph)
    let grouping
    if (setup === 'teams') {
      const groups = groupByTeam(graph.nodes)
      grouping = { groups, defaultCollapsedGroupIds: groups.map((g) => g.id) }
    } else if (setup === 'overview')
      grouping = await (
        analytics.createOverviewGroupsInSlices ?? analytics.createOverviewGroups
      )(core.createGraphStore(graph).snapshot())
    createRoot(document.querySelector('#graph')).render(
      element(App, { graph, ...grouping })
    )
    while (!engine) await frame()
    return { ms: (await this.settle()) - before, blockedMs: longest }
  },
  /** Waits until nothing moves, loads or blocks. Returns when that began. */
  async settle() {
    let quiet = 0
    let last = performance.now()
    let since = last
    let camera = ''
    while (quiet < 12) {
      await frame()
      const now = performance.now()
      const { zoom, center } = engine.getViewport()
      const next = JSON.stringify([zoom, center])
      const { activeLayouts } = engine.getDiagnostics().runtime
      const { status, snapshot } = engine.getViewState()
      const calm =
        activeLayouts === 0 &&
        status === 'current' &&
        !snapshot.nodes.some((node) => node.needsLayout) &&
        next === camera &&
        now - last < 60
      quiet = calm ? quiet + 1 : 0
      if (!calm) since = now
      camera = next
      last = now
    }
    return since
  },
  start() {
    longest = 0
    this.started = performance.now()
  },
  async finish() {
    return { ms: (await this.settle()) - this.started, blockedMs: longest }
  },
  /** The nodes on screen, and those that are inside the view. */
  look() {
    const { width, height, zoom, center } = engine.getViewport()
    const { nodes } = engine.viewSnapshot()
    const inView = nodes.filter(
      ({ position: { x, y } }) =>
        Math.abs(x - center.x) * zoom < width / 2 &&
        Math.abs(y - center.y) * zoom < height / 2
    )
    return {
      shown: nodes.length,
      ids: inView.map(({ id }) => String(id))
    }
  },
  isOpen: (group) =>
    engine.viewSnapshot().groups.some((g) => g.id === group && !g.collapsed),
  place(id) {
    const { width, height, zoom, center } = engine.getViewport()
    const { position } = engine
      .viewSnapshot()
      .nodes.find((node) => String(node.id) === id)
    return {
      x: (position.x - center.x) * zoom + width / 2,
      y: (position.y - center.y) * zoom + height / 2
    }
  }
}
