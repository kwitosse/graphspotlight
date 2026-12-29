// Every case of a run. `quick` is for pull requests, about three minutes.
import { realGraphs, structures } from './graphs.mjs'

const OWN = 'graphspotlight'

/** Everything that draws the plain graph of the area `browser`. */
const DRAWING = [
  OWN,
  `${OWN}-webgl`,
  'sigma',
  'cytoscape',
  'g6',
  'react-flow',
  'vis-network',
  'force-graph',
  'cosmos'
]

/** Slow references stop early, because their time grows too fast. */
const REFERENCE_LIMITS = {
  dagre: 1000,
  elk: 1000,
  graphviz: 1000,
  'graphviz-sfdp': 1000,
  // Its stress layout takes 20 seconds for 1,000 nodes.
  'elk-stress': 300,
  fcose: 1000,
  cytoscape: 1000,
  g6: 1000,
  'd3-force': 10_000,
  forceatlas2: 10_000
}

export function createPlan({ quick }) {
  const cases = []
  const add = (area, name, task, options, extra = {}) =>
    cases.push({
      area,
      name,
      own: options.library?.startsWith(OWN) ?? true,
      options: { task, ...options },
      timeoutMs: 180_000,
      ...extra
    })
  const timed = quick
    ? { runs: 5, budgetMs: 3000 }
    : { runs: 10, budgetMs: 15_000 }

  for (const nodes of quick
    ? [1000, 20_000]
    : [100, 1000, 10_000, 100_000, 1_000_000])
    for (const library of quick ? [OWN] : [OWN, 'graphology'])
      add('core', `${nodes}`, 'core', { library, nodes, ...timed })

  const layered = quick
    ? ['dag-100', 'dag-500', 'real-hono-imports']
    : [
        'dag-100',
        'dag-1000',
        'tree-1000',
        'scale-free-100',
        'components-1000',
        'real-hono-imports',
        'real-adventureworks',
        'real-cra-packages'
      ]
  const force = quick
    ? ['clustered-100', 'scale-free-1000', 'real-hono-imports']
    : [
        ...structures.flatMap((structure) => [
          `${structure}-100`,
          `${structure}-1000`
        ]),
        'clustered-10000',
        'scale-free-10000',
        'grid-10000',
        'scale-free-100000',
        'clustered-100000',
        ...realGraphs
      ]
  const layouts = {
    layered: [layered, [OWN, 'elk', 'dagre', 'graphviz']],
    grouped: [
      quick ? ['grouped-120'] : ['grouped-48', 'grouped-120', 'grouped-300'],
      [OWN, `${OWN}-orthogonal`, 'elk', 'graphviz']
    ],
    tree: [
      quick ? ['tree-1000'] : ['tree-100', 'tree-1000', 'tree-10000'],
      [OWN, 'elk', 'dagre']
    ],
    force: [
      force,
      [
        OWN,
        ...(quick
          ? []
          : [
              `${OWN}-compact`,
              `${OWN}-stress`,
              `${OWN}-force`,
              `${OWN}-force-atlas`
            ]),
        'forceatlas2',
        'd3-force',
        'graphviz',
        'graphviz-sfdp',
        'elk-stress',
        'cytoscape',
        'fcose',
        'g6'
      ]
    ]
  }
  for (const [family, [graphs, libraries]] of Object.entries(layouts))
    for (const graph of graphs)
      for (const library of libraries) {
        const own = library.startsWith(OWN)
        if (quick && !own) continue
        const size = Number(/-(\d+)$/.exec(graph)?.[1] ?? 300)
        // The plain force layout runs a fixed number of exact steps.
        const limit =
          library === `${OWN}-force` ? 10_000 : REFERENCE_LIMITS[library]
        if (size > (limit ?? Infinity)) continue
        add(`layout-${family}`, graph, 'layout', {
          family,
          library,
          graph,
          ...timed,
          ...(own ? {} : { runs: 3, budgetMs: 5000 })
        })
      }

  for (const graph of quick
    ? ['dag-100', 'real-hono-imports']
    : [
        'dag-100',
        'dag-500',
        'clustered-1000',
        'clustered-10000',
        'grid-1000',
        'real-hono-imports',
        'real-adventureworks',
        'real-graphspotlight-files'
      ])
    for (const library of quick ? [OWN] : [OWN, `${OWN}-separate`])
      add('routing', graph, 'routing', { graph, library, ...timed })
  // ELK routes edges only together with its own layout.
  if (!quick)
    for (const graph of ['dag-100', 'dag-500', 'real-hono-imports'])
      for (const library of [OWN, `${OWN}-separate`, 'elk'])
        add('routing', `${graph}, nodes from ELK`, 'routing', {
          graph,
          library,
          nodesFrom: 'elk',
          ...timed
        })

  for (const [method, graph] of [
    ['automatic', 'clustered-1000'],
    ['hierarchical-keep-order', 'dag-500'],
    ...(quick
      ? []
      : [
          ['automatic', 'scale-free-1000'],
          ['automatic', 'real-hono-imports'],
          ['automatic', 'clustered-5000'],
          ['incremental', 'clustered-1000'],
          ['hierarchical', 'dag-500'],
          ['hierarchical-keep-order', 'real-hono-imports']
        ])
  ])
    add('stability', `${method} ${graph}`, 'stability', {
      method,
      graph,
      steps: quick ? 10 : 100
    })
  // One series of changes says little about crossings, so take six.
  if (!quick)
    for (const seed of [5, 11, 23, 37, 51, 77])
      add(
        'stability',
        `tidy after changes dag-500, series ${seed}`,
        'stability',
        {
          method: 'hierarchical-keep-order',
          graph: 'dag-500',
          steps: 100,
          seed,
          tidy: true
        }
      )

  for (const metric of [
    'components',
    'pagerank',
    'betweenness',
    'communities',
    'shortest-path'
  ])
    for (const graph of metric === 'betweenness'
      ? ['scale-free-1000']
      : quick
        ? ['scale-free-10000']
        : ['scale-free-1000', 'scale-free-10000', 'clustered-100000'])
      add('analysis', `${metric} ${graph}`, 'analysis', {
        metric,
        graph,
        ...timed
      })

  const actions = ['pan', 'zoom', 'pan-near', 'hover', 'drag']
  for (const nodes of quick ? [1000] : [100, 1000, 10_000, 100_000])
    for (const library of quick ? [OWN, `${OWN}-webgl`] : DRAWING) {
      if (
        nodes > 10_000 &&
        !['sigma', 'cosmos', `${OWN}-webgl`].includes(library)
      )
        continue
      const slow = nodes > 1000 && library === 'react-flow'
      add('browser', `${nodes}`, 'browser', {
        library,
        nodes,
        firstRuns: quick ? 3 : nodes > 10_000 || slow ? 2 : 10,
        frames: nodes > 10_000 || slow ? 10 : 60,
        // It marks a node under the pointer with CSS, without any script.
        actions:
          library === 'react-flow'
            ? actions.filter((action) => action !== 'hover')
            : actions,
        idle: library.startsWith(OWN)
      })
    }
  for (const nodes of quick ? [1000] : [1000, 10_000]) {
    add('browser-labels', `${nodes}`, 'browser', {
      library: OWN,
      nodes,
      labels: true,
      firstRuns: quick ? 2 : 5,
      frames: 30,
      actions
    })
    add('labels', `${nodes}`, 'browser', {
      mode: 'labels',
      library: OWN,
      nodes,
      labels: true,
      firstRuns: 1
    })
  }
  for (const library of [OWN, `${OWN}-webgl`])
    add('browser-labels', '10000 in view', 'browser', {
      library,
      nodes: 10_000,
      labels: 'all',
      firstRuns: 1,
      frames: quick ? 10 : 30,
      actions: ['pan-little', 'zoom-little']
    })
  for (const nodes of quick ? [5000] : [1000, 5000])
    for (const library of [
      OWN,
      `${OWN}-react`,
      `${OWN}-vue`,
      ...(quick
        ? []
        : [
            'react-flow',
            'sigma',
            'cytoscape',
            'g6',
            'vis-network',
            'force-graph'
          ])
    ])
      add('updates', `${nodes}`, 'updates', {
        library,
        nodes,
        frames: quick ? 20 : 60
      })
  for (const library of [
    `${OWN}-react`,
    ...(quick ? [] : ['react-flow', 'react-flow-visible'])
  ])
    add('cards', '1000', 'cards', { library, nodes: 1000 })
  if (!quick)
    for (const nodes of [1000, 5000])
      for (const library of DRAWING)
        add('memory', `${nodes}`, 'browser', {
          library,
          nodes,
          firstRuns: 1,
          actions: []
        })
  if (!quick)
    for (const library of [OWN, `${OWN}-react`, `${OWN}-vue`])
      add('live-data', '5000, 50 per second', 'live-data', {
        library,
        nodes: 5000,
        perSecond: 50,
        seconds: 60
      })
  // About a minute each, so only the nightly run has them.
  if (!quick)
    for (const nodes of [1000, 10_000])
      for (const library of [OWN, `${OWN}-webgl`])
        for (const view of ['all', 1])
          add(
            'input',
            `${nodes}, ${view === 'all' ? 'all in view' : 'near'}`,
            'input',
            { library, nodes, view, events: 60 }
          )
  add('navigation', quick ? '10000' : '100000', 'navigation', {
    nodes: quick ? 10_000 : 100_000,
    runs: 3
  })
  for (const library of [OWN, `${OWN}-webgl`])
    if (!quick)
      add('leak', library, 'browser', { mode: 'leak', library, nodes: 200 })
  add('size', 'download', 'size', {})
  return cases
}

