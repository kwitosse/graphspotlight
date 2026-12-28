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
  'graphspotlight-compact': 'GraphSpotlight, compactness 1',
  'graphspotlight-stress': 'GraphSpotlight, stress layout',
  'graphspotlight-force': 'GraphSpotlight, force layout',
  'graphspotlight-force-atlas': 'GraphSpotlight, ForceAtlas layout',
  graphology: 'graphology',
  elk: 'ELK',
  dagre: 'dagre',
  graphviz: 'Graphviz',
  forceatlas2: 'ForceAtlas2',
  'd3-force': 'd3-force',
  cytoscape: 'Cytoscape.js',
  g6: 'G6',
  sigma: 'Sigma.js'
}
const GRAPHS = {
  tree: 'Tree',
  dag: 'Layered graph',
  'scale-free': 'Few hubs, many leaves',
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
  'browser-labels': 'browser with names'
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
  '@antv/g6': 'G6'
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
function score(metrics, area, metric) {
  const result = { cases: 0, own: 0, others: 0, equal: 0, by: new Set() }
  const relevant = metrics.filter(
    (entry) => entry.area === area && entry.metric === metric
  )
  for (const name of new Set(relevant.map((entry) => entry.case))) {
    const of = relevant.filter((entry) => entry.case === name)
    const own = of.find(({ library }) => library === OWN)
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
  ['Drag a node, script time', 'browser', 'drag script']
]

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
    'cytoscape',
    'g6'
  ]
  const browser = [OWN, 'graphspotlight-webgl', 'sigma', 'cytoscape', 'g6']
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
description: 'Measured times of GraphSpotlight, Sigma.js, Cytoscape.js, G6, ELK, dagre, Graphviz, d3-force and graphology, with the cases where they are faster.'
---

<!-- Generated by benchmarks/sota/page.mjs. Edit that file, not this one. -->

# Benchmarks

These numbers compare GraphSpotlight with open source libraries that draw, arrange
or analyze graphs. No library is best everywhere, and GraphSpotlight is not either.
The authors of GraphSpotlight wrote the tests and ran them. Repeat them with
your own data before you decide.

Measured on ${date} with the source at commit \`${environment.commit.slice(0, 8)}\`, which
can be newer than the version on npm.

## Who is ahead

Each case is one graph. A library is ahead when it is better by more than a tenth.
GraphSpotlight counts with what an app gets by default: its automatic layout and its
Canvas renderer.

| What | GraphSpotlight ahead | About equal | Another library ahead |
| --- | ---: | ---: | --- |
${TOPICS.map(([label, area, metric]) => {
  const { cases: count, own, equal, others, by } = score(metrics, area, metric)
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
  by a quarter between runs. Values such as crossings are the same each time.
- **We work with these graphs.** We used them to find and fix slow parts of
  GraphSpotlight. The other libraries run with
  [the settings we chose](https://github.com/kwitosse/graphspotlight/blob/main/benchmarks/sota/tasks/layout-libraries.mjs),
  and their experts may know better ones. That is an advantage for us.
- **Different tasks.** ForceAtlas2, G6 and Graphviz do not remove overlapping nodes
  from organic layouts in these settings. After each change, GraphSpotlight can hand
  out a snapshot that never changes, which graphology does not.
- **WebGL at 10,000 nodes.** Without a graphics card, Sigma.js and our own WebGL
  renderer can be too slow here to finish. With one they draw this many nodes easily.
- **Not measured.** yFiles, Ogma, GoJS and other commercial libraries, because we
  have no license that allows it. libavoid, because of its license. React Flow is
  only in the older run.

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
uses \`neato\`, Cytoscape.js \`cose\` and G6 its ForceAtlas2:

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
node benchmarks/sota/run.mjs --areas core,layout,analysis,browser
\`\`\`

It takes about an hour and writes a report with every metric. The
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
