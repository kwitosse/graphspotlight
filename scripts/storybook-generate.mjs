import { log } from 'node:console'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { execFileSync } from 'node:child_process'
import { catalog, inventory, readJson, root } from './storybook-inventory.mjs'
import { exportName, readCases } from './storybook-contract-cases.mjs'

import { connectPublicReferences } from './storybook-references.mjs'
import { publicTypeValues } from './storybook-type-values.mjs'
import { covered } from './storybook-coverage.mjs'
import {
  smallDemoQueries,
  taskByDemo,
  tasks as discoveryTasks
} from './storybook-tasks.mjs'

const targets = []
const tasks = {
  data: 'Create and update graphs',
  explore: 'Find and explore',
  edit: 'Navigate and edit',
  visuals: 'Style nodes and edges',
  layout: 'Arrange and present',
  integration: 'Import, export and integrate',
  scale: 'Operate at scale'
}
const demoTasks = {
  'first-graph': 'data',
  explore: 'explore',
  edit: 'edit',
  'layout-styling': 'visuals',
  'large-graphs': 'scale'
}
const generated = path.join(catalog, '.generated')
const configuration = path.join(catalog, 'coverage')
const sourceInventory = inventory()
const publicEntries = new Set(sourceInventory.entries.map(({ id }) => id))
const storyIds = new Set()
const stories = []
const claim = (story) => {
  assert.ok(!storyIds.has(story.id), 'Duplicate story ' + story.id)
  storyIds.add(story.id)
  stories.push(story)
  return story
}
const write = (filename, content) =>
  writeFileSync(path.join(generated, filename), content)
const literal = JSON.stringify

rmSync(generated, { recursive: true, force: true })
mkdirSync(generated, { recursive: true })

function defineStories(meta, lines, filename, component, importLines = []) {
  write(
    filename,
    [
      'import ' + component + " from '../src/" + component.slice(2, -2) + "'",
      ...importLines,
      'export default { title: ' +
        literal(meta.title) +
        ', id: ' +
        literal(meta.id) +
        ' }',
      ...lines,
      ''
    ].join('\n')
  )
}

const demos = new Map()
const demoCopy = readJson(path.join(catalog, 'content/demo-copy.json'))
const playgroundTitleAliases = readJson(
  path.join(catalog, 'content/playground-title-aliases.json')
)
const aliases = {
  'vanilla-waterpipe': 'Kanten edges stroke pipe utilization capacity',
  'vanilla-network-topology': 'SVG vector image cache device icon',
  'performance-medium-graph': 'large graph dense graph performance',
  'vanilla-exploration': 'search search results filter visibility keyboard list'
}
const checkedDemoSources = new Set([
  'angular-basic',
  'performance-medium-graph',
  'react-callbacks',
  'vanilla-bounded-traversal',
  'vanilla-centrality-comparison',
  'vanilla-composable-filters',
  'vanilla-edge-editing',
  'vanilla-elk-layout',
  'vanilla-exploration',
  'vanilla-gexf',
  'vanilla-graphml',
  'vanilla-hop-rings',
  'vanilla-interaction',
  'vanilla-investigation-story',
  'vanilla-node-shapes',
  'vanilla-obstacle-routing',
  'vanilla-spatial',
  'vanilla-subtree-packing',
  'vue-basic'
])
const demoSource = [
  ...sourceInventory.demos.map((demo) => ({
    ...demo,
    task: demoTasks[demo.task] ?? 'integration'
  })),
  ...sourceInventory.standaloneDemos
]
const demoDefinitions = new Map()
assert.equal(
  taskByDemo.size,
  demoSource.length,
  'Every demo needs one discovery task'
)
assert.deepEqual(
  Object.keys(demoCopy).sort(),
  demoSource.map(({ id }) => id).sort(),
  'Every demo needs one set of catalog copy'
)
assert.equal(
  new Set(Object.values(demoCopy).map(({ title }) => title)).size,
  demoSource.length,
  'Demo titles must distinguish sibling examples'
)
for (const demo of demoSource) {
  const discovery = taskByDemo.get(demo.id)
  assert.ok(discovery, 'Missing discovery task for ' + demo.id)
  const {
    title,
    description,
    prompt,
    aliases: searchAliases
  } = demoCopy[demo.id]
  assert.ok(
    [title, description, prompt].every(
      (value) => typeof value === 'string' && value.trim()
    ),
    'Missing title, description or action for ' + demo.id
  )
  const task = demo.task
  const meta = {
    title: discovery.name + '/' + discovery.topic,
    id: task + '-demos'
  }
  assert.match(demo.id, /^[a-z][a-z0-9-]+$/)
  assert.match(demo.previewPath, /^\.\.\/[a-z0-9/-]+\/index\.html$/)
  assert.match(
    demo.sourcePath,
    /^examples\/(?:[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?\/)+[A-Za-z0-9_.-]+$/
  )
  assert.ok(readFileSync(path.join(root, demo.sourcePath)).length > 0)
  const id = meta.id + '--' + demo.id
  demos.set(demo.id, id)
  const story = claim({
    id,
    kind: 'demo',
    title,
    task,
    discovery: discovery.id,
    test: 'static-demo-preview',
    description,
    search: [
      demo.section,
      demo.id,
      ...demo.features,
      demo.title,
      demo.description,
      demo.prompt,
      prompt,
      aliases[demo.id],
      searchAliases
    ]
      .filter(Boolean)
      .join(' '),
    links: [
      demo.previewPath,
      '../source/' + demo.sourcePath,
      demo.guidePath ?? '../docs/examples/'
    ]
  })
  if (demo.id === 'svelte-basic') {
    const relative = 'examples/svelte/basic/src/demo-bindings.ts'
    story.links.push('../source/' + relative)
    targets.push({
      relative,
      story,
      verifyTypeEvidence: true,
      typedExample: true
    })
  } else if (demo.id !== 'react-explorer') {
    const typedExample = checkedDemoSources.has(demo.id)
    targets.push({
      relative: demo.sourcePath,
      story,
      verifyTypeEvidence: typedExample,
      typedExample
    })
  }
  const supporting = {
    'vanilla-geographic-infrastructure': 'examples/geo-maplibre/shared/app.ts',
    'react-geographic-infrastructure': 'examples/geo-maplibre/shared/app.ts',
    'vanilla-dependency-flow': 'examples/shared/dependency-flow-session.ts',
    'react-dependency-flow': 'examples/shared/dependency-flow-session.ts',
    'vanilla-layout-updates': 'examples/shared/layout-update-demo.ts',
    'react-layout-updates': 'examples/shared/layout-update-demo.ts',
    'vanilla-local-groups': 'examples/shared/local-group-demo.ts',
    'react-local-groups': 'examples/shared/local-group-demo.ts',
    'vanilla-layout-lab': 'examples/vanilla/layout-lab/src/recipe.ts',
    'vanilla-data-roundtrip':
      'examples/vanilla/data-roundtrip/src/graphology-demo.ts'
  }[demo.id]
  if (supporting) {
    const typedExample = [
      'examples/shared/dependency-flow-session.ts',
      'examples/shared/layout-update-demo.ts',
      'examples/shared/local-group-demo.ts'
    ].includes(supporting)
    if (typedExample) story.links.push('../source/' + supporting)
    targets.push({
      relative: supporting,
      story,
      verifyTypeEvidence: typedExample,
      typedExample
    })
  }
  const props = {
    storyId: id,
    id: demo.id,
    title,
    description,
    task: demo.task,
    section: demo.section,
    prompt,
    guidePath: demo.guidePath,
    sourcePath: demo.sourcePath,
    preview: demo.previewPath,
    features: demo.features,
    smallQuery: smallDemoQueries.get(demo.id)
  }
  const key = meta.id + '/' + meta.title
  if (!demoDefinitions.has(key)) demoDefinitions.set(key, { meta, lines: [] })
  demoDefinitions
    .get(key)
    .lines.push(
      'export const ' +
        exportName(demo.id) +
        ' = { name: ' +
        literal(title) +
        ', parameters: { __id: ' +
        literal(id) +
        ' }, render: () => <DemoStory demo={' +
        literal(props) +
        '} /> }'
    )
}
for (const [index, { meta, lines }] of [
  ...demoDefinitions.values()
].entries()) {
  defineStories(meta, lines, 'demo-' + index + '.stories.tsx', '{ DemoStory }')
}

// These fixtures require the absence of a document in the Node unit suite.
const nodeOnlyCases = new Set([
  'contract-renderer-webgl--graphspotlight-renderer-webgl-keeps-canvas-as-the-default-and-degrades-without-a-document',
  'contract-layout-webgl--graphspotlight-layout-webgl-falls-back-to-the-cpu-force-layout-without-a-document-and-reports-why',
  'contract-layout-webgl--graphspotlight-layout-webgl-can-refuse-the-fallback-and-honours-abort-signals'
])
const reviewedFixtures = readJson(path.join(configuration, 'fixtures.json'))
for (const [name, task] of Object.entries(reviewedFixtures)) {
  assert.match(name, /^[a-z][a-z0-9-]*$/)
  assert.ok(tasks[task], name + ': unrecognized task')
  const relative = 'tests/' + name + '.test.ts'
  const source = readFileSync(path.join(root, relative), 'utf8')
  const fixture = readCases(relative, source, publicEntries)
  const meta = {
    title: 'API reference/Contract checks/' + name.replaceAll('-', ' '),
    id: 'contract-' + name
  }
  write(name + '.cases.ts', fixture.module)
  const definitions = fixture.cases.map(
    (
      {
        id: caseId,
        title: caseTitle,
        displayTitle: title,
        parameterized,
        start,
        end
      },
      index
    ) => {
      const id = meta.id + '--' + caseId
      if (nodeOnlyCases.has(id)) return ''
      const story = claim({
        id,
        kind: 'contract',
        task,
        title,
        description: name.replaceAll('-', ' ') + ' · synthetic fixture',
        search: fixture.apis.join(' '),
        test: relative + '#' + caseId
      })
      targets.push({ relative, story, start, end, fixtureAssertions: true })
      return (
        'export const ' +
        exportName(caseId) +
        ' = { name: ' +
        literal(title) +
        ', parameters: { __id: ' +
        literal(id) +
        ' }, render: () => <ContractStory title={' +
        literal(title) +
        '} caseTitle={' +
        literal(caseTitle) +
        '} parameterized={' +
        literal(parameterized) +
        '} suite={' +
        literal(meta.title) +
        '} source={source} apis={' +
        literal(fixture.apis) +
        '} index={' +
        index +
        '} load={load} /> }'
      )
    }
  )
  defineStories(meta, definitions, name + '.stories.tsx', '{ ContractStory }', [
    "import { load } from './" + name + ".cases'",
    "import source from '../../../" + relative + "?raw'"
  ])
}

const recipes = [
  [
    'validate-and-serialize-graph',
    'data',
    'Validate and serialize graph JSON',
    'Edit JSON, inspect validation issues and serialize a normalized snapshot.',
    'graph-json',
    'JSON validation data input serialization duplicate IDs'
  ],
  [
    'browser-worker-layout',
    'layout',
    'Compare Worker and CPU force layout',
    'Arrange the same seeded graph on a browser Worker and on the CPU.',
    'worker-layout',
    'worker cancellation force layout seed'
  ],
  [
    'web-gl-fallback',
    'scale',
    'Render with WebGL and Canvas fallback',
    'Read the painting backend and reproduce the Canvas fallback.',
    'webgl-renderer',
    'GPU WebGL2 Canvas fallback large graph'
  ]
]
for (const [id, task, title, description, file, search] of recipes) {
  const story = claim({
    id: 'recipes--' + id,
    kind: 'recipe',
    task,
    title,
    description,
    search,
    test: 'catalog.spec.ts#public-api-playgrounds'
  })
  targets.push({
    relative: 'apps/storybook/src/recipes/' + file + '.ts',
    verifyTypeEvidence: true,
    story
  })
}

const features = readJson(path.join(configuration, 'features.json'))
const revision =
  process.env.GRAPHORA_REVISION ??
  execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8'
  }).trim()
