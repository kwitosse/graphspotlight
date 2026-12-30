// Writes docs/compare/benchmarks.md from the raw data of a run, so that no
// number on the page is typed by hand:
//   node benchmarks/sota/page.mjs benchmarks/sota/results/<file>.json
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

import { format as prettify, resolveConfig } from 'prettier'

import { qualityIndex } from './metrics.mjs'
import { format } from './report.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
export const pageFile = path.join(root, 'docs/compare/benchmarks.md')

const OWN = 'graphspotlight'
const isOwn = (library) => library.startsWith(OWN)
const NAMES = {
  graphspotlight: 'GraphSpotlight',
  'graphspotlight-webgl': 'GraphSpotlight, WebGL',
  'graphspotlight-react': 'GraphSpotlight, React',
  'graphspotlight-compact': 'GraphSpotlight, compactness 1',
  'graphspotlight-stress': 'GraphSpotlight, stress layout',
  'graphspotlight-force': 'GraphSpotlight, force layout',
  'graphspotlight-force-atlas': 'GraphSpotlight, ForceAtlas layout',
  graphology: 'graphology',
  elk: 'ELK',
  dagre: 'dagre',
  graphviz: 'Graphviz',
  'graphviz-sfdp': 'Graphviz `sfdp`',
  'elk-stress': 'ELK `stress`',
  forceatlas2: 'ForceAtlas2',
  'd3-force': 'd3-force',
  cytoscape: 'Cytoscape.js',
  fcose: 'fCoSE',
  g6: 'G6',
  sigma: 'Sigma.js',
  'react-flow': 'React Flow',
  'react-flow-visible': 'React Flow, only what is in view',
  'vis-network': 'vis-network',
  'force-graph': 'force-graph',
  cosmos: 'cosmos.gl'
}
const GRAPHS = {
  tree: 'Tree',
  dag: 'Layered graph',
  'scale-free': 'Few hubs, many leaves',
  grouped: 'Steps in groups',
  grid: 'Grid',
  dense: 'Dense graph',
  clustered: 'Clusters',
  components: 'Many separate parts',
  'real-hono-imports': 'Imports of Hono',
  'real-adventureworks': 'Database schema',
  'real-cra-packages': 'npm packages',
  'real-graphspotlight-files': 'Files of this repository'
}
const AREAS = {
  core: 'graph data',
  'layout-layered': 'layered layout',
  'layout-tree': 'tree layout',
  'layout-force': 'organic layout',
  analysis: 'analysis',
  browser: 'browser',
  'browser-labels': 'browser with names',
  updates: 'changes',
  cards: 'components as nodes',
  memory: 'memory'
}
const VERSIONS = {
  graphology: 'graphology',
  'graphology-layout-forceatlas2': 'ForceAtlas2 for graphology',
  elkjs: 'ELK (elkjs)',
  '@dagrejs/dagre': 'dagre',
  '@viz-js/viz': 'Graphviz (viz.js)',
  'd3-force': 'd3-force',
  sigma: 'Sigma.js',
  cytoscape: 'Cytoscape.js',
  'cytoscape-fcose': 'fCoSE for Cytoscape.js',
  '@antv/g6': 'G6',
  '@xyflow/react': 'React Flow',
  'vis-network': 'vis-network',
  'force-graph': 'force-graph, which draws react-force-graph',
  '@cosmos.gl/graph': 'cosmos.gl'
}

function caseName(name) {
  const [, structure, size] = /^(.*?)(?:-(\d+))?$/.exec(name)
  const nodes = size ? `, ${Number(size).toLocaleString('en-US')} nodes` : ''
  return (GRAPHS[structure] ?? structure) + nodes
}

/** `rows` are [label, area, case, metric]. The best value is bold. */
function compare(metrics, heading, libraries, rows) {
  const lines = [
    `| ${heading} | ${libraries.map((name) => NAMES[name]).join(' | ')} |`,
    `| --- | ${libraries.map(() => '---:').join(' | ')} |`
  ]
  for (const [label, area, name, metric] of rows) {
    const values = libraries.map(
      (library) =>
        metrics.find(
          (entry) =>
            entry.area === area &&
            entry.case === name &&
            entry.metric === metric &&
            entry.library === library
        )?.value
    )
    const known = values.filter((value) => value !== undefined)
    if (known.length === 0) continue
    const best = format(Math.min(...known))
    lines.push(
      `| ${label} | ${values
        .map((value) => {
          if (value === undefined) return '–'
          const text = format(value)
          return text === best && known.length > 1 ? `**${text}**` : text
        })
        .join(' | ')} |`
    )
  }
  return lines.join('\n')
}