/** Rough seconds of a quick case on GitHub's runners. Others take one or two. */
const SECONDS = {
  browser: 11,
  'browser-labels': 5,
  labels: 6,
  updates: 6,
  cards: 12,
  navigation: 21,
  size: 4
}

/**
 * Every case belongs to exactly one shard, and the shards take about as long as
 * each other. Compare two versions only within the same shard and computer.
 */
export function selectShard(cases, shard) {
  const [, index, count] = /^([1-9]\d*)\/([1-9]\d*)$/.exec(shard) ?? []
  if (!index || Number(index) > Number(count))
    throw new RangeError('Expected a shard such as 1/3.')
  const seconds = ({ area, options }) =>
    (SECONDS[area] ?? 1.5) * (options.library?.endsWith('webgl') ? 3.5 : 1)
  const shards = Array.from({ length: Number(count) }, () => ({
    cases: new Set(),
    seconds: 0
  }))
  for (const item of cases.toSorted((a, b) => seconds(b) - seconds(a))) {
    const shortest = shards.reduce((best, other) =>
      other.seconds < best.seconds ? other : best
    )
    shortest.cases.add(item)
    shortest.seconds += seconds(item)
  }
  const selected = shards[Number(index) - 1].cases
  return cases.filter((item) => selected.has(item))
}