assert.match(revision, /^(?:local|[a-f0-9]{40})$/)
const existingFeatures = new Set(sourceInventory.features)
for (const [feature, demo] of Object.entries(features)) {
  assert.ok(existingFeatures.has(feature), 'Unknown feature ' + feature)
  assert.ok(demos.has(demo), 'Unknown demo ' + demo)
  assert.ok(
    demoSource.find((entry) => entry.id === demo).features.includes(feature),
    feature + ' is not a tag of ' + demo
  )
}

targets.push({
  relative: 'apps/storybook/src/recipes/fuzzy-search.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'fuzzy-search--find-by-label',
    kind: 'recipe',
    task: 'explore',
    title: 'Find graph items with a typo',
    description:
      'Tab through exact node and edge matches before one-edit label matches, with duplicate labels and parallel links identified by source ID.',
    search: 'search fuzzy typo keyboard label exact parallel edges identity',
    test: 'fuzzy-search.spec.ts#fuzzy-search'
  })
})

const spatial = claim({
  id: 'spatial-react--controlled-selection',
  kind: 'recipe',
  task: 'layout',
  title: 'Control selection in a spatial React graph',
  description: 'Read back the React selection from the spatial renderer.',
  search: 'React binding spatial 3D controlled selection XYZ',
  test: 'catalog.spec.ts#public-api-playgrounds'
})
targets.push({
  relative: 'apps/storybook/src/recipes/spatial-react.tsx',
  verifyTypeEvidence: true,
  story: spatial
})