/** How often each side is ahead by more than a tenth, and who is. */
function score(metrics, area, metric, ownLibrary = OWN) {
  const result = { cases: 0, own: 0, others: 0, equal: 0, by: new Set() }
  const relevant = metrics.filter(
    (entry) => entry.area === area && entry.metric === metric
  )
  for (const name of new Set(relevant.map((entry) => entry.case))) {
    const of = relevant.filter((entry) => entry.case === name)
    const own = of.find(({ library }) => library === ownLibrary)
    const others = of
      .filter(({ library }) => !isOwn(library))
      .sort((a, b) => a.value - b.value)
    if (!own || others.length === 0) continue
    result.cases++
    if (own.value * 1.1 < others[0].value) result.own++
    else if (others[0].value * 1.1 < own.value) {
      result.others++
      result.by.add(NAMES[others[0].library])
    } else result.equal++
  }
  return result
}

const TOPICS = [
  ['Layered layout, time', 'layout-layered', 'time'],
  ['Layered layout, edge crossings', 'layout-layered', 'crossings'],
  ['Layered layout, edges through nodes', 'layout-layered', 'throughNodes'],
  ['Tree layout, time', 'layout-tree', 'time'],
  ['Organic layout, time', 'layout-force', 'time'],
  ['Organic layout, edge crossings', 'layout-force', 'crossings'],
  ['Organic layout, nodes that overlap', 'layout-force', 'overlaps'],
  ['Load a graph', 'core', 'load'],
  ['Move one node', 'core', 'move'],
  ['Remove one node', 'core', 'remove-node'],
  ['Read the neighbors of a node', 'core', 'neighbors'],
  ['Analysis, time', 'analysis', 'time'],
  ['First image', 'browser', 'first image'],
  ['Pan, script time', 'browser', 'pan script'],
  ['Zoom, script time', 'browser', 'zoom script'],
  ['Hover, script time', 'browser', 'hover script'],
  ['Drag a node, script time', 'browser', 'drag script'],
  ['Change one node, script time', 'updates', 'change a node, script'],
  ['Add 5 nodes, script time', 'updates', 'add 5 nodes, script'],
  [
    'Move over 1,000 React components',
    'cards',
    'pan main thread',
    'graphspotlight-react'
  ],
  [
    'Change one of 1,000 React components',
    'cards',
    'change main thread',
    'graphspotlight-react'
  ],
  ['Memory after loading', 'memory', 'memory']
]

/** Areas of another run than the main one are listed in `environment.again`. */
function otherRuns({ again = {} }) {
  const runs = new Map()
  for (const [area, { date, commit }] of Object.entries(again)) {
    if (!AREAS[area]) continue
    const run = `${date.split('T')[0]} at commit \`${commit.slice(0, 8)}\``
    runs.set(run, [...(runs.get(run) ?? []), AREAS[area]])
  }
  return [...runs]
    .map(
      ([run, areas]) =>
        ` The tests of ${new Intl.ListFormat('en').format(areas)} ran on ${run}.`
    )
    .join('')
}