targets.push({
  relative: 'apps/storybook/src/recipes/two-sheet-print.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'two-sheet-print--follow-across-sheets',
    kind: 'recipe',
    task: 'integration',
    title: 'Follow a connection across two printed sheets',
    description:
      'Print adjacent SVG viewports at fixed scale with reciprocal source-edge references at the cut.',
    search:
      'print paper PDF pages fixed scale continuation edge ID viewport tiling',
    test: 'two-sheet-print.spec.ts#two-sheet-print'
  })
})
const headless = claim({
  id: 'headless-export--validate-before-launching',
  kind: 'recipe',
  task: 'integration',
  title: 'Validate a Node.js export request before launch',
  description:
    'Compare the results from the Node.js export package for invalid and cancelled inputs.',
  search: 'node chromium export validation limits abort offline PDF SVG PNG',
  test: 'catalog.spec.ts#public-api-playgrounds'
})
targets.push({
  relative: 'apps/storybook/src/recipes/export-request-validation.ts',
  verifyTypeEvidence: true,
  story: headless
})
targets.push({
  relative: 'apps/storybook/src/recipes/export-job.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'headless-export--verified-formats',
    kind: 'recipe',
    task: 'integration',
    title: 'Export PNG, SVG and PDF from Node.js',
    description:
      'Run a bounded selection export in a real installed Node.js consumer with a local Chromium executable and inspect result metadata.',
    search:
      'node export headless chromium image png svg pdf paper metadata phases offline',
    test: 'storybook:consumer:check#headless-formats'
  })
})
const forceFallback = claim({
  id: 'force-fallback--gpu-node-budget',
  kind: 'recipe',
  task: 'scale',
  title: 'Choose a fallback for the GPU force layout',
  description:
    'Compare CPU placement and an explicit error once the GPU node budget is reached.',
  search: 'WebGL GPU force layout SDK maxNodes fallback CPU',
  test: 'catalog.spec.ts#public-api-playgrounds'
})
targets.push({
  relative: 'apps/storybook/src/recipes/force-fallback.ts',
  verifyTypeEvidence: true,
  story: forceFallback
})
for (const [format, title, description] of [
  [
    'graphml',
    'Roundtrip typed GraphML data',
    'Read exact integer values, schema defaults and mixed directions with a bounded parser.'
  ],
  [
    'gexf',
    'Roundtrip static GEXF metadata',
    'Inspect generated edge IDs, typed data and exchange-only edge metadata.'
  ]
]) {
  const story = claim({
    id: 'xml-exchange--' + format,
    kind: 'recipe',
    task: 'integration',
    title,
    description,
    search:
      format +
      ' XML import export roundtrip parse schema limit normalized canonical',
    test: 'catalog.spec.ts#xml-exchange',
    links: ['../docs/guides/' + format + '-exchange.html']
  })
  targets.push({
    relative: 'apps/storybook/src/recipes/' + format + '-exchange.ts',
    story,
    verifyTypeEvidence: true
  })
}
targets.push({
  relative: 'apps/storybook/src/recipes/graphml-exchange.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'xml-exchange--graphml-compounds',
    kind: 'recipe',
    task: 'integration',
    title: 'Inspect GraphML groups and ports',
    description:
      'Inspect atomic rejection of nested group IDs and directed port edges in the flat GraphML adapter.',
    search:
      'GraphML compound graph nested group hierarchy ports atomic failure',
    test: 'catalog.spec.ts#graphml-compounds',
    links: ['../docs/guides/graphml-exchange.html#groups-and-ports']
  })
})
const xmlBudgets = claim({
  id: 'xml-budgets--compare-input-limits',
  kind: 'recipe',
  task: 'integration',
  title: 'Compare GraphML and GEXF input limits',
  description:
    'Lower each parser budget and compare the terminal diagnostic and truncation between the two SDK adapters.',
  search:
    'XML GraphML GEXF parser limits budgets diagnostics maxBytes maxElements',
  test: 'catalog.spec.ts#xml-input-budgets',
  links: [
    '../docs/guides/graphml-exchange.html',
    '../docs/guides/gexf-exchange.html'
  ]
})
targets.push({
  relative: 'apps/storybook/src/recipes/xml-limits.ts',
  story: xmlBudgets,
  verifyTypeEvidence: true
})
const csvDiagnostics = claim({
  id: 'csv-diagnostics--inspect-import',
  kind: 'recipe',
  task: 'integration',
  title: 'Inspect CSV edge import and diagnostics',
  description:
    'Inspect edge direction, retained scalar columns, and row-level validation for CSV graph import.',
  search: 'CSV columns edge directions physical line INVALID_EDGE CSV_SYNTAX',
  test: 'catalog.spec.ts#csv-import-diagnostics'
})
targets.push({
  relative: 'apps/storybook/src/recipes/csv-export.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'csv-export--export-tables',
    kind: 'recipe',
    task: 'integration',
    title: 'Export source or visible graph to CSV',
    description:
      'Filter a graph, choose the export scope, then export and reimport the node and edge CSV tables.',
    search: 'CSV export roundtrip source filtered view delimiter spreadsheet',
    test: 'csv-export.spec.ts#csv-export',
    links: ['../docs/guides/csv-import.html#export-two-csv-tables']
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/csv-diagnostics.ts',
  story: csvDiagnostics,
  verifyTypeEvidence: true
})
targets.push({
  relative: 'apps/storybook/src/recipes/csv-table-options.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'csv-diagnostics--table-options',
    kind: 'recipe',
    task: 'integration',
    title: 'Compare CSV delimiter and parser limits',
    description:
      'Apply delimiter, input size, row, column and diagnostic limits to CSV tables.',
    search: 'csv delimiter maxCharacters maxRows maxColumns maxIssues',
    test: 'catalog.spec.ts#exchange-configuration'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/exchange-package-metadata.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'exchange-package-metadata--compare-exports',
    kind: 'recipe',
    task: 'integration',
    title: 'Read metadata exported by the exchange adapters',
    description:
      'Read the installed package names, areas and declared dependencies from the public adapter modules.',
    search:
      'package name dependencies exchange adapters CSV GraphML GEXF Graphology',
    test: 'catalog.spec.ts#exchange-configuration'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/graphology-contracts.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'graphology-contracts--walk-through',
    kind: 'recipe',
    task: 'integration',
    title: 'Map, adopt and export a Graphology snapshot',
    description:
      'Map Graphology attributes, inspect versioned pull results, and reimport a detached export into Graphology.',
    search:
      'Graphology map node edge attributes snapshots export pull bridge detached rejection',
    test: 'catalog.spec.ts#graphology-mapping-pull-export'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/spatial-camera.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'spatial-react--controlled-camera',
    kind: 'recipe',
    task: 'layout',
    title: 'Inspect spatial camera, styling and wheel policy',
    description:
      'Read the initial and controlled camera, render custom Canvas styles and compare plain and modifier wheel events.',
    search:
      'Spatial React camera props yaw wheel with-modifier theme nodeRadius nodeColor',
    test: 'catalog.spec.ts#spatial-camera-and-canvas'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/overview-layers.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'overview-layers--density-and-minimap',
    kind: 'recipe',
    task: 'scale',
    title: 'Inspect density cells and navigate a minimap',
    description:
      'Draw capped and weighted density cells, compare activation thresholds, and steer the graph through a mounted minimap.',
    search:
      'density cell opacity color ramp graph size minimap keyboard viewport bounds padding corner',
    test: 'catalog.spec.ts#density-and-minimap'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/flow-band-comparison.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'flow-band-comparison--compare-flow-widths',
    kind: 'recipe',
    task: 'explore',
    title: 'Compare Waterpipe and flow bands',
    description:
      'Compare pipe utilization with volume-proportional bands on one balanced network, and inspect or export the same selected source link.',
    search:
      'Sankey flow width band measured volume waterpipe percentage capacity source id selection export Mengentreue',
    test: 'flow-band-comparison.spec.ts#flow-band-comparison'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/service-analysis.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'service-analysis--paths-flow-and-change',
    kind: 'recipe',
    task: 'explore',
    title: 'Compare weighted routes, capacity and source changes',
    description:
      'Compare loopless routes and capacity cuts, apply work budgets, and see which source records were replaced.',
    search:
      'network weighted routes path search capacity flow minimum cut source changes adjacency indexes',
    test: 'catalog.spec.ts#service-network-analysis'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/critical-path.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'critical-path--reschedule-activities',
    kind: 'recipe',
    task: 'explore',
    title: 'Shorten an activity and compare critical paths',
    description:
      'Change a review duration and compare earliest and latest activity times, total slack and tied critical paths.',
    search:
      'critical path CPM DAG activity duration schedule slack time buffer earliest latest finish dependencies',
    test: 'critical-path.spec.ts#critical-path'
  })
})
// Compile the same three copyable files inside the catalog's SDK dependency scope.
for (const filename of [
  'dependency-schedule.tsx',
  'team-lanes.ts',
  'temporal-window.ts'
])
  write(filename, readFileSync(path.join(root, 'examples/shared', filename)))
targets.push({
  relative: 'examples/shared/dependency-schedule.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'dependency-schedule--edit-review-input',
    kind: 'recipe',
    task: 'explore',
    title: 'Edit a proofing schedule',
    description:
      'Change one review dependency and inspect the dated jobs, team lanes, critical path and rejected cycle.',
    search:
      'dependency schedule calendar team lane workday slack predecessor critical path finish to start',
    test: 'dependency-schedule.spec.ts#dependency-schedule'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/proof-decision.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'proof-decision--follow-checklist-outcome',
    kind: 'recipe',
    task: 'integration',
    title: 'Follow a proof checklist outcome',
    description:
      'Switch one host-owned checklist input. Follow the labeled outcome and download the two directed branches as SVG.',
    search:
      'diagram profile decision tree flowchart checklist gate outcome branching directed SVG keyboard',
    test: 'proof-decision.spec.ts#proof-decision',
    links: ['../docs/guides/diagram-profiles.html']
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/mandatory-intermediates.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'mandatory-intermediates--find-shared-transfer',
    kind: 'recipe',
    task: 'explore',
    title: 'Find the intermediate nodes every route visits',
    description:
      'Compare directed routes through a transfer hub, add a bypass, and inspect how filtering affects the result.',
    search:
      'mandatory intermediate directed path dominators transfer hub bypass filters source visible work limit',
    test: 'mandatory-intermediates.spec.ts#mandatory-intermediates'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/k-core.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'k-core--compare-layers',
    kind: 'recipe',
    task: 'explore',
    title: 'Switch between k-cores of a service network',
    description:
      'Choose a minimum core number, inspect the remaining connections, and read the core number beside each service.',
    search:
      'k-core coreness shell layers degree pruning undirected neighbors Kern Rand',
    test: 'k-core.spec.ts#k-core'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/community-comparison.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'community-comparison--compare-boundaries',
    kind: 'recipe',
    task: 'explore',
    title: 'Compare community boundaries',
    description:
      'Compare seeded label votes with a strong-link cutoff, inspect group membership and measure quality on the same input.',
    search:
      'community clustering label propagation seed resolution modularity weak connectivity bound capacity Gewicht Granularität',
    test: 'community-comparison.spec.ts#community-comparison'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/waterpipe-capacity.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'waterpipe-capacity--move-the-bottleneck',
    kind: 'recipe',
    task: 'explore',
    title: 'Change link capacity and see the bottleneck',
    description:
      'Adjust a directed link with a slider and see maximum flow and minimum cut update in a fixed Waterpipe graph.',
    search:
      'waterpipe bottleneck kapazitätsengpass capacity maximum flow minimum cut',
    test: 'waterpipe-capacity.spec.ts#waterpipe-capacity'
  })
})
const networkOutage = claim({
  id: 'network-outage--simulate-outages',
  kind: 'recipe',
  task: 'explore',
  title: 'Reroute a depot trip',
  description:
    'Disable a link in a sample depot network. GraphSpotlight draws the graph and computes reachability, shortest travel time and maximum flow to one destination.',
  search:
    'network outage simulate network outages ausfall links reachability weighted shortest path travel time maximum flow throughput capacity what-if keyboard React',
  test: 'network-outage.spec.ts#network-outage'
})
for (const relative of ['network-outage.tsx', 'network-outage-model.ts'])
  targets.push({
    relative: 'apps/storybook/src/recipes/' + relative,
    verifyTypeEvidence: true,
    story: networkOutage
  })
targets.push({
  relative: 'apps/storybook/src/recipes/min-cost-transport.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'min-cost-transport--plan-shipment',
    kind: 'recipe',
    task: 'explore',
    title: 'Plan the lowest-cost shipment',
    description:
      'Balance depot supply and store demand across priced lanes, compare maximum throughput, and inspect infeasible and work-limited outcomes.',
    search:
      'minimum cost transport min cost flow capacity supply demand transshipment integer cents work limit cut Stückkosten',
    test: 'min-cost-transport.spec.ts#min-cost-transport'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/world-sized-marks.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'world-sized-marks--compare-units',
    kind: 'recipe',
    task: 'visuals',
    title: 'Compare world sizes and CSS pixels',
    description:
      'Zoom a graph to compare bounded world-sized labels and native edge strokes with CSS-pixel sizing.',
    search:
      'world units zoom font label border native edge width screen pixels',
    test: 'world-sized-marks.spec.ts#compare-units'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/native-world-strokes.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'native-world-strokes--compare-renderers',
    kind: 'recipe',
    task: 'visuals',
    title: 'Compare native stroke widths on Canvas and WebGL',
    description:
      'Zoom native edge strokes and Canvas interaction outlines, and trigger the Canvas fallback with a dashed edge.',
    search: 'native world stroke WebGL Canvas fallback interaction outline',
    test: 'native-world-strokes.spec.ts#compare-renderers'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/edge-label-orientation.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'edge-label-orientation--path-midpoint',
    kind: 'recipe',
    task: 'visuals',
    title: 'Follow a dependency edge',
    description:
      'Toggle a centered dependency label between horizontal and upright per-label path alignment.',
    search:
      'edge labels rotation orientation path midpoint tangent pathLabelOverlap backgroundStrokeWidth border',
    test: 'edge-label-orientation.spec.ts#path-midpoint'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/runtime-interaction-styles.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'runtime-interaction-styles--switch-palette',
    kind: 'recipe',
    task: 'visuals',
    title: 'Switch an active interaction palette',
    description:
      'Merge, replace and restore the palette on a mounted graph with selection, hover and highlights.',
    search: 'runtime theme interaction selection hover highlight label colors',
    test: 'runtime-interaction-styles.spec.ts#switch-palette'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/edge-presentation.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'edge-presentation--crossings-and-markers',
    kind: 'recipe',
    task: 'visuals',
    title: 'Inspect edge crossings, markers and label anchors',
    description:
      'Draw crossing bridges in a real Canvas and compare path, marker, label anchor and budget diagnostics.',
    search:
      'renderer crossings edge markers dashed line SVG labels overlay bridge geometry',
    test: 'catalog.spec.ts#edge-presentation'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/camera-region.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'camera-region--bound-camera-and-pick',
    kind: 'recipe',
    task: 'edit',
    title: 'Constrain the camera and select a bounded region',
    description:
      'Drive a real camera and select nodes by visible geometry with a bounded, pointer-transparent overlay.',
    search:
      'camera viewport pan extent bounds region selection overlay lasso fit escape',
    test: 'catalog.spec.ts#camera-region'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/spatial-node-navigation.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'spatial-node-navigation--explore-by-position',
    kind: 'recipe',
    task: 'explore',
    title: 'Explore nodes by position',
    description:
      'Move focus among visible node centers with the arrow keys. Compare the spatial route with the native searchable list and independent selection.',
    search:
      'keyboard spatial directional nearest visible node focus filter move selection graph companion',
    test: 'spatial-node-navigation.spec.ts#explore-by-position'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/offscreen-neighborhood.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'offscreen-neighborhood--follow-neighbor',
    kind: 'recipe',
    task: 'edit',
    title: 'Follow an offscreen neighbor',
    description:
      'Discover direct neighbors beyond the current view and bring one into frame at the same zoom.',
    search:
      'offscreen neighbor viewport edge hint keyboard disclosure canvas projection pan zoom parallel edges',
    test: 'offscreen-neighborhood.spec.ts#offscreen-neighborhood'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/layout-workbench.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'layout-workbench--algorithms-and-diagnostics',
    kind: 'recipe',
    task: 'layout',
    title: 'See how layouts handle edits and limits',
    description:
      'Compare layout defaults, geometry reports, fixed positions, budget rejection and simulation diagnostics.',
    search:
      'force grid hierarchical local insertion overlap repair simulation budgets diagnostics provenance',
    test: 'catalog.spec.ts#layout-workbench'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/layout-workbench.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'layout-workbench--compare-placement-variants',
    kind: 'recipe',
    task: 'layout',
    title: 'Compare ranks, roots and groups on one service graph',
    description:
      'Inspect stable measured positions for inferred or service-type ranks, explicit tree roots and directions, and subtree packing or group rings.',
    search:
      'layout workbench comparison matrix rank service type root direction subtree interval compact contour concentric groups',
    test: 'layout-placement-matrix.spec.ts#layout-placement-matrix'
  })
})
const workerProtocol = claim({
  id: 'worker-protocol--ownership-and-wire',
  kind: 'recipe',
  task: 'layout',
  title: 'Watch a layout request travel to a worker',
  description:
    'Inspect the public DTO, verify Worker cancellation, and compare shared and per-run Worker ownership.',
  search:
    'layout Worker shared scoped incremental force protocol structured clone Worker DTO cancellation',
  test: 'catalog.spec.ts#layout-worker-exchange'
})
for (const file of [
  'worker-protocol-demo',
  'layout-wire-worker',
  'layout-force-wire-worker'
]) {
  targets.push({
    relative: 'apps/storybook/src/recipes/' + file + '.ts',
    verifyTypeEvidence: true,
    story: workerProtocol
  })
}
targets.push({
  relative: 'apps/storybook/src/recipes/layout-guidance.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'layout-guidance--compare-shape-presets',
    kind: 'recipe',
    task: 'layout',
    title: 'Compare force and shape presets',
    description:
      'Compare padded overlaps and drift for a star, a tree and a cycle starting from the same seeded positions.',
    search:
      'layout guidance bounded force ticks radial star dependency tree concentric cycle overlap drift seed',
    test: 'layout-guidance.spec.ts#layout-guidance'
  })
})
const elkArrangement = claim({
  id: 'elk-arrangement--inspect-exchange',
  kind: 'recipe',
  task: 'layout',
  title: 'Inspect measured ELK graph and edge-route exchange',
  description:
    'Compare measured node-box requests and returned edge sections from a real ELK Worker, including unsupported requests.',
  search: 'ELK measured boxes edge routing model order preflight Worker JSON',
  test: 'catalog.spec.ts#measured-elk'
})
targets.push({
  relative: 'apps/storybook/src/recipes/orthogonal-trunk.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'orthogonal-trunk--inspect-original-edges',
    kind: 'recipe',
    task: 'layout',
    title: 'Share an orthogonal trunk and keep original edges',
    description:
      'Route two original edges over a checked common span, select individual branches, and compare blocked-trunk fallback and exports.',
    search:
      'orthogonal obstacle router common trunk backbone branch original edges picking export parallel direction ports',
    test: 'orthogonal-trunk.spec.ts#orthogonal-trunk',
    links: ['../docs/guides/orthogonal-trunk.html']
  })
})
for (const file of ['elk-arrangement', 'elk-arrangement-worker']) {
  targets.push({
    relative: 'apps/storybook/src/recipes/' + file + '.ts',
    verifyTypeEvidence: true,
    story: elkArrangement
  })
}
targets.push({
  relative: 'apps/storybook/src/recipes/hidden-relay-bridges.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'hidden-relay-bridges--trace-original-transfers',
    kind: 'recipe',
    task: 'explore',
    title: 'Trace a hidden relay',
    description:
      'Hide transfer relays, inspect the original directed witness and restore its intermediate nodes.',
    search:
      'explicit filter virtual bridge hidden intermediate source edge ID shortest directed witness provenance parallel cycle',
    test: 'hidden-relay-bridges.spec.ts#hidden-relay-bridges'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/hierarchical-port-placement.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'hierarchical-port-placement--compare-fixed-ports',
    kind: 'recipe',
    task: 'layout',
    title: 'Place a pipeline by its ports',
    description:
      'Compare node-endpoint placement to fixed and alternative outlets with stable parallel edge endpoints and a rejected occupied outlet.',
    search:
      'ELK worker hierarchical fixed position port placement swap ports alternative side parallel edges',
    test: 'hierarchical-port-placement.spec.ts#hierarchical-port-placement',
    links: ['../docs/guides/hierarchical-port-placement.html']
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/semantic-publishing.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'semantic-publishing--inspect-provenance',
    kind: 'recipe',
    task: 'explore',
    title: 'Trace a summary edge back to its source',
    description:
      'Identify a shortest witness or each weighted contribution to parallel and collapsed-group traffic. Format or hide the group label, and verify that rejected replacements preserve the view.',
    search:
      'view projection edge aggregation source witness adjacency limits traffic collapsed groups label',
    test: 'catalog.spec.ts#semantic-publication'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/persistent-note-leader.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'persistent-note-leader--follow-source',
    kind: 'recipe',
    task: 'edit',
    title: 'Keep a note attached to its source relay',
    description:
      'Save a note with its original source ID and follow its leader across drag, layout, zoom, filtering and export.',
    search:
      'persistent annotation source id plain text note leader drag saved filter Canvas PNG SVG cropped export',
    test: 'persistent-note-leader.spec.ts#persistent-note-leader'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/annotation-ledger.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'annotation-ledger--edit-and-inspect',
    kind: 'recipe',
    task: 'edit',
    title: 'Edit, restore and audit graph annotations',
    description:
      'Use the native editor and Canvas annotation layer, round-trip saved notes and inspect measured placements, rejected coordinates and observer failures.',
    search:
      'annotation editor world anchor screen offset label text geometry committed observer warning saved notes',
    test: 'catalog.spec.ts#annotation-ledger'
  })
})
for (const [id, title, description] of [
  [
    'distinguish-connections',
    'Distinguish same-label connections',
    'Distinguish same-label edges and names that match generated qualifiers, then focus and select an exact connection.'
  ],
  [
    'page-results',
    'Page through graph results',
    'Compare the full native lists with pages of 25 rows, search for the last link, and repeatedly remove the tail of the graph.'
  ]
]) {
  targets.push({
    relative: 'apps/storybook/src/recipes/graph-companion.ts',
    verifyTypeEvidence: true,
    story: claim({
      id: 'graph-companion--' + id,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search:
        'native semantic accessible graph companion lists keyboard focus selection page size parallel edges',
      test: 'graph-companion.spec.ts#' + id
    })
  })
}
targets.push({
  relative: 'apps/storybook/src/recipes/binding-lifecycle.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'binding-lifecycle--compare-ownership',
    kind: 'recipe',
    task: 'integration',
    title: 'Inspect React and Vue binding ownership',
    description:
      'Exercise React and Vue extension lifetimes, selector equality, mounted React edge overlays and Vue interaction policy.',
    search:
      'react vue composable hook extension selector equality ownership react edge overlay vue input options',
    test: 'catalog.spec.ts#binding-lifecycle'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/palette-history.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'palette-history--edit-with-keyboard',
    kind: 'recipe',
    task: 'edit',
    title: 'Add services from a palette and undo safely',
    description:
      'Add a service by keyboard or pointer, snap its position in the node factory, inspect node dimensions and undo through the public history binding.',
    search:
      'node palette history keyboard undo redo editing placement pointer label hit geometry',
    test: 'catalog.spec.ts#palette-history'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/geo-preflight.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'geo-preflight--check-map-configuration',
    kind: 'recipe',
    task: 'integration',
    title: 'Check which locations can appear on a map',
    description:
      'Resolve explicit WGS84 anchors, inspect Mercator exclusions and reject invalid cluster configuration before acquiring host resources.',
    search:
      'maplibre geographic anchors options errors projection Mercator clustering resources limits',
    test: 'catalog.spec.ts#geo-preflight'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/presentation-timeline.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'presentation-timeline--sample-and-export',
    kind: 'recipe',
    task: 'visuals',
    title: 'Step through edge flow and native color transitions',
    description:
      'Drive a real Canvas frame scheduler, inspect flow and color transition reports and export the current selection with explicit bitmap and SVG limits.',
    search:
      'renderer edge flow style transitions native color paint scheduler viewport capture bitmap SVG budgets',
    test: 'catalog.spec.ts#presentation-timeline'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/layout-settings.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'layout-settings--compare-arrangements',
    kind: 'recipe',
    task: 'layout',
    title: 'Compare layout settings on one graph',
    description:
      'Compare Grid, Circular, Hierarchical, Tree, Radial, Concentric and constrained DAG settings with real positions and diagnostics.',
    search:
      'layouts grid center circular angle fixed radial metric tree rooted measured geometry rings rank components packing',
    test: 'catalog.spec.ts#layout-settings'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/engine-journal.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'engine-journal--inspect-lifecycle',
    kind: 'recipe',
    task: 'scale',
    title: 'See what happened during a graph update',
    description:
      'Inspect a bounded journal of real render, view and layout events, including cancellation, staleness and callback errors.',
    search:
      'engine lifecycle diagnostics timing retained report render scheduler layout cancel pending stale error',
    test: 'catalog.spec.ts#engine-journal'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/spatial-survey.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'spatial-survey--inspect-depth-and-export',
    kind: 'recipe',
    task: 'layout',
    title: 'Compare measured spatial coordinates and named floors',
    description:
      'Compare coordinate provenance, layer exclusions, projection depth ordering, hit stacks and PNG export metadata through a mounted spatial renderer.',
    search:
      'spatial 3d orthographic perspective coordinate floor layers picking ray export metadata',
    test: 'catalog.spec.ts#spatial-survey'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/service-records.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'service-records--inspect-updates',
    kind: 'recipe',
    task: 'data',
    title: 'Reconcile service records and inspect graph events',
    description:
      'Map business records, run graph reconciliation and store mutations, and inspect typed selectors, published event payloads and rejected data.',
    search:
      'graph store raw records reconciliation upsert replace graph selectors event callbacks positional updates',
    test: 'catalog.spec.ts#service-records'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/structured-records.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'structured-records--inspect-inputs',
    kind: 'recipe',
    task: 'data',
    title: 'Convert trees and adjacency lists to graph records',
    description:
      'Flatten a tree or adjacency list into stable graph records with nested groups and named ports. Inspect the field reported for a missing port.',
    search:
      'structured records tree adjacency nested groups port IDs deterministic input validation',
    test: 'structured-records.spec.ts#inspect-inputs'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/layout-stability.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'layout-stability--check-constraints',
    kind: 'recipe',
    task: 'layout',
    title: 'Keep fixed nodes in place while routing edges',
    description:
      'Compare measured, bounded incremental positioning with a retained hierarchy and reused obstacle routes.',
    search:
      'stable incremental position drift layout limits hierarchy baseline rank obstacle route geometry',
    test: 'catalog.spec.ts#layout-stability'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/geo-frame.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'geo-frame--pick-and-capture',
    kind: 'recipe',
    task: 'integration',
    title: 'Pick and export a geographic graph frame',
    description:
      'Attach a real geographic adapter to a locally drawn Mercator host, pick a node, move the camera and export a bounded composite PNG.',
    search:
      'map adapter Mercator projection camera pick composite map PNG attribution raster readiness budgets',
    test: 'catalog.spec.ts#geo-frame'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/incident-investigation.ts',
  story: claim({
    id: 'incident-investigation--harbor-handover',
    kind: 'recipe',
    task: 'explore',
    title: 'Trace an outage across map, time and log',
    description:
      'Follow one source ID across a local map, UTC time window and native log. Keep selection while archived results arrive or the window changes.',
    search: 'incident map UTC temporal window stale archive shared selection',
    test: 'incident-investigation.spec.ts#harbor-handover'
  })
})
for (const [id, title, description] of [
  [
    'open-locations',
    'Open nearby and overlapping map locations',
    'Open projected groups with a map click or a keyboard and choose a source location from a paginated list.'
  ],
  [
    'measure-fixture',
    'Measure synthetic map location groups',
    'Measure camera and overlay updates for 1,024 synthetic locations with 64 location groups.'
  ]
]) {
  targets.push({
    relative: 'apps/storybook/src/recipes/geo-clusters.ts',
    verifyTypeEvidence: true,
    story: claim({
      id: 'geo-clusters--' + id,
      kind: 'recipe',
      task: 'integration',
      title,
      description,
      search:
        'MapLibre clustering location groups overlapping dateline source selection keyboard',
      test: 'geo-clusters.spec.ts#geo-clusters'
    })
  })
}
targets.push({
  relative: 'apps/storybook/src/recipes/connection-workbench.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'connection-workbench--verify-ports',
    kind: 'recipe',
    task: 'edit',
    title: 'Check which ports can connect',
    description:
      'Drive the public connection editor with native controls and inspect port capacities, edit plans, protected edges and four native corners or eight Alpha.2 resize handles on an app-owned rectangle.',
    search:
      'editing port capacity controller connection accessible keyboard programmatic read only handles history',
    test: 'catalog.spec.ts#connection-workbench'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/inline-node-labels.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'inline-node-labels--edit-visible-node',
    kind: 'recipe',
    task: 'edit',
    title: 'Edit a label on the graph',
    description:
      'Edit a visible Canvas node label with a focused native input, preserve background zoom and handle concurrent host updates before saving.',
    search:
      'inline node label rename F2 IME focus filter remove double click zoom host conflict store version',
    test: 'inline-node-labels.spec.ts#inline-node-labels'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/pointer-policy.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'pointer-policy--inspect-gestures',
    kind: 'recipe',
    task: 'edit',
    title: 'Inspect pointer capture, drag and region proposals',
    description:
      'Map native pointer events into the public controller, then inspect drag lifecycle, wheel and region policy, proposals and group limits.',
    search:
      'interactions native pointer input capture touch wheel drag callback group controlled region proposal',
    test: 'catalog.spec.ts#pointer-policy'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/port-callouts.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'port-callouts--inspect-port-callout',
    kind: 'recipe',
    task: 'visuals',
    title: 'Inspect port markers and a viewport callout',
    description:
      'Anchor a directed link to model ports and compare native marker picking, a viewport leader label and Canvas and SVG exports.',
    search:
      'ports arrow marker edge endpoint leader viewport callout bounds PNG SVG',
    test: 'port-callouts.spec.ts#port-callouts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/portable-visuals.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'portable-visuals--inspect-image-and-svg',
    kind: 'recipe',
    task: 'visuals',
    title: 'Inspect image fallback, retry and safe SVG export',
    description:
      'Decode and share local image assets, inspect the actual fallback and compare native SVG paint with embedded raster output.',
    search:
      'renderer image asset cache origin clean fallback PNG SVG primitives retry export budgets',
    test: 'catalog.spec.ts#portable-visuals'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/layout-presentation.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'layout-presentation--layout-transaction',
    kind: 'recipe',
    task: 'layout',
    title: 'Preview, apply and animate layout changes',
    description:
      'Compare a rendered and pickable layout overlay with canonical coordinates, make and restore a commit, and replay layout and camera animations step by step with optional manual zoom and fit.',
    search:
      'preview restore apply discard stale layout revision animation scheduler easing reduced motion camera viewport cancellation zoom fit continue layout',
    test: 'layout-presentation.spec.ts#layout-presentation'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/webgl-inspection.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'webgl-inspection--inspect-surface',
    kind: 'recipe',
    task: 'visuals',
    title: 'Inspect WebGL picking, fallback and export',
    description:
      'Compare Canvas and WebGL feature paths, inspect resolved selection styles and a dashed-frame fallback, and capture PNG and SVG through Canvas.',
    search:
      'renderer capability matrix webgl canvas managed images label fading label alpha selection color transitions edge dash fallback resize pickLabel PNG SVG geometry buffers',
    test: 'webgl-inspection.spec.ts#webgl-inspection'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/saved-service-view.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'saved-service-view--restore-service-bookmark',
    kind: 'recipe',
    task: 'explore',
    title: 'Save and restore service views with codecs',
    description:
      'Serialize a protocol aggregate or a projected dependency path, restore the associated filter and selection, and diagnose an unmet codec or presentation failure.',
    search:
      'saved view bookmark JSON codec serialize restore filter projection edge aggregation presentation camera clamp',
    test: 'saved-service-view.spec.ts#saved-service-view'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/analysis-freshness.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'analysis-freshness--investigate-dependencies',
    kind: 'recipe',
    task: 'explore',
    title: 'Track analysis results across filtering and edits',
    description:
      'Compare visible- and source-scope investigations, inspect bounded cycle routes and query limits, and distinguish filter changes from an actual topology edit.',
    search:
      'analytics investigate query budget source visible stale filtering weighted path cycle evidence closed routes reduction what if topology freshness',
    test: 'analysis-freshness.spec.ts#analysis-freshness'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/node-microcharts.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'node-microcharts--compare-workloads',
    kind: 'recipe',
    task: 'visuals',
    title: 'Compare node workloads',
    description:
      'Display the same service data as segmented rings and bars, read exact values from native controls, and compare vector and bitmap export.',
    search:
      'node microchart ring bar workload share missing zero measured card node picking PNG SVG',
    test: 'node-microcharts.spec.ts#node-microcharts',
    links: ['../docs/guides/node-microcharts.html']
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/node-signal.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'node-signal--acknowledge-message',
    kind: 'recipe',
    task: 'visuals',
    title: 'Acknowledge one message',
    description:
      'Show one temporary pass-through contour with a static reduced-motion alternative, independent hover and selection, and explicit PNG and SVG omissions.',
    search:
      'temporary outline halo acknowledgement event reduced motion pass-through picking cancel dispose export',
    test: 'node-signal.spec.ts#node-signal',
    links: ['../docs/guides/node-signal.html']
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/node-badge-actions.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'node-badge-actions--inspect-status',
    kind: 'recipe',
    task: 'visuals',
    title: 'Inspect two statuses on a node',
    description:
      'Activate independent alerts and checks on a Canvas card, filter or resize it and inspect the omitted HTML controls in PNG and SVG exports.',
    search:
      'badge status action tooltip HTML overlay Canvas keyboard pointer focus drag picking small card DPR zoom export',
    test: 'node-badge-actions.spec.ts#inspect-status'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/measured-node-cards.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'measured-node-cards--measure-and-dispose',
    kind: 'recipe',
    task: 'visuals',
    title: 'See how HTML node cards are measured',
    description:
      'Resize and virtualize real HTML service cards over Canvas, retain measured geometry across zoom, and inspect cleanup and bitmap omission.',
    search:
      'HTML node card resize observer cleanup invalidate content epoch DOM overlay viewport zoom Canvas fallback measurement ownership',
    test: 'measured-node-cards.spec.ts#measured-cards'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/store-publications.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'store-publications--replay-inventory',
    kind: 'recipe',
    task: 'data',
    title: 'Watch inventory edits update the graph',
    description:
      'Construct a public store from business records, inspect typed mutation events and comparisons, place locally loaded neighbors, and pass indexed adjacency to a layout.',
    search:
      'graph store load clear node edge events records mapper normalized keys error neighbor request placement graph comparison layouts adjacency',
    test: 'store-publications.spec.ts#store-publications'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/scaled-edge-art.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'scaled-edge-art--capture-custom-stroke',
    kind: 'recipe',
    task: 'visuals',
    title: 'Scale a custom edge for detail and export',
    description:
      'Paint and pick a custom edge with detail hysteresis, invalidate a palette from the host, and compare fallback diagnostics at a fixed SVG and PNG scale.',
    search:
      'CanvasEdgeVisual simplified SVG path line width dynamic palette invalidate fallback export raster scale level of detail hysteresis',
    test: 'scaled-edge-art.spec.ts#scaled-edge-art'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/dom-source-ownership.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'dom-source-ownership--handle-refresh',
    kind: 'recipe',
    task: 'edit',
    title: 'Refresh a graph during DOM pointer capture',
    description:
      'Retain a native node drag across a deferred data refresh and inspect focus, the overlay wheel policy, background zoom and cancelled pan.',
    search:
      'native DOM pointer ownership capture graph update defer preserve replace wheel overlay pinch focus double click zoom keyboard Escape',
    test: 'dom-source-ownership.spec.ts#DOM-input-ownership'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/group-membership-edit.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'group-membership-edit--move-one-service',
    kind: 'recipe',
    task: 'edit',
    title: 'Move one service between groups',
    description:
      'Use a native group list to move one original service, cancel a draft, and undo or redo the membership change.',
    search:
      'group membership native list keyboard move cancel focus history undo redo source identity',
    test: 'group-membership-edit.spec.ts#move-one-service'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/local-cut-paste.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'local-cut-paste--intake-to-review',
    kind: 'recipe',
    task: 'edit',
    title: 'Cut from Intake and confirm paste into Review',
    description:
      'Inspect the original and reserved IDs, cancel the cut or confirm the transfer in one graph batch.',
    search:
      'delayed cut paste confirmation source destination host local clipboard collision stale',
    test: 'local-cut-paste.spec.ts#local-cut-paste'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/subgraph-edit-history.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'subgraph-edit-history--replay-clipboard',
    kind: 'recipe',
    task: 'edit',
    title: 'Copy graph records and undo a paste transaction',
    description:
      'Serialize a clipboard, reject foreign and external data, remap the internal edge, and inspect real undo and redo publications.',
    search:
      'clipboard copy paste subgraph JSON format version offset edge ID history entry undo redo clear transaction',
    test: 'subgraph-edit-history.spec.ts#subgraph-editing'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/prepared-subgraph-placement.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'prepared-subgraph-placement--place-relay-kit',
    kind: 'recipe',
    task: 'edit',
    title: 'Place a prepared subgraph with a preview',
    description:
      'Preview a local relay kit on a grid, reject stale positions and confirm the remapped nodes and links in one undoable edit.',
    search:
      'palette prepared subgraph component drag drop snap clipboard keyboard local preview stale cancel focus undo',
    test: 'prepared-subgraph-placement.spec.ts#prepared-subgraph-placement'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/edge-split.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'edge-split--insert-node',
    kind: 'recipe',
    task: 'edit',
    title: 'Insert a node into an edge',
    description:
      'Review two directed port edges, reject or commit the proposal, and undo the split while keeping the parallel link.',
    search:
      'edge split insert node directed ports metadata proposal reject stale atomic transaction undo redo observer',
    test: 'edge-split.spec.ts#edge-split'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/group-selection.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'group-selection--assign-selection',
    kind: 'recipe',
    task: 'edit',
    title: 'Preview and assign selected nodes to a group',
    description:
      'Review multiple original node IDs, confirm one membership batch, and replay it without replacing unrelated host changes.',
    search:
      'group membership reparent nested group node multiselection preview cancel atomic undo redo reconcile keyboard',
    test: 'group-selection.spec.ts#group-selection'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/node-arrangement.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'node-arrangement--arrange-selected-nodes',
    kind: 'recipe',
    task: 'edit',
    title: 'Align and distribute selected nodes',
    description:
      'Align different-sized rectangles to a fixed anchor, space their edges evenly, and inspect a guarded commit with undo and redo.',
    search:
      'node arrangement align left top centers distribute equal gap fixed pinned world coordinates keyboard undo redo conflict canvas guide',
    test: 'node-arrangement.spec.ts#node-arrangement'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/priority-force.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'priority-force--compare-impulses',
    kind: 'recipe',
    task: 'layout',
    title: 'Compare mass and spring strength',
    description:
      'Observe a pinned anchor and compare the first movement of two spring endpoints on CPU and Worker.',
    search:
      'force layout pinned priority node mass inertia spring link strength seeded worker',
    test: 'priority-force.spec.ts#priority-force'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/selection-resize.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'selection-resize--scale-selected-rectangles',
    kind: 'recipe',
    task: 'edit',
    title: 'Scale selected rectangles from one corner',
    description:
      'Preview a proportional resize from a fixed corner and apply one undoable edit while preserving port attachments.',
    search:
      'selection frame resize uniform scale source rectangle size port keyboard pointer preview undo redo',
    test: 'selection-resize.spec.ts#selection-resize'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/team-reroot.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'team-reroot--change-team-perspective',
    kind: 'recipe',
    task: 'layout',
    title: 'Change the viewing root of a team tree',
    description:
      'Use a different team as the viewing root while retaining the selected team and original reporting arrows.',
    search:
      'tree reroot organization directed reporting links selection native controls',
    test: 'team-reroot.spec.ts#team-reroot'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/dendrogram-distance.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'dendrogram-distance--read-the-distance-cut',
    kind: 'recipe',
    task: 'layout',
    title: 'Read a dendrogram distance cut',
    description:
      'Read a fixed single-linkage fixture on a distance axis, change the cut, and inspect the original services in each group.',
    search:
      'dendrogram single linkage merge distance hierarchy cluster threshold cut group selection',
    test: 'dendrogram-distance.spec.ts#dendrogram-distance'
  })
})
const forcePreview = claim({
  id: 'force-preview--step-and-commit-worker',
  kind: 'recipe',
  task: 'layout',
  title: 'Step and commit a persistent Worker simulation',
  description:
    'Run real force ticks in a Worker, compare the presentation and canonical graph, commit or discard, and observe a bounded lost reply.',
  search:
    'worker force simulation preview commit fixed controlled nodes typed protocol message numerical convergence max ticks timeout dispose',
  test: 'force-preview.spec.ts#force-simulation'
})
for (const module of ['force-preview', 'force-preview-worker'])
  targets.push({
    relative: 'apps/storybook/src/recipes/' + module + '.ts',
    verifyTypeEvidence: true,
    story: forcePreview
  })