export async function writePage({ environment, metrics, records }, source) {
  const cases = (area) => [
    ...new Set(metrics.filter((m) => m.area === area).map((m) => m.case))
  ]
  const layoutRows = (area, metric) =>
    cases(area).map((name) => [caseName(name), area, name, metric])
  const sizes = (area) => cases(area).filter((name) => /^\d+$/.test(name))
  const layered = [OWN, 'elk', 'dagre', 'graphviz']
  const organic = [
    OWN,
    'forceatlas2',
    'd3-force',
    'graphviz',
    'graphviz-sfdp',
    'elk-stress',
    'cytoscape',
    'fcose',
    'g6'
  ]
  const others = ['sigma', 'cytoscape', 'g6', 'react-flow', 'vis-network']
  const browser = [
    OWN,
    'graphspotlight-webgl',
    ...others,
    'force-graph',
    'cosmos'
  ]
  const changing = [OWN, 'graphspotlight-react', ...others, 'force-graph']
  const components = [
    'graphspotlight-react',
    'react-flow',
    'react-flow-visible'
  ]
  const index = (area, libraries) =>
    `| Layout quality index | ${libraries.map((name) => NAMES[name]).join(' | ')} |\n` +
    `| --- | ${libraries.map(() => '---:').join(' | ')} |\n` +
    `| Lower is better | ${libraries
      .map((library) => {
        const value = qualityIndex(metrics, area, library, isOwn)
        return value === null ? '–' : format(value)
      })
      .join(' | ')} |`
  const number = (name) => Number(name).toLocaleString('en-US')
  const failed = records.filter(({ error }) => error)
  const [date] = environment.date.split('T')

  const text = `---
title: 'Graph library benchmarks: method, versions and limits'
description: 'Measured times of GraphSpotlight, Sigma.js, Cytoscape.js, React Flow, G6, vis-network, ELK, Graphviz and others, with the cases where they are faster.'
---

<!-- Generated by benchmarks/sota/page.mjs. Edit that file, not this one. -->

# Benchmarks

These numbers compare GraphSpotlight with open source libraries that draw, arrange
or analyze graphs. No library is best everywhere, and GraphSpotlight is not either.
The authors of GraphSpotlight wrote the tests and ran them. Repeat them with
your own data before you decide.

Measured on ${date} with the source at commit \`${environment.commit.slice(0, 8)}\`, which
can be newer than the version on npm.${otherRuns(environment)}

## Who is ahead

Each case is one graph. A library is ahead when it is better by more than a tenth.
GraphSpotlight counts with what an app gets by default: its automatic layout and its
Canvas renderer.

| What | GraphSpotlight ahead | About equal | Another library ahead |
| --- | ---: | ---: | --- |
${TOPICS.map(([label, area, metric, library]) => {
  const {
    cases: count,
    own,
    equal,
    others,
    by
  } = score(metrics, area, metric, library)
  if (count === 0) return ''
  return `| ${label} | ${own} of ${count} | ${equal} | ${others}${others ? ` (${[...by].join(', ')})` : ''} |\n`
}).join('')}
The number of wins says little about your app. Look at the size of the
difference in the tables below, and at the kind of graph you have.

## What these numbers do not show

- **No graphics card.** The computer has none, so the browser draws WebGL in
  software. The tables show only the time that JavaScript takes per frame. They do
  not show frame rates, and they are unfair to WebGL in the first image. There
  is [one older run on a Mac](#on-a-computer-with-a-graphics-card).
- **One computer, one run.** It is a virtual machine in the cloud. Times can differ
  by a quarter between runs. Values such as crossings are the same each time, except
  for Cytoscape.js and fCoSE, whose pictures differ a little each time.
- **We work with these graphs.** We used them to find and fix slow parts of
  GraphSpotlight. The other libraries run with
  [the settings we chose](https://github.com/kwitosse/graphspotlight/blob/main/benchmarks/sota/tasks/layout-libraries.mjs),
  and their experts may know better ones. That is an advantage for us.
- **Different tasks.** ForceAtlas2, G6, \`neato\` and \`stress\` do not remove overlapping nodes
  from organic layouts in these settings. After each change, GraphSpotlight can hand
  out a snapshot that never changes, which graphology does not.
- **Large graphs in WebGL.** Without a graphics card, Sigma.js is too slow here to finish
  with 10,000 nodes, and cosmos.gl with 100,000. With one they draw this many nodes easily.
- **Not measured.** yFiles, Ogma, GoJS and other commercial libraries, because we
  have no license that allows it. libavoid, because of its license.

## Layered layout

For dependencies and flows. The time in ms until all nodes and edges have a place:

${compare(metrics, 'Time, ms', layered, layoutRows('layout-layered', 'time'))}

Crossing edges make a picture hard to read:

${compare(metrics, 'Edge crossings', layered, layoutRows('layout-layered', 'crossings'))}

Edges that run through other nodes:

${compare(metrics, 'Edges through nodes', layered, layoutRows('layout-layered', 'throughNodes'))}

The quality index compares crossings, edges through nodes, overlaps, bends and
area with the best other library in each. 1 means as good as the best in all of
them at once.

${index('layout-layered', layered)}

## Tree layout

${compare(metrics, 'Time, ms', layered.slice(0, 3), layoutRows('layout-tree', 'time'))}

${index('layout-tree', layered.slice(0, 3))}

## Organic layout

For networks without a direction, with GraphSpotlight's automatic layout. Graphviz
uses \`neato\` where the table names no other method, Cytoscape.js \`cose\` and G6 its
ForceAtlas2. ELK \`stress\` runs only with small graphs, because it needs about 20 seconds
for 1,000 nodes:

${compare(metrics, 'Time, ms', organic, layoutRows('layout-force', 'time'))}

${compare(metrics, 'Edge crossings', organic, layoutRows('layout-force', 'crossings'))}

This index compares crossings, overlaps, edges through nodes, stress and equal edge
lengths:

${index('layout-force', organic)}

Zero overlaps cost space and sometimes crossings. If nodes may overlap in your
picture, look at the crossings alone.

## Graph data

Times to load and change a graph, compared with graphology:

${compare(
  metrics,
  'Task',
  [OWN, 'graphology'],
  sizes('core').flatMap((name) => [
    [`Load ${number(name)} nodes, ms`, 'core', name, 'load'],
    [`Move a node among ${number(name)}, µs`, 'core', name, 'move'],
    [`Remove a node among ${number(name)}, µs`, 'core', name, 'remove-node']
  ])
)}

## Analysis

${compare(
  metrics,
  'Time, ms',
  [OWN, 'graphology'],
  cases('analysis').map((name) => {
    const [method, ...graph] = name.split(' ')
    const title = method.replace('-', ' ').replace('pagerank', 'PageRank')
    return [
      `${title[0].toUpperCase()}${title.slice(1)}: ${caseName(graph.join(' '))}`,
      'analysis',
      name,
      'time'
    ]
  })
)}

## Drawing in the browser

The first image, and the JavaScript time per frame while someone pans, zooms,
moves the mouse over nodes or drags one. A frame has 16.7 ms at 60 frames per
second, and drawing itself comes on top.

${compare(
  metrics,
  'Time, ms',
  browser,
  sizes('browser').flatMap((name) =>
    [
      ['First image', 'first image'],
      ['Pan', 'pan script'],
      ['Zoom', 'zoom script'],
      ['Hover', 'hover script'],
      ['Drag', 'drag script']
    ].map(([label, metric]) => [
      `${label}, ${number(name)} nodes`,
      'browser',
      name,
      metric
    ])
  )
)}

React Flow marks the node under the pointer with CSS, so it needs no script for it. Its
nodes are HTML elements, and most of its time goes into the browser's own work, which
script time does not show. cosmos.gl draws without names and leaves most of the work to
the graphics card. force-graph is the part of react-force-graph that draws. Its
simulation and that of vis-network and cosmos.gl are off here, because all nodes have a
place already. Up to 2,000 nodes and edges, GraphSpotlight fades between two pictures when
the pointer reaches a node. Without a graphics card, copying them counts as script time,
which is why Hover takes longer with 100 nodes than with 1,000.

### On a computer with a graphics card

This older run used an Apple M5 on 24 December 2026, with GraphSpotlight
\`0.1.0-alpha.2\` and 10,000 nodes without names. The screen shows at most 120
updates per second.

| Library | First image, ms | Pan, updates per second | Zoom, updates per second |
| --- | ---: | ---: | ---: |
| GraphSpotlight | 177 | 94 | 75 |
| GraphSpotlight, WebGL | 173 | 116 | 120 |
| Sigma.js | **153** | 113 | **120** |
| Cytoscape.js | 895 | 9 | 31 |
| React Flow | 4,919 | 9 | 28 |

Sigma.js showed the first image sooner and panned and zoomed more smoothly than the
default renderer. [All results of that run](https://github.com/kwitosse/graphspotlight/blob/main/benchmarks/library-comparison/results/2026-12-24-apple-m5.md)
include smaller graphs.

## Changes to a graph

The JavaScript time when one node gets another color, or 5 nodes with a name and an edge
are new. The first column and the other libraries change the graph through their own
calls. "GraphSpotlight, React" and React Flow get new data as props, as in an app:

${compare(
  metrics,
  'Time, ms',
  changing,
  sizes('updates').flatMap((name) => [
    [
      `Change a node, ${number(name)} nodes`,
      'updates',
      name,
      'change a node, script'
    ],
    [
      `Add 5 nodes, ${number(name)} nodes`,
      'updates',
      name,
      'add 5 nodes, script'
    ]
  ])
)}

## React components as nodes

A tree of 1,000 React components with a button each. This table has the whole work of the
browser's main thread per frame, with layout and paint, because that is what
components cost:

${compare(
  metrics,
  'Time, ms',
  components,
  [
    ['Pan', 'pan main thread'],
    ['Zoom', 'zoom main thread'],
    ['Change one component', 'change main thread'],
    ['Pan, script only', 'pan script'],
    ['Zoom, script only', 'zoom script'],
    ['Change one component, script only', 'change script']
  ].map(([label, metric]) => [label, 'cards', '1000', metric])
)}

## Memory

What the page needs more after the graph is there: JavaScript objects, elements of the
page and arrays for the graphics card. Pictures and the memory of the graphics card are
not in it:

${compare(
  metrics,
  'Memory, MB',
  browser,
  sizes('memory').map((name) => [
    `${number(name)} nodes`,
    'memory',
    name,
    'memory'
  ])
)}

## Download size

GraphSpotlight is the largest of the four libraries we compared, without React and
compressed: React Flow needs 90 KB, Sigma.js with graphology 116 KB and
Cytoscape.js 144 KB. See [bundle size](../concepts/bundle-size.md) for the current
size of GraphSpotlight and for a smaller component.

## Cases without a result

A dash in a table means that a library was not run at this size, because it would take
too long, or that it did not finish${failed.length === 0 ? '. In this run, every case finished.' : ':'}

${failed
  .map(
    ({ area, name, options, error }) =>
      `- ${NAMES[options.library] ?? options.library}, ${AREAS[area] ?? area}, ${/^\d+$/.test(name) ? `${number(name)} nodes` : caseName(name).toLowerCase()}: ${/^over/.test(error) ? 'stopped after 180 seconds' : 'failed'}`
  )
  .join('\n')}

## Method

- Every case has its own process. A warm-up run does not count. Then up to 10 runs
  follow, or 3 for the layouts of other libraries. The tables show the median.
- All layouts get the same graphs and the same node sizes. The graphs come from a
  fixed seed. Four are real: the imports of Hono, the AdventureWorks database
  schema, the packages behind \`create-react-app\` and the files of this repository.
- Crossings in graphs with more than 5,000 edges come from a sample.
- Computer: ${environment.cpu.replaceAll('(R)', '')}, ${environment.cores} cores, ${environment.memoryGB ? `${environment.memoryGB} GB memory, ` : ''}no graphics card. Node.js ${environment.node.slice(1)}.

| Library | Version |
| --- | --- |
${Object.entries(VERSIONS)
  .filter(([name]) => environment.dependencies[name])
  .map(([name, label]) => `| ${label} | ${environment.dependencies[name]} |`)
  .join('\n')}

## Run it yourself

In a checkout of the repository:

\`\`\`bash
pnpm install && pnpm build
npm ci --ignore-scripts --prefix benchmarks/sota
node benchmarks/sota/run.mjs --areas core,layout,analysis,browser,updates,cards,memory
\`\`\`

It takes about two hours and writes a report with every metric. The
[raw data of this page](https://github.com/kwitosse/graphspotlight/blob/main/${source})
and the [rules of each test](https://github.com/kwitosse/graphspotlight/blob/main/benchmarks/sota/README.md)
are in the repository. If you find an unfair setting for a library, please
[open an issue](https://github.com/kwitosse/graphspotlight/issues).
`
  return prettify(text, {
    ...(await resolveConfig(pageFile)),
    parser: 'markdown'
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2]
  if (!file) throw new Error('Name the .json file of a run.')
  const data = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(
    pageFile,
    await writePage(data, path.relative(root, path.resolve(file)))
  )
}