targets.push({
  relative: 'apps/storybook/src/recipes/linked-graph-views.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'linked-graph-views--compare-views',
    kind: 'recipe',
    task: 'explore',
    title: 'Navigate two views of the same graph',
    description:
      'Link world-space cameras and source selection independently across two differently sized views, including a filtered counterpart.',
    search:
      'compare linked graphs synchronized camera pan zoom selection stable ID filter reset responsive independent',
    test: 'linked-graph-views.spec.ts#linked-graph-views'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/utc-time-lanes.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'utc-time-lanes--explore-dependencies',
    kind: 'recipe',
    task: 'layout',
    title: 'Explore dependencies on a fixed UTC axis',
    description:
      'Position events by UTC time and lane, preserve coordinates under filtering, and inspect conflicting or unplaced dependencies.',
    search:
      'time timeline UTC lane fixed scale timestamps simultaneous missing dependency filter scroll',
    test: 'utc-time-lanes.spec.ts#utc-time-lanes'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/viewport-readout.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'viewport-readout--frame-measured-graph',
    kind: 'recipe',
    task: 'layout',
    title: 'Frame painted nodes and track camera changes',
    description:
      'Compare node and measured label extents and construct application-owned camera event records from real fits, pans and anchored zoom.',
    search:
      'viewport events fit bounds zoom anchor asymmetric padding scene extents measured label application journal',
    test: 'viewport-readout.spec.ts#viewport-readout'
  })
})
for (const [binding, filename] of [
  ['React', 'react-event-bridge.tsx'],
  ['Vue', 'vue-event-bridge.ts']
]) {
  targets.push({
    relative: 'apps/storybook/src/recipes/' + filename,
    verifyTypeEvidence: true,
    story: claim({
      id: 'binding-events--' + binding.toLowerCase() + '-events',
      kind: 'recipe',
      task: 'integration',
      title: 'Inspect graph events and host controls in ' + binding,
      description:
        'Read native node and edge events with application data, compare drag events, and update the graph through the public binding reference.',
      search:
        'binding pointer graph context menu hover click long press drag canvas selection viewport render renderer layout focus position memory',
      test: 'binding-events.spec.ts#' + binding.toLowerCase() + '-events'
    })
  })
}
targets.push({
  relative: 'apps/storybook/src/recipes/placement-queue.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'placement-queue--place-within-budget',
    kind: 'recipe',
    task: 'layout',
    title: 'Place added services within a bounded queue',
    description:
      'Measure an added worker inside a region and inspect queued layout publications, listener recovery, cancellation and resource limits.',
    search:
      'incremental layout updates queue placement limits job revision source version cancel stale observer error region measure insertion',
    test: 'placement-queue.spec.ts#placement-queue'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/host-source-bridge.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'host-source-bridge--publish-latest-source',
    kind: 'recipe',
    task: 'edit',
    title: 'Publish a source refresh through a custom input bridge',
    description:
      'Wire a native input surface to source update ownership, preserve a dragged node, inspect the compatibility scope, and reject stale or unpreparable updates.',
    search:
      'custom framework binding source graph update pointer capture released deferred publication snapshot preserve stale discard pending load focus options',
    test: 'host-source-bridge.spec.ts#host-source-bridge'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/group-node-template.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'group-node-template--inspect-group',
    kind: 'recipe',
    task: 'visuals',
    title: 'Compare grouped node templates and native bodies',
    description:
      'Paint a known group with a rounded background, reuse a node template and compare its hit area, viewport culling and native fallback.',
    search:
      'group shape node template rounded background hit test bounds culling native fallback PNG SVG',
    test: 'group-node-template.spec.ts#group-node-template'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/rendered-footprints.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'rendered-footprints--measure-canvas',
    kind: 'recipe',
    task: 'visuals',
    title: 'Measure what the graph actually draws',
    description:
      'Compare drawing and selection footprints, measured label positions and start markers, and frame the resulting extents.',
    search:
      'renderer custom drawing bounds selection rectangle label geometry placement obstacle measured metrics marker fit viewport theme',
    test: 'rendered-footprints.spec.ts#rendered-footprints'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/group-repair.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'group-repair--repair-measured-group',
    kind: 'recipe',
    task: 'layout',
    title: 'Repair a measured group without moving its fixed card',
    description:
      'Open a measured group, cancel queued layout, grow a fixed body and inspect route-only repair and source provenance.',
    search:
      'bounded group layout reopen preserved release pins cancel job repair measurements route artifact label provenance source group collapsed',
    test: 'group-repair.spec.ts#group-repair'
  })
})
const packedGroups = claim({
  id: 'packed-groups--compare-inventory',
  kind: 'recipe',
  task: 'layout',
  title: 'Compare inventory sizes inside nested groups',
  description:
    'Compare weighted circle areas in the same nested inventory as the grouped topology. Drill into a group and return to the original graph.',
  search:
    'circle packing nested groups inventory hierarchy weighted area keyboard drilldown reset topology empty groups',
  test: 'packed-groups.spec.ts#packed-groups'
})
for (const filename of ['packed-groups', 'packed-group-layout'])
  targets.push({
    relative: 'apps/storybook/src/recipes/' + filename + '.ts',
    story: packedGroups
  })
targets.push({
  relative: 'apps/storybook/src/recipes/lazy-group-loading.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'lazy-group-loading--load-on-demand',
    kind: 'recipe',
    task: 'layout',
    title: 'Load a group without moving its neighbors',
    description:
      'Lazy-load group members with retry and cancellation, then place them locally while preserving the camera and nearby services.',
    search:
      'lazy group async delayed fetch host neighbor loader spinner empty error retry abort collapse remove stale response local placement keyboard focus camera',
    test: 'lazy-group-loading.spec.ts#lazy-group-loading'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/shared-corridors.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'shared-corridors--pick-bundled-traffic',
    kind: 'recipe',
    task: 'visuals',
    title: 'Find the links inside an edge bundle',
    description:
      'Trace the painted trunk to its directed source links and compare qualified routes against node and minimum-member limits.',
    search:
      'edge bundling corridor shared routing picking direction source references minimum length node budget fallback individual',
    test: 'shared-corridors.spec.ts#shared-corridors'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/revision-playback.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'revision-playback--play-revisions',
    kind: 'recipe',
    task: 'explore',
    title: 'Play graph revisions without losing context',
    description:
      'Step through four revisions on one graph and inspect stable IDs, remembered coordinates, selection and camera.',
    search:
      'revision playback comparison reconcile sequence topology motion pause reset versions position memory',
    test: 'revision-playback.spec.ts#revision-playback'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/density-contours.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'density-contours--compare-hotspots',
    kind: 'recipe',
    task: 'scale',
    title: 'Compare density contours and cells',
    description:
      'Trace two spatial hotspots at named thresholds, compare the original density grid, and inspect the underlying graph.',
    search: 'density contour isoline hotspot grid threshold dashed solid',
    test: 'density-contours.spec.ts#density-contours'
  })
})
const typeEvidence = connectPublicReferences(sourceInventory, targets)
const canonicalEvidence = new Map()
for (const row of sourceInventory.symbols) {
  const proof = typeEvidence.get(row.id)
  if (row.canonical && proof && !canonicalEvidence.has(row.canonical))
    canonicalEvidence.set(row.canonical, { id: row.id, proof })
}
const storiesById = new Map(stories.map((story) => [story.id, story]))
for (const row of sourceInventory.symbols) {
  const matching = canonicalEvidence.get(row.canonical)
  if (!matching || typeEvidence.has(row.id)) continue
  const { id, proof } = matching
  const target = storiesById.get(proof.story)
  if (!target.references.includes(row.id)) {
    target.references = [...target.references, row.id].sort()
    target.search += ' ' + row.id
  }
  typeEvidence.set(row.id, { ...proof, mode: 'type', through: id })
}
const references = new Map()
for (const story of stories)
  for (const ref of story.references ?? []) {
    if (!references.has(ref)) references.set(ref, [])
    references.get(ref).push(story.id)
  }
const { rows: typeValues, source: typeChecks } = publicTypeValues(
  sourceInventory,
  readJson(path.join(configuration, 'type-values.json'))
)
write('public-type-values.ts', typeChecks)
const map = {
  version: 1,
  revision,
  packages: sourceInventory.packages,
  entries: sourceInventory.entries,
  contracts: sourceInventory.symbols.map(
    ({ id, entry, kind, category, signature, canonical }) => ({
      id,
      entry,
      kind,
      category: category ?? kind,
      canonical,
      signature,
      stories: references.get(id) ?? [],
      evidence: typeEvidence.get(id),
      typeValues: typeValues.get(id)
    })
  ),
  features: sourceInventory.features.map((id) => ({
    id,
    story: demos.get(features[id]) ?? null
  })),
  demos: sourceInventory.demos.map(({ id }) => ({ id, story: demos.get(id) })),
  standaloneDemos: sourceInventory.standaloneDemos.map(
    ({ id, previewPath, sourcePath }) => ({
      id,
      previewPath,
      sourcePath,
      story: demos.get(id)
    })
  ),
  stories
}
write('coverage.json', JSON.stringify(map, null, 2) + '\n')
write(
  'index-data.json',
  JSON.stringify({
    playgrounds: stories
      .filter(({ kind }) => kind === 'recipe')
      .map(({ id, title, description, search }) => ({
        id,
        title,
        description,
        search: [search, playgroundTitleAliases[id]].filter(Boolean).join(' ')
      })),
    groups: discoveryTasks.map(({ id: task, name, summary, examples }) => ({
      task,
      name,
      summary,
      stories: examples.map(([demo]) => {
        const { id, title, description, search } = stories.find(
          (story) => story.id === demos.get(demo)
        )
        return { id, title, description, search }
      })
    }))
  }) + '\n'
)

const missing = map.contracts.filter((contract) => !covered(contract))
log(
  'Storybook inventory at ' +
    revision.slice(0, 12) +
    ': ' +
    map.packages.length +
    ' packages, ' +
    map.entries.length +
    ' entry points, ' +
    map.contracts.length +
    ' contract rows, ' +
    map.features.length +
    ' feature tags, ' +
    map.demos.length +
    ' demo links, ' +
    stories.length +
    ' scenarios; ' +
    missing.length +
    ' API contracts still lack evidence.'
)
