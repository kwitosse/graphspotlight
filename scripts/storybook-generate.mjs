import { log } from 'node:console'
import assert from 'node:assert/strict'
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { execFileSync } from 'node:child_process'
import { catalog, inventory, readJson, root } from './storybook-inventory.mjs'
import { exportName, readCases } from './storybook-contract-cases.mjs'

import { connectPublicReferences } from './storybook-references.mjs'
import { publicTypeValues } from './storybook-type-values.mjs'
import { covered, packCoverage } from './storybook-coverage.mjs'
import {
  counterparts,
  smallDemoQueries,
  taskByDemo,
  tasks as discoveryTasks,
  unlistedDemos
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
        // Keep generated contract checks addressable without listing them all.
        (meta.tags ? ', tags: ' + literal(meta.tags) : '') +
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
  'angular-building-blocks',
  'angular-node-cards',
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
  'vue-basic',
  'vue-building-blocks',
  'vue-node-cards'
])
const demoSource = [
  ...sourceInventory.demos.map((demo) => ({
    ...demo,
    task: demoTasks[demo.task] ?? 'integration'
  })),
  ...sourceInventory.standaloneDemos
]
const demoDefinitions = new Map()
function counterpartOf(id) {
  const pair = counterparts.get(id)
  if (!pair) return undefined
  const { task } = demoSource.find((demo) => demo.id === pair.demo)
  return { label: pair.label, storyId: task + '-demos--' + pair.demo }
}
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
  new Set(demoSource.map(({ title }) => title)).size,
  demoSource.length,
  'Demo titles must distinguish sibling examples'
)
for (const demo of demoSource) {
  const discovery = taskByDemo.get(demo.id)
  assert.ok(discovery, 'Missing discovery task for ' + demo.id)
  const { title, description } = demo
  const { prompt, aliases: searchAliases } = demoCopy[demo.id]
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
  const svelteSource = {
    'svelte-basic': 'examples/svelte/basic/src/demo-bindings.ts',
    'svelte-building-blocks': 'examples/svelte/building-blocks/src/graphs.ts',
    'svelte-node-cards': 'examples/svelte/node-cards/src/tables.ts'
  }[demo.id]
  if (svelteSource) {
    const relative = svelteSource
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
    smallQuery: smallDemoQueries.get(demo.id),
    counterpart: counterpartOf(demo.id)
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
        (unlistedDemos.has(demo.id) ? ", tags: ['!dev']" : '') +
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
    id: 'contract-' + name,
    tags: ['!dev']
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
    'Validate graph JSON',
    'Check a graph file, see what is wrong with it and save a clean version.',
    'graph-json',
    'JSON validation data input serialization duplicate IDs'
  ],
  [
    'browser-worker-layout',
    'layout',
    'Compare worker and main-thread layouts',
    'Run the same layout in a worker and on the main thread and compare the result.',
    'worker-layout',
    'worker cancellation force layout seed'
  ],
  [
    'web-gl-fallback',
    'scale',
    'Use WebGL with a Canvas fallback',
    'See which renderer is active and what happens when WebGL is not available.',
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
    title: 'Search with typos',
    description:
      'Find nodes and connections by name even when the search term has a typo.',
    search:
      'search fuzzy typo keyboard label exact parallel edges identity graph items despite',
    test: 'fuzzy-search.spec.ts#fuzzy-search'
  })
})

const spatial = claim({
  id: 'spatial-react--controlled-selection',
  kind: 'recipe',
  task: 'layout',
  title: 'Select nodes in a 3D view with React',
  description: 'Keep the selection of a 3D graph in React state.',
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
    title: 'Print a graph across two sheets',
    description:
      'Split a large graph over two pages and mark where each connection continues.',
    search:
      'print paper PDF pages fixed scale continuation edge ID viewport tiling follow printed',
    test: 'two-sheet-print.spec.ts#two-sheet-print'
  })
})
const headless = claim({
  id: 'headless-export--validate-before-launching',
  kind: 'recipe',
  task: 'integration',
  title: 'Check a Node.js export before running it',
  description:
    'See how the Node.js exporter reports invalid graph data and a cancelled run.',
  search:
    'node chromium export validation limits abort offline PDF SVG PNG validate request launch',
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
      'Export selected nodes to image, vector and print files without opening a browser window.',
    search:
      'node export headless chromium image png svg pdf paper metadata phases offline',
    test: 'storybook:consumer:check#headless-formats'
  })
})
const automaticPlacement = claim({
  id: 'automatic-placement--nodes-without-positions',
  kind: 'recipe',
  task: 'start',
  title: 'Arrange nodes without positions',
  description:
    'Let the component place nodes that have no positions, or choose a layout.',
  search:
    'automatic layout initial placement missing position overlap stacked single node measureNodes startInitialLayout null',
  test: 'automatic-placement.spec.ts'
})
targets.push({
  relative: 'apps/storybook/src/recipes/automatic-placement.tsx',
  verifyTypeEvidence: true,
  story: automaticPlacement
})
targets.push({
  relative: 'apps/storybook/src/recipes/initial-layout.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'automatic-placement--start-initial-layout',
    kind: 'recipe',
    task: 'start',
    title: 'Arrange nodes in plain TypeScript',
    description: 'Place nodes that have no positions without a UI framework.',
    search: 'startInitialLayout vanilla engine automatic force layout stacked',
    test: 'automatic-placement.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/own-positions.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'automatic-placement--own-positions',
    kind: 'recipe',
    task: 'start',
    title: 'Show nodes with saved positions',
    description:
      'Bring a graph with its own positions into view when it is first shown.',
    search:
      'saved own positions layout null fitToViewOnLayout frameInitialGraph blank empty off screen first view camera',
    test: 'automatic-placement.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/first-view.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'automatic-placement--frame-initial-graph',
    kind: 'recipe',
    task: 'start',
    title: 'Show saved positions in plain TypeScript',
    description: 'Bring saved positions into view without a UI framework.',
    search:
      'frameInitialGraph vanilla engine saved positions first view camera pending late data',
    test: 'automatic-placement.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/follow-new-nodes.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'follow-new-nodes--follow-live-data',
    kind: 'recipe',
    task: 'start',
    title: 'Follow live data',
    description:
      'Move the camera along with new nodes until a person looks elsewhere.',
    search:
      'followNewNodes live streaming data new nodes camera follow auto scroll pan fitToView nodeIds onViewportChange source user',
    test: 'follow-new-nodes.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/follow-in-typescript.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'follow-new-nodes--follow-in-type-script',
    kind: 'recipe',
    task: 'start',
    title: 'Follow live data in plain TypeScript',
    description: 'Keep added nodes in view without a UI framework.',
    search:
      'createNewNodeFollower vanilla engine live streaming new nodes camera follow pause resume getFitViewport nodeIds',
    test: 'follow-new-nodes.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/layer-bounds.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'layer-bounds--keep-a-drawing-in-view',
    kind: 'recipe',
    task: 'visuals',
    title: 'Keep your own drawing in view',
    description: 'Fit and export a graph with a layer larger than its nodes.',
    search:
      'canvas layer bounds area region background fitToView rendered export cut off margin getLayerBounds',
    test: 'layer-bounds.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/force-spacing.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'automatic-placement--force-spacing',
    kind: 'recipe',
    task: 'start',
    title: 'Leave room for labels in a force layout',
    description: 'Keep the nodes of a small graph far enough apart to read.',
    search:
      'createForceLayout spacing labels compact ForceLayoutSpacing small graph overlap distance',
    test: 'automatic-placement.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/react-graph-companion.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'graph-companion--add-list-in-react',
    kind: 'recipe',
    task: 'explore',
    title: 'Add an accessible list in React',
    description:
      'Give keyboard and screen reader users a searchable list next to the graph.',
    search:
      'GraphCompanion React accessibility keyboard screen reader list search selection',
    test: 'automatic-placement.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/slim-graph.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'slim-graph--use-slim-graph',
    kind: 'recipe',
    task: 'start',
    title: 'Ship a smaller graph',
    description:
      'Draw a graph without the code for export, animation and crossing jumps.',
    search:
      'SlimGraph SlimCanvasGraphRenderer bundle size smaller download tree shaking performance',
    test: 'slim-graph.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/graph-controls.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--controls-and-minimap',
    kind: 'recipe',
    task: 'start',
    title: 'Add zoom buttons and a minimap',
    description:
      'Place zoom buttons, an overview and your own content inside a React graph.',
    search:
      'GraphControls GraphMinimap GraphPanel useGraphView React minimap zoom buttons controls fit view overlay React Flow Controls MiniMap Panel',
    test: 'react-building-blocks.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/graph-explore.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--explore',
    kind: 'recipe',
    task: 'explore',
    title: 'Search, filter and inspect',
    description:
      'Find a node, hide what does not matter, read its details and open a menu.',
    search:
      'GraphSearch GraphFilter GraphDetails GraphContextMenu React search box find node filter panel facets checkboxes sidebar inspector properties right click context menu',
    test: 'graph-explore.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/context-menu.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--context-menu',
    kind: 'recipe',
    task: 'explore',
    title: 'Build a rich context menu',
    description:
      'Add icons, submenus, shortcuts, check marks, entries that load later and your own content to the menu of a node.',
    search:
      'GraphContextMenu GraphMenuItem GraphSubmenu GraphContextMenuRef right click context menu icon submenu nested shortcut hotkey keyboard checked checkbox danger delete async loading custom content color swatches more button long press',
    test: 'context-menu.spec.ts'
  })
})
for (const [file, id, title, description, search] of [
  [
    'graph-toolbar.tsx',
    'toolbar',
    'Show a toolbar at the selection',
    'Offer buttons right at a node, an edge or everything that is selected.',
    'GraphToolbar GraphToolbarProps React floating toolbar node toolbar selection toolbar edge toolbar quick actions action bar buttons multi select several nodes nodeIds edgeIds side icon shortcut NodeToolbar React Flow'
  ],
  [
    'engine-toolbar.ts',
    'toolbar-without-react',
    'Toolbar without React',
    'Attach a toolbar to the selection with an icon and text of your own.',
    'attachGraphToolbar GraphToolbarOptions GraphToolbarHandle vanilla JavaScript floating toolbar at node selection buttons actions'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'graph-toolbar.spec.ts'
    })
  })
targets.push({
  relative: 'apps/storybook/src/recipes/shared-values.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--shared-values',
    kind: 'recipe',
    task: 'explore',
    title: 'Show shared values as nodes',
    description:
      'Turn an address or phone number that several nodes share into a node, merge it back, or connect the nodes directly.',
    search:
      'connectSharedValues mergeNeighbors bridgeHiddenNodes viewProjection React shared value property attribute node generation link analysis address phone merge neighbors into data bridge hidden nodes',
    test: 'shared-values.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/engine-shared-values.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--shared-values-without-react',
    kind: 'recipe',
    task: 'explore',
    title: 'Show shared values without React',
    description:
      'Turn ingredients that several dishes need into nodes, size them by use, and merge them back.',
    search:
      'connectSharedValues mergeNeighbors sharedValueNodeId getSharedValue bridgeHiddenNodes setViewProjection engine vanilla JavaScript without framework shared value property attribute node generation link analysis address phone merge neighbors into data bridge hidden nodes',
    test: 'shared-values.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/graph-neighborhood.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--neighborhood',
    kind: 'recipe',
    task: 'explore',
    title: 'Focus on the neighborhood of a node',
    description:
      'Show what is within a few steps of a node, upstream or downstream.',
    search:
      'GraphNeighborhood React neighborhood neighbors focus node steps hops depth upstream downstream ancestors descendants lineage impact hide fade',
    test: 'graph-neighborhood.spec.ts'
  })
})
for (const [file, id, title, description, search] of [
  [
    'filter-range.tsx',
    'filter-range',
    'Filter by amount or date',
    'Keep the items between two values, and hide or fade the rest.',
    'GraphFilter range React number slider histogram amount date from to minimum maximum handles defaultRanges onRangesChange fade hideUnconnected orphans large graph'
  ],
  [
    'hide-nodes.tsx',
    'hide-nodes',
    'Hide nodes or show only a selection',
    'Hide what is in the way, keep what matters, and undo each step.',
    'GraphHiddenNote getHideMenuItems hideItems showOnlyItems showAllItems undoHide setHiddenItems React hide keep only selection isolate remove clean up undo large graph'
  ],
  [
    'style-picker.tsx',
    'style-picker',
    'Color and size by data',
    'Let people choose what colors and sizes show, each with its legend.',
    'GraphStylePicker React color by size by degree connections gradient categories legend field menu appearance encode partition ranking'
  ],
  [
    'engine-narrow-down.ts',
    'narrow-down-without-react',
    'Filter, hide and color without React',
    'Attach the range filter, the note and the style menus to an engine.',
    'attachGraphHiddenNote attachGraphStylePicker attachGraphFilter range engine vanilla JavaScript without framework hide color by size by'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'narrow-down.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'group-picker.tsx',
    'group-picker',
    'Group by data or selection',
    'Let people group nodes by a field or by what they selected, name groups and take them apart.',
    'GraphGroupPicker getGroupMenuItems React group by field property attribute nested groups group selection ungroup rename combo cluster open all close all undo'
  ],
  [
    'engine-group-picker.ts',
    'group-picker-without-react',
    'Group by data without React',
    'Attach the group menu to an engine.',
    'attachGraphGroupPicker getGroupMenuItems vanilla JavaScript without framework group by field selection ungroup saved view'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'group-picker.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'merged-edges.tsx',
    'merged-edges',
    'Many edges as one line',
    'Draw all edges between the same two nodes as one line, open it again and select everything alike.',
    'GraphMergedEdges getMergeMenuItems getSelectMenuItems getDownloadMenuItems React merge aggregate bundle combine parallel multiple edges links same nodes count sum width weight multigraph select similar same type value property neighbors invert selection all'
  ],
  [
    'engine-merged-edges.ts',
    'merged-edges-without-react',
    'Many edges as one line without React',
    'Attach merged edges and the entries that select alike to an engine.',
    'attachGraphMergedEdges getMergeMenuItems getSelectMenuItems getDownloadMenuItems vanilla JavaScript without framework aggregate parallel edges select similar'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'merged-edges.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'graph-table.tsx',
    'table',
    'Show a table next to the graph',
    'Sort, compare and copy the nodes and edges in a table that shares filters and selection with the graph.',
    'GraphTable React table grid data grid spreadsheet rows columns sort order compare copy CSV export Excel select virtual scroll keyboard next to graph'
  ],
  [
    'engine-table.ts',
    'table-without-react',
    'A table without React',
    'Attach the table of nodes and edges to an engine.',
    'attachGraphTable vanilla JavaScript without framework table grid rows columns sort CSV'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'graph-table.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'event-timeline.tsx',
    'event-timeline',
    'Show events next to the graph',
    'See when edges happen in a timeline that shares colors, filters and selection with the graph.',
    'GraphEventTimeline React event timeline events over time dates chart rows zoom transactions calls logs investigation Gantt swimlane pin group next to graph'
  ],
  [
    'engine-event-timeline.ts',
    'event-timeline-without-react',
    'An event timeline without React',
    'Attach the timeline of events to an engine, with bars for events that last.',
    'attachGraphEventTimeline vanilla JavaScript without framework event timeline duration bars Gantt'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'event-timeline.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'graph-expand.tsx',
    'open-neighbors',
    'Open the neighbors of a node',
    'Load the neighbors of a node with a button or a double click, in parts, and close them again.',
    'GraphExpand React expand collapse neighbors load on demand lazy fetch drill down grow graph database Neo4j double click plus button paging load more retry getExpandMenuItems'
  ],
  [
    'engine-expand.ts',
    'open-neighbors-without-react',
    'Open neighbors without React',
    'Attach buttons and a double click that load neighbors to an engine.',
    'attachGraphExpand getExpandMenuItems vanilla JavaScript without framework expand collapse neighbors load on demand'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'graph-expand.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'saved-views.tsx',
    'saved-views',
    'Save views and open them again',
    'Give a view a name and come back to its groups, filters, places and camera with one press.',
    'GraphSavedViews React saved named views scenes bookmarks snapshots perspectives store restore share link localStorage camera filter groups positions'
  ],
  [
    'engine-saved-views.ts',
    'saved-views-without-react',
    'Saved views without React',
    'Attach the list of views to an engine, and publish views that visitors can only open.',
    'attachGraphSavedViews vanilla JavaScript without framework saved named views scenes bookmarks tour read only'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'saved-views.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'layout-picker.tsx',
    'layout-picker',
    'Let people choose the layout',
    'Arrange the graph from top to bottom, in rings or in circles with one press, and go back.',
    'GraphLayoutPicker React layout chooser switcher select menu arrange rearrange hierarchy tree layers radial rings circle organic force direction top down left right animate undo original localStorage'
  ],
  [
    'engine-layout-picker.ts',
    'layout-picker-without-react',
    'Choose the layout without React',
    'Attach the list of layouts to an engine, and decide which ones are in it.',
    'attachGraphLayoutPicker vanilla JavaScript without framework layout chooser switcher circle rings hierarchy'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'layout',
      title,
      description,
      search,
      test: 'layout-picker.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'graph-notes.tsx',
    'notes',
    'Keep track of many notes',
    'Give notes a type and a state, shrink them to numbers, and filter, sort and find them in a list.',
    'GraphNotes React notes annotations comments type state open done resolved author filter sort badge number list review todo sticky note'
  ],
  [
    'engine-notes.ts',
    'notes-without-react',
    'Notes without React',
    'Attach the list of notes to an engine, together with the drawing tools.',
    'attachGraphNotes vanilla JavaScript without framework notes annotations comments drawing list'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'graph-notes.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'graph-changes.tsx',
    'changes',
    'Show what changed between two versions',
    'See new, removed and changed nodes and edges, go through them and switch between before and after.',
    'GraphChanges React compare two versions diff difference before after added removed changed revision history release old new values'
  ],
  [
    'engine-changes.ts',
    'changes-without-react',
    'Changes without React',
    'Attach the comparison of two versions to an engine.',
    'attachGraphChanges vanilla JavaScript without framework compare versions diff before after'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'graph-changes.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'graph-analysis.tsx',
    'analysis',
    'Ask questions about the graph',
    'Let people choose a question in plain words, such as who connects the others, and show the answer in the graph.',
    'GraphAnalysis React graph analysis panel centrality betweenness PageRank communities clusters components bridges k-core influencers bottleneck single point of failure top 10 explain estimate'
  ],
  [
    'engine-analysis.ts',
    'analysis-without-react',
    'Questions without React',
    'Attach the menu of questions to an engine, with your own questions and a way to stop a slow one.',
    'attachGraphAnalysis vanilla JavaScript without framework analysis panel centrality cancel long running worker'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'graph-analysis.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'graph-pattern.tsx',
    'find-pattern',
    'Find more places like this',
    'Select a few nodes and find all places with the same structure, or search for rings, stars and chains.',
    'GraphPatternFinder findPatternInSlices React pattern motif subgraph matching isomorphism similar structure query by example triangle star ring cycle chain fraud money laundering'
  ],
  [
    'engine-pattern.ts',
    'find-pattern-without-react',
    'Find patterns without React',
    'Search for a small graph with conditions in code, and attach the pattern finder to an engine.',
    'attachGraphPatternFinder findPattern createPatternSearch vanilla JavaScript without framework pattern motif subgraph matching where absent edge'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'graph-pattern.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'find-path.tsx',
    'find-path',
    'Find the path between two nodes',
    'Choose two nodes, see how they are connected and go through the alternatives.',
    'GraphPathFinder React shortest path route between two nodes start end source target alternatives weight cost direction max steps no path closed group'
  ],
  [
    'exploration-history.tsx',
    'exploration-history',
    'Go back while exploring',
    'Step back and forward through groups, filters, focus, selection and camera.',
    'GraphHistory React back forward undo redo exploration steps breadcrumbs navigation history filter groups focus selection camera saved view keyboard'
  ],
  [
    'describe-graph.tsx',
    'describe-graph',
    'Describe the graph in words',
    'Give screen readers a short text about the graph, or show it to everyone.',
    'GraphDescription React description summary text alternative accessibility screen reader aria-describedby alt text caption WCAG translate'
  ],
  [
    'engine-paths-and-history.ts',
    'paths-and-history-without-react',
    'Paths, history and description without React',
    'Attach the path finder, the history and the description to an engine.',
    'attachGraphPathFinder attachGraphHistory attachGraphDescription vanilla JavaScript without framework path back forward text alternative'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'paths-and-history.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'graph-popover.tsx',
    'popover',
    'Show a popover at a node',
    'Keep your own content next to a node or edge while the graph moves.',
    'GraphPopover React popover popup callout bubble card overlay at node edge anchor follow nodeId edgeId side header onClose tour floating tippy popper'
  ],
  [
    'graph-loading.tsx',
    'loading',
    'Show that a large graph is on its way',
    'Show an indicator while the first layout runs.',
    'GraphLoading React loading spinner progress indicator busy first layout wait large graph empty blank delayMs cancelAfterMs cancel stop slow layout button'
  ],
  [
    'engine-popover.ts',
    'popover-without-react',
    'Popover without React',
    'Attach a popover and an indicator, and place your own element next to a node.',
    'attachGraphPopover attachGraphLoading getItemPlace vanilla JavaScript popover loading position of a node on screen label bounds overlay'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'graph-popover.spec.ts'
    })
  })
for (const [file, id, title, description, search] of [
  [
    'edge-content.tsx',
    'edge-content',
    'Put buttons and fields on edges',
    'Your own components on the lines, for example a button that inserts a step.',
    'GraphEdgeContent React custom edge own component HTML on edge label button on edge delete insert node select input badge EdgeLabelRenderer edgeTypes BaseEdge renderEdge at when fixedSize keepLabel minZoom hover'
  ],
  [
    'edge-line.tsx',
    'edge-line',
    'Draw your own edges',
    'Your own SVG components as edges, with HTML on them.',
    'GraphEdgeLine React custom edge type edgeTypes BaseEdge getBezierPath own component SVG path HTML draw line railway wave animated edge sourcePoint targetPoint middlePoint'
  ],
  [
    'arrowheads.tsx',
    'arrowheads',
    'Choose arrowheads',
    "Crow's feet, UML relations and shapes of your own at the ends of edges.",
    "arrowhead marker startMarker endMarker crow's foot ER diagram UML class diagram inheritance aggregation composition hollow open arrow custom shape points"
  ],
  [
    'engine-edge-content.ts',
    'edge-content-without-react',
    'Own edges without React',
    'Draw the lines yourself and attach your own elements to them.',
    'attachGraphEdgeLine attachGraphEdgeContent vanilla JavaScript WebGL custom edge HTML on edge button label render update'
  ]
])
  targets.push({
    relative: `apps/storybook/src/recipes/${file}`,
    verifyTypeEvidence: true,
    story: claim({
      id: `react-building-blocks--${id}`,
      kind: 'recipe',
      task: 'explore',
      title,
      description,
      search,
      test: 'edge-content.spec.ts'
    })
  })
targets.push({
  relative: 'apps/storybook/src/recipes/graph-pins.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--pins',
    kind: 'recipe',
    task: 'layout',
    title: 'Pin nodes and make room for new ones',
    description:
      'Keep the places that people choose, and move others aside for new nodes.',
    search:
      'pinnedNodeIds pinOnDrag onPinnedNodesChange makeRoom React pin unpin lock fix fixed sticky node position drag marker theme pin live data insert room findLayoutRuleConflicts LayoutPins hierarchical contradiction',
    test: 'graph-pins.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/growing-cards.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--growing-cards',
    kind: 'recipe',
    task: 'layout',
    title: 'Make room for open cards',
    description:
      'Move the other cards aside while one is open, and back when it closes.',
    search:
      'makeRoom renderNode card grow expand collapse open close details accordion resize overlap cover push neighbors aside React',
    test: 'growing-cards.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/automatic-look.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--automatic-look',
    kind: 'recipe',
    task: 'style',
    title: 'Color nodes by their type',
    description:
      'Get colors by type and larger hubs without any style, and set the color and size of a single node.',
    search:
      'type color size node degree links hub legend category kind automatic default style without configuration graphUpdatePolicy auto keep view zoom resize container React',
    test: 'automatic-look.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/graph-overview.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--graph-overview',
    kind: 'recipe',
    task: 'explore',
    title: 'Open a large graph in groups',
    description:
      'Start with a few colored groups instead of thousands of nodes, on a light or a dark page.',
    search:
      'overview GraphOverviewOptions groupBy large graph thousands nodes hairball automatic groups cluster collapse expand dark mode page background color-scheme Tailwind shadcn React',
    test: 'graph-overview.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/engine-overview.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--overview-without-react',
    kind: 'recipe',
    task: 'explore',
    title: 'Open a large graph in groups without React',
    description:
      'Let the engine find the groups of a large graph and switch them on and off.',
    search:
      'overview setOverview GraphOverviewOptions createGraphStructure startInitialLayout large graph groups vanilla JavaScript engine',
    test: 'graph-overview.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/engine-pins.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--pins-without-react',
    kind: 'recipe',
    task: 'layout',
    title: 'Pin nodes without React',
    description:
      'Pin through the engine, read pins in your own layout and save them with the view.',
    search:
      'pinNodes unpinNodes isNodePinned setPinnedNodeIds pinOnDrag fixedNodes fixedNodeIds makeRoom pins:changed saved view vanilla JavaScript custom layout',
    test: 'graph-pins.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/graph-reroute.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--reroute-on-drag',
    kind: 'recipe',
    task: 'layout',
    title: 'Route edges again after a drag',
    description:
      'Lead edges around the other nodes again when someone has moved a node.',
    search:
      'rerouteOnDrag setRerouteOnDrag React edge routing reroute drag move node obstacle avoid nodes bends right angles orthogonal undo createEditHistory',
    test: 'graph-reroute.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/outside-names.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--names-outside',
    kind: 'recipe',
    task: 'visuals',
    title: 'Place names around a circle',
    description:
      'Turn the names of a circle, rings or a dendrogram away from the middle.',
    search:
      "placement 'outside' outward label name rotate radial circular circle ring dendrogram ray leaf labels React text around",
    test: 'outside-names.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/custom-explore.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--customize-explore',
    kind: 'recipe',
    task: 'explore',
    title: 'Adapt search, filter and details',
    description:
      'Translate the texts, show your own details and keep the filter in your state.',
    search:
      'GraphSearch GraphFilter GraphDetails labels translation searchText facets formatValue defaultHidden onHiddenChange onItemChange static position edges',
    test: 'graph-explore.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/engine-explore.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--explore-without-react',
    kind: 'recipe',
    task: 'explore',
    title: 'Search and inspect without React',
    description:
      'Attach search, filter, details and a menu to elements of your page.',
    search:
      'attachGraphSearch attachGraphFilter attachGraphDetails attachGraphContextMenu vanilla JavaScript search filter details context menu',
    test: 'graph-explore.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/graph-groups.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--groups',
    kind: 'recipe',
    task: 'explore',
    title: 'Group nodes in React',
    description: 'Draw named boxes around nodes and close them into one node.',
    search:
      'React groups prop parentId subflow compound nodes collapse expand cluster box onCollapsedGroupsChange',
    test: 'react-building-blocks.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/growing-group.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--growing-group',
    kind: 'recipe',
    task: 'data',
    title: 'Add nodes beside a group',
    description:
      'Add services inside and outside a group while everything else stays in place, and show every label.',
    search:
      'React preserve positions live data new nodes groups box minimap labels mode all always show every label',
    test: 'react-building-blocks.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/layered-groups.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--layered-groups',
    kind: 'recipe',
    task: 'layout',
    title: 'Arrange groups in reading order',
    description:
      'Combine groups with the hierarchical layout, without overlapping boxes.',
    search:
      'createHierarchicalLayout groups swimlanes lanes bands teams process dagre compound cluster subgraph overlap boxes nested',
    test: 'react-building-blocks.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/collapsible-tree.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--collapsible-tree',
    kind: 'recipe',
    task: 'explore',
    title: 'Open and close a tree',
    description: 'Hide the branches of a tree and arrange the rest again.',
    search:
      'React collapsible tree org chart hierarchy expand collapse branch children mind map collapsedNodeIds',
    test: 'react-building-blocks.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/custom-controls.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--customize-controls',
    kind: 'recipe',
    task: 'start',
    title: 'Adapt the controls and the minimap',
    description:
      'Translate the controls, add your own button or place the minimap next to the graph.',
    search:
      'GraphControls labels translation orientation GraphPanel useGraphView GraphMinimap size appearance outside view',
    test: 'react-building-blocks.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/move-without-dragging.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--move-without-dragging',
    kind: 'recipe',
    task: 'explore',
    title: 'Move nodes without dragging',
    description:
      'Press a button and click the new place, for people who cannot drag.',
    search:
      'GraphControls showMove accessibility WCAG 2.5.7 dragging single pointer click to place keyboard arrow keys groupDescription screen reader',
    test: 'react-building-blocks.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/controlled-tree.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--own-buttons',
    kind: 'recipe',
    task: 'explore',
    title: 'Open and close from your own app',
    description:
      'Keep closed branches and groups in React state and change them from your own controls.',
    search:
      'React controlled collapsedNodeIds onCollapsedNodesChange collapseControls groupBackground groupId incoming edges view filters',
    test: 'react-building-blocks.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/collapse-layers.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--without-react',
    kind: 'recipe',
    task: 'explore',
    title: 'Open and close without React',
    description:
      'Add buttons for groups and tree branches to an engine and handle the clicks.',
    search:
      'createGroupControlLayer createTreeControlLayer createTreeCollapseFilter getTreeBranches compact minimap vanilla JavaScript collapse expand',
    test: 'react-building-blocks.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/graph-timeline.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--timeline',
    kind: 'recipe',
    task: 'explore',
    title: 'Play how a graph changed',
    description:
      'See which nodes and edges existed in each year, with a slider and a play button.',
    search:
      'GraphTimeline nodeTime React time slider temporal dynamic graph history over time evolution animation years play',
    test: 'graph-timeline.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/timeline-span.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--timeline-span',
    kind: 'recipe',
    task: 'explore',
    title: 'Select a time range and compare',
    description:
      'Drag two handles to show a period, and compare the selected node with everything else.',
    search:
      'GraphTimeline selectSpan defaultSpan compareSelection onSpanChange time range period window brush histogram events two handles',
    test: 'graph-timeline.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/engine-span.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--timeline-span-without-react',
    kind: 'recipe',
    task: 'explore',
    title: 'Select a time range without React',
    description:
      'Attach a timeline with two handles to an element of your page.',
    search:
      'attachGraphTimeline selectSpan getSpan setSpan vanilla JavaScript time range period',
    test: 'graph-timeline.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/live-timeline.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--live-timeline',
    kind: 'recipe',
    task: 'explore',
    title: 'Follow live events on a timeline',
    description:
      'Give only the edges a time and let new ones arrive while the timeline follows.',
    search:
      'GraphTimeline edgeTime React live streaming real time events messages log replay',
    test: 'graph-timeline.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/custom-timeline.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--customize-timeline',
    kind: 'recipe',
    task: 'explore',
    title: 'Adapt the timeline',
    description:
      'Translate the timeline, choose range and step, and control it with your own buttons.',
    search:
      'GraphTimeline GraphTimelineRef labels translation formatTime range step weeks dates several spans outside view play pause',
    test: 'graph-timeline.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/engine-timeline.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--timeline-without-react',
    kind: 'recipe',
    task: 'explore',
    title: 'Add a timeline without React',
    description:
      'Attach the timeline to an element of your page and control it from code.',
    search:
      'attachGraphTimeline GraphTimelineHandle vanilla JavaScript time slider play pause update',
    test: 'graph-timeline.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/graph-legend.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--legend',
    kind: 'recipe',
    task: 'explore',
    title: 'Explain colors, sizes and lines',
    description:
      'Add a legend from your style scales that highlights and hides what it explains.',
    search:
      'GraphLegend React legend key color size edge style scale categories filter highlight hide show toggle',
    test: 'graph-legend.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/engine-legend.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-building-blocks--legend-without-react',
    kind: 'recipe',
    task: 'explore',
    title: 'Add a legend without React',
    description:
      'Attach the legend to an element of your page and use your own colors.',
    search:
      'attachGraphLegend GraphLegendHandle vanilla JavaScript legend key colors update',
    test: 'graph-legend.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/explore/Explorer.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'explore-step-by-step--explore',
    kind: 'recipe',
    task: 'explore',
    title: 'Expand, undo, save and export',
    description:
      'Load neighbors on click, go back a step, save and restore the graph and download it.',
    search:
      'React explore expand neighbors on demand lazy load undo step save restore localStorage export PNG CSV',
    test: 'explore-step-by-step.spec.ts',
    links: ['../docs/guides/explore-step-by-step.html']
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/react-graph-props.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-graph-props--style-and-filter',
    kind: 'recipe',
    task: 'visuals',
    title: 'Style and filter a graph in React',
    description:
      'Color nodes by data, hide some of them and react to a double click.',
    search:
      'React styleRules viewFilters onNodeDoubleClick double click curve-horizontal curved edges bezier s-curve filter hide nodes',
    test: 'react-graph-props.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/react-node-cards.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-node-cards--own-components',
    kind: 'recipe',
    task: 'visuals',
    title: 'Draw nodes as your own React components',
    description:
      'Return any React content per node, drag it, arrange it and close groups with a click.',
    search:
      'React renderNode custom node card component HTML node animate layout transition collapseOnClick group reveal',
    test: 'react-node-cards.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/card-rows.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'card-rows--columns-of-tables',
    kind: 'recipe',
    task: 'visuals',
    title: 'Connect edges to rows inside a card',
    description:
      'Lead lines from column to column between table cards and follow a column in both directions.',
    search:
      'GraphRow GraphRowTarget GraphRowPath sourceRow targetRow selectedRow onSelectedRowChange database schema ER diagram table column field foreign key column lineage dbt port handle row',
    test: 'card-rows.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/react-graph-editor.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'react-graph-editor--small-editor',
    kind: 'recipe',
    task: 'edit',
    title: 'Edit a graph in React',
    description:
      'Move, connect, copy, add and delete nodes in React, with undo and redo.',
    search:
      'React editor getRenderer getElement createEdgeEditing createEditCommands undo redo copy paste cut duplicate select all delete node keyboard shortcuts Shift drag connect',
    test: 'react-graph-editor.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/react-item-list.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'graph-item-list--use-the-keyboard',
    kind: 'recipe',
    task: 'explore',
    title: 'Use a graph with the keyboard',
    description:
      'Reach, select and move graph items with the keyboard, and translate the hidden list.',
    search:
      'itemList accessibility keyboard screen reader arrow keys hidden list translate default',
    test: 'graph-item-list.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/item-list-order.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'graph-item-list--read-in-picture-order',
    kind: 'recipe',
    task: 'explore',
    title: 'Read the graph in the order of the picture',
    description:
      'Let the keyboard and screen readers follow rows or columns instead of the data.',
    search:
      'itemList order rows columns reading order accessibility screen reader keyboard sequence',
    test: 'graph-item-list.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/item-list.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'graph-item-list--attach-in-type-script',
    kind: 'recipe',
    task: 'explore',
    title: 'Add keyboard access in plain TypeScript',
    description:
      'Attach the hidden list of nodes and edges without a UI framework.',
    search:
      'attachGraphItemList vanilla accessibility keyboard screen reader list',
    test: 'graph-item-list.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/edit-commands.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'edit-commands--edit-commands',
    kind: 'recipe',
    task: 'edit',
    title: 'Copy, paste, delete and undo',
    description:
      'Give a graph the usual editing keys, record every move and undo it, also after a layout.',
    search:
      'createEditCommands bindKeys keyboard shortcuts copy cut paste duplicate delete select all clipboard undo redo recordMove nodes:moved read-only locked',
    test: 'edit-commands.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/selection-tools.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'selection-tools--selection-tools',
    kind: 'recipe',
    task: 'explore',
    title: 'Switch tools and select what lies beneath',
    description:
      'Give a graph a select tool, a hand tool and your own ones, step through overlapping nodes and select neighbors.',
    search:
      'createGraphInputModes GRAPH_INPUT_MODES hand tool space bar pan rectangle selection marquee selectBehind Alt click overlapping pickAll expandSelection neighbors React',
    test: 'selection-tools.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/line-up-nodes.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'line-up-nodes--line-up-nodes',
    kind: 'recipe',
    task: 'edit',
    title: 'Line up nodes while dragging',
    description:
      'Snap dragged nodes to edges, centers, equal gaps or a grid, with lines that show why.',
    search:
      'snapDrag alignment guides helper lines smart guides snap to grid spacing distribute drag React',
    test: 'line-up-nodes.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/hover-and-wheel.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'hover-and-wheel--hover-and-wheel',
    kind: 'recipe',
    task: 'explore',
    title: 'Tooltip, neighbors and mouse wheel in React',
    description:
      'Show a tooltip, highlight neighbors on hover or selection and choose what the wheel does.',
    search:
      'React tooltip highlightNeighbors highlightNeighborsOn selection cursorFeedback wheelAction panInertia glide page scroll trackpad pan hover inline layout theme',
    test: 'hover-and-wheel.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/layout-changes.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'hover-and-wheel--when-layouts-run-again',
    kind: 'recipe',
    task: 'layout',
    title: 'When a layout runs again',
    description: 'See which layout changes rearrange a graph in React or Vue.',
    search:
      'layout inline options configurationKey isSameLayoutConfiguration rerun rerender useMemo custom layout',
    test: 'hover-and-wheel.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/hover-adapter.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'hover-and-wheel--hover-adapter',
    kind: 'recipe',
    task: 'integration',
    title: 'Hover feedback with your own event handling',
    description:
      'Reuse the tooltip, cursor and neighbor highlight in your own framework binding.',
    search:
      'custom binding createGraphHoverEffects handleGraphWheel setTheme setLayout isSameLayoutConfiguration tooltip hook vanilla',
    test: 'hover-and-wheel.spec.ts'
  })
})
const forceFallback = claim({
  id: 'force-fallback--gpu-node-budget',
  kind: 'recipe',
  task: 'scale',
  title: 'Fall back when the GPU limit is reached',
  description:
    'Switch to the CPU or report an error when a graph is too large for the GPU limit.',
  search: 'WebGL GPU force layout SDK maxNodes fallback CPU choose',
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
    'Import and re-export GraphML',
    'Read a GraphML file, check its data and export it again.'
  ],
  [
    'gexf',
    'Import and re-export GEXF',
    'Read a GEXF file, check its data and export it again.'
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
    title: 'See which GraphML files are rejected',
    description: 'See the error for a file with nested groups and ports.',
    search:
      'GraphML compound graph nested group hierarchy ports atomic failure inspect rejection',
    test: 'catalog.spec.ts#graphml-compounds',
    links: ['../docs/guides/graphml-exchange.html#groups-and-ports']
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/gexf-exchange.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'xml-exchange--gexf-visuals',
    kind: 'recipe',
    task: 'integration',
    title: 'Import positions and colors from Gephi',
    description:
      'Read positions, sizes and colors from a Gephi file and see what is skipped.',
    search:
      'GEXF 1.2 Gephi NetworkX viz position color size thickness notices info issues',
    test: 'catalog.spec.ts#gexf-visuals',
    links: ['../docs/guides/gexf-exchange.html#files-from-gephi-and-networkx']
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/diagram-import.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'diagram-import--mermaid-and-graphviz',
    kind: 'recipe',
    task: 'integration',
    title: 'Open Mermaid and Graphviz diagrams',
    description:
      'Turn a Mermaid flowchart or a DOT file into a graph and see which parts look different.',
    search:
      'mermaid flowchart graphviz dot digraph subgraph cluster diagram text import parse issues',
    test: 'diagram-import.spec.ts#mermaid-and-graphviz',
    links: ['../docs/guides/diagram-import.html']
  })
})
const xmlBudgets = claim({
  id: 'xml-budgets--compare-input-limits',
  kind: 'recipe',
  task: 'integration',
  title: 'Limit GraphML and GEXF imports',
  description: 'Set limits for large files and compare the error messages.',
  search:
    'XML GraphML GEXF parser limits budgets diagnostics maxBytes maxElements input',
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
targets.push({
  relative: 'apps/storybook/src/recipes/neo4j-expand.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'neo4j--expand-on-click',
    kind: 'recipe',
    task: 'integration',
    title: 'Load neighbors from Neo4j',
    description:
      'Turn Cypher query results into a graph and load more with a click.',
    search:
      'Neo4j Cypher graph database neighbors expand on demand driver Query API elementId placeholder missing nodes merge',
    test: 'neo4j.spec.ts',
    links: ['../docs/guides/neo4j.html']
  })
})
const csvDiagnostics = claim({
  id: 'csv-diagnostics--inspect-import',
  kind: 'recipe',
  task: 'integration',
  title: 'Import edges from CSV',
  description: 'Turn CSV rows into connections and see which rows have errors.',
  search:
    'CSV columns edge directions physical line INVALID_EDGE CSV_SYNTAX inspect diagnostics',
  test: 'catalog.spec.ts#csv-import-diagnostics'
})
targets.push({
  relative: 'apps/storybook/src/recipes/csv-export.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'csv-export--export-tables',
    kind: 'recipe',
    task: 'integration',
    title: 'Export a graph to CSV',
    description:
      'Export all or only the visible nodes and edges as CSV and import them again.',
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
    title: 'Set CSV separators and limits',
    description:
      'Read files with other separators and limit their size, rows and columns.',
    search:
      'csv delimiter maxCharacters maxRows maxColumns maxIssues compare parser',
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
    title: 'Compare import and export packages',
    description:
      'Find the package and function that read or write each graph format.',
    search:
      'import export package read write adapters CSV GraphML GEXF Graphology parse serialize',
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
    title: 'Exchange data with Graphology',
    description:
      'Convert between Graphology and GraphSpotlight in both directions.',
    search:
      'Graphology map node edge attributes snapshots export pull bridge detached rejection adopt round-trip',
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
    title: 'Control the 3D camera',
    description:
      'Set the camera angle, style the nodes and choose how the mouse wheel zooms.',
    search:
      'Spatial React camera props yaw wheel with-modifier theme nodeRadius nodeColor inspect styling policy',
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
    title: 'Combine a minimap with a density layer',
    description:
      'Move around with a minimap and see where many nodes sit close together.',
    search:
      'density cell opacity color ramp graph size minimap keyboard viewport bounds padding corner inspect cells navigate',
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
      'Show the same flow as a filled pipe and as a band whose width follows the volume.',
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
    title: 'Compare routes and capacity',
    description:
      'Compare alternative routes, find the bottleneck and see what a data update replaced.',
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
    title: 'Find the critical path',
    description:
      'Change how long a task takes and see which tasks decide the finish date.',
    search:
      'critical path CPM DAG activity duration schedule slack time buffer earliest latest finish dependencies shorten compare paths',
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
      'Change one dependency and see the new dates, lanes and critical path.',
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
    title: 'Follow a yes-or-no decision',
    description:
      'Switch one answer, follow the matching branch and download the diagram as SVG.',
    search:
      'diagram profile decision tree flowchart checklist gate outcome branching directed SVG keyboard proof',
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
    title: 'Find nodes that every route needs',
    description: 'Find a node that no route can avoid, then add a bypass.',
    search:
      'mandatory intermediate directed path dominators transfer hub bypass filters source visible work limit visits required',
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
    title: 'Find the k-core of a network',
    description:
      'Choose a minimum number of neighbors and see which services remain.',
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
    title: 'Compare two ways to find communities',
    description:
      'Group services by an algorithm or by strong links and compare the result.',
    search:
      'community clustering label propagation seed resolution modularity weak connectivity bound capacity Gewicht Granularität boundaries',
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
    title: 'Find the capacity bottleneck',
    description:
      'Change the capacity of a link and see the maximum flow and the bottleneck.',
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
    'Disable a link and see the fastest remaining route and how much traffic can get through.',
  search:
    'network outage simulate network outages ausfall links reachability weighted shortest path travel time maximum flow throughput capacity what-if keyboard React around',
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
      'Send goods from depots to stores at the lowest cost and see when no plan is possible.',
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
    title: 'Scale marks with zoom or keep their size',
    description:
      'Compare labels and lines that grow with the zoom with ones that keep their size on screen.',
    search:
      'world units zoom font label border native edge width screen pixels sizes css',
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
    title: 'Compare line widths in Canvas and WebGL',
    description: 'Zoom in and compare how both renderers draw line widths.',
    search:
      'native world stroke WebGL Canvas fallback interaction outline strokes',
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
    title: 'Rotate labels along edges',
    description:
      'Switch an edge label between horizontal and aligned with its edge.',
    search:
      'edge labels rotation orientation path midpoint tangent pathLabelOverlap backgroundStrokeWidth border follow dependency',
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
    title: 'Change hover and selection colors',
    description:
      'Change the colors for hover, selection and highlights while the graph is running.',
    search:
      'runtime theme interaction selection hover highlight label colors switch active palette',
    test: 'runtime-interaction-styles.spec.ts#switch-palette'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/glow-and-fade.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'glow-and-fade--select-and-hover',
    kind: 'recipe',
    task: 'visuals',
    title: 'Make selected items glow',
    description:
      'Change the glow around selected and hovered items, and how softly it appears.',
    search:
      'halo haloWidth glow fade transition interactionFadeMs edgeLabel theme dark light selection hover',
    test: 'glow-and-fade.spec.ts#select-and-hover'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/node-icons-and-badges.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'node-icons-and-badges--from-data',
    kind: 'recipe',
    task: 'visuals',
    title: 'Show icons, images and badges on nodes',
    description:
      'Put an icon, a picture and small marks on nodes from your data, and names inside wide nodes.',
    search:
      'icon image photo avatar logo badge glyph status count marker label inside node ellipsis truncate style rules NodeBadge',
    test: 'node-icons-and-badges.spec.ts#from-data'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/fit-nodes-to-text.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'fit-nodes-to-text--from-label',
    kind: 'recipe',
    task: 'visuals',
    title: 'Size nodes to fit their text',
    description:
      'Make each node as large as its name needs, with padding, a largest width and several lines.',
    search:
      'fitLabel NodeLabelFit node size width height text label cut truncated ellipsis padding maxWidth maxLines minWidth wrap box auto size Chinese Japanese',
    test: 'fit-nodes-to-text.spec.ts#from-label'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/overview-names.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'overview-names--important-first',
    kind: 'recipe',
    task: 'visuals',
    title: 'Show important names in an overview',
    description:
      'Choose which names show when a large graph is zoomed out, and how small its nodes get.',
    search:
      'label priority importance zoom out overview large graph minSize smallest node size names hide disappear',
    test: 'overview-names.spec.ts#important-first'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/crowded-nodes.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'overview-names--crowded-nodes',
    kind: 'recipe',
    task: 'visuals',
    title: 'Zoom into a crowd of nodes',
    description:
      'Set a largest node size, so that zooming in pulls crowded nodes apart.',
    search:
      'maxSize largest maximum node size zoom in overlap crowded dense scatter fixed size pixels constant screen',
    test: 'crowded-nodes.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/cluster-names.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'overview-names--cluster-names',
    kind: 'recipe',
    task: 'visuals',
    title: 'Name whole clusters in an overview',
    description:
      'Write one large name over each cluster while the graph is zoomed out.',
    search:
      'cluster names region area title community topic zoom out overview large label fade layer any layout force',
    test: 'cluster-names.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/edge-presentation.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'edge-presentation--crossings-and-markers',
    kind: 'recipe',
    task: 'visuals',
    title: 'Show edge crossings and arrowheads',
    description:
      'See how bridges, arrowheads and labels are drawn where two edges cross.',
    search:
      'renderer crossings edge markers dashed line SVG labels overlay bridge geometry inspect anchors',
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
    title: 'Limit the camera and select an area',
    description:
      'Stop users from moving too far and select nodes with a rectangle.',
    search:
      'camera viewport pan extent bounds region selection overlay lasso fit escape constrain bounded',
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
    title: 'Move between nodes with arrow keys',
    description:
      'Move the focus to the next visible node with the arrow keys, or use the list.',
    search:
      'keyboard spatial directional nearest visible node focus filter move selection graph companion explore position',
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
    title: 'Jump to neighbors outside the view',
    description:
      'Show hints for connected nodes outside the view and jump to one of them.',
    search:
      'offscreen neighbor viewport edge hint keyboard disclosure canvas projection pan zoom parallel edges follow',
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
      'Compare three layouts and see what happens when you edit a node or a layout fails.',
    search:
      'force grid hierarchical local insertion overlap repair simulation budgets diagnostics provenance inspect',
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
    title: 'Compare hierarchy and tree options',
    description:
      'Compare settings for levels, roots, direction and group spacing.',
    search:
      'layout workbench comparison matrix rank service type root direction subtree interval compact contour concentric groups ranks graph',
    test: 'layout-placement-matrix.spec.ts#layout-placement-matrix'
  })
})
const workerProtocol = claim({
  id: 'worker-protocol--ownership-and-wire',
  kind: 'recipe',
  task: 'layout',
  title: 'See what a layout worker receives',
  description:
    'See the data sent to a worker, cancel a run and share one worker.',
  search:
    'layout Worker shared scoped incremental force protocol structured clone Worker DTO cancellation watch request travel trace',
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
    title: 'Compare layouts on known shapes',
    description:
      'Run three layouts on a star, a tree and a cycle and compare overlaps and movement.',
    search:
      'layout guidance bounded force ticks radial star dependency tree concentric cycle overlap drift seed presets',
    test: 'layout-guidance.spec.ts#layout-guidance'
  })
})
const elkArrangement = claim({
  id: 'elk-arrangement--inspect-exchange',
  kind: 'recipe',
  task: 'layout',
  title: 'See what ELK receives and returns',
  description: 'Compare the request sent to ELK with the edges it returns.',
  search:
    'ELK measured boxes edge routing model order preflight Worker JSON inspect graph edge-route exchange routes',
  test: 'catalog.spec.ts#measured-elk'
})
targets.push({
  relative: 'apps/storybook/src/recipes/orthogonal-trunk.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'orthogonal-trunk--inspect-original-edges',
    kind: 'recipe',
    task: 'layout',
    title: 'Merge parallel edges into one trunk',
    description:
      'Draw two edges as one shared line while each stays selectable.',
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
    title: 'Keep connections through hidden nodes',
    description:
      'Hide nodes and show dashed links where a connection still exists behind them.',
    search:
      'explicit filter virtual bridge hidden intermediate source edge ID shortest directed witness provenance parallel cycle trace relay',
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
    title: 'Order nodes by their ports',
    description:
      'Sort nodes by the port they connect to so that edges cross less.',
    search:
      'ELK worker hierarchical fixed position port placement swap ports alternative side parallel edges pipeline',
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
    title: 'Trace a summary edge back to its links',
    description:
      'Select a combined edge and list the original connections behind it.',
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
    title: 'Attach a note to a node',
    description:
      'Keep a note linked to its node while you drag, zoom, filter or export.',
    search:
      'persistent annotation source id plain text note leader drag saved filter Canvas PNG SVG cropped export attached relay',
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
    title: 'Edit and restore annotations',
    description:
      'Edit notes on nodes, edges or the background, then save and restore them.',
    search:
      'annotation editor world anchor screen offset label text geometry committed observer warning saved notes audit graph',
    test: 'catalog.spec.ts#annotation-ledger'
  })
})
for (const [id, title, description] of [
  [
    'distinguish-connections',
    'Tell apart connections with the same label',
    'Find and select the right connection when several share a label.'
  ],
  [
    'page-results',
    'Page through a long result list',
    'Browse 1,000 nodes in pages of 25 and search the whole list.'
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
  relative: 'apps/storybook/src/recipes/single-choice-list.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'graph-companion--choose-one-item',
    kind: 'recipe',
    task: 'explore',
    title: 'Choose one item from a list',
    description:
      'Search by name or team and select one node with the keyboard.',
    search:
      'graph companion compact radio single selection keyboard Enter search data',
    test: 'graph-companion.spec.ts#choose-one-item'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/binding-lifecycle.tsx',
  verifyTypeEvidence: true,
  story: claim({
    id: 'binding-lifecycle--compare-ownership',
    kind: 'recipe',
    task: 'integration',
    title: 'Compare React and Vue lifecycles',
    description:
      'See when React and Vue add, update and remove a graph extension.',
    search:
      'react vue composable hook extension selector equality ownership react edge overlay vue input options inspect binding',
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
    title: 'Add nodes from a palette and undo',
    description: 'Add nodes with the mouse or the keyboard and undo each step.',
    search:
      'node palette history keyboard undo redo editing placement pointer label hit geometry services safely',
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
    title: 'Check which locations a map can show',
    description: 'Check coordinates and settings before the map loads.',
    search:
      'maplibre geographic anchors options errors projection Mercator clustering resources limits appear data',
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
    title: 'Animate edge flow and colors',
    description:
      'Step through moving dots and color changes, then export the selection.',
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
    title: 'Compare layout settings',
    description:
      'Change the settings of seven layouts and see how the positions change.',
    search:
      'layouts grid center circular angle fixed radial metric tree rooted measured geometry rings rank components packing graph',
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
    title: 'Follow events during a graph update',
    description: 'Read each event as a layout runs, fails or is cancelled.',
    search:
      'engine lifecycle diagnostics timing retained report render scheduler layout cancel pending stale error happened',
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
    title: 'Place nodes by height or by floor',
    description:
      'Place nodes by measured height or by named floor and see which are left out.',
    search:
      'spatial 3d orthographic perspective coordinate floor layers picking ray export metadata compare coordinates floors',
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
    title: 'Update a graph from new records',
    description:
      'Update or replace graph data and see which records are rejected.',
    search:
      'graph store raw records reconciliation upsert replace graph selectors event callbacks positional updates reconcile service inspect events',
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
    title: 'Convert trees and lists into a graph',
    description:
      'Turn nested or linked records into nodes, edges, groups and ports.',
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
    title: 'Keep fixed nodes in place',
    description: 'Add nodes and route edges without moving the ones you fixed.',
    search:
      'stable incremental position drift layout limits hierarchy baseline rank obstacle route geometry routing',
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
    title: 'Select and export a graph on a map',
    description: 'Select a node on a map, move the map and export both as PNG.',
    search:
      'map adapter Mercator projection camera pick composite map PNG attribution raster readiness budgets geographic frame',
    test: 'catalog.spec.ts#geo-frame'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/own-map.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'own-map--connect-any-map',
    kind: 'recipe',
    task: 'integration',
    title: 'Connect any map library',
    description:
      'Draw a graph on the map your app already has, with one small object between them.',
    search:
      'createMapAdapter MapHost other map engine Mapbox deck.gl Google Maps OpenLayers own map geographic overlay',
    test: 'own-map.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/shipping-routes.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'map-routes--follow-a-route',
    kind: 'recipe',
    task: 'integration',
    title: 'Draw edges along their real route',
    description:
      'Let edges on a map follow cables, rail tracks, pipelines or shipping lanes, and mark events with a ring.',
    search:
      'edgeRoute route path GeoJSON LineString coordinates cable rail pipeline shipping lane attachEventRings pulse ping ring event incident map Karte Strecke Seekabel',
    test: 'map-routes.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/leaflet-graph.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'leaflet-map--draw-on-leaflet',
    kind: 'recipe',
    task: 'integration',
    title: 'Draw a graph on Leaflet',
    description:
      'Put nodes and lines on a Leaflet map that your app already has.',
    search:
      'createLeafletAdapter Leaflet OpenStreetMap tiles map geographic overlay react-leaflet Karte',
    test: 'leaflet-map.spec.ts'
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
      'Follow one incident across a map, a timeline and a log with a shared selection.',
    search:
      'incident map UTC temporal window stale archive shared selection views',
    test: 'incident-investigation.spec.ts#harbor-handover'
  })
})
for (const [id, title, description] of [
  [
    'open-locations',
    'Open overlapping map locations',
    'Open a cluster on the map and choose one of its locations from a list.'
  ],
  [
    'measure-fixture',
    'Measure map clustering speed',
    'Measure how long the map needs to update 1,024 locations.'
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
      'Connect nodes by their ports and see why a connection is refused.',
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
    title: 'Rename a node on the graph',
    description: 'Double-click a node and edit its name in place.',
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
    title: 'Drag, box-select and double-click',
    description: 'Try the mouse gestures and see which event each one sends.',
    search:
      'interactions native pointer input capture touch wheel drag callback group controlled region proposal inspect proposals',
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
    title: 'Add port markers and a callout',
    description:
      'Mark where an edge connects and add a label that keeps its size on screen.',
    search:
      'ports arrow marker edge endpoint leader viewport callout bounds PNG SVG inspect callouts',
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
    title: 'Handle a missing node image',
    description:
      'Show a fallback when an image fails to load, retry it and export the result.',
    search:
      'renderer image asset cache origin clean fallback PNG SVG primitives retry export budgets inspect safe',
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
    title: 'Preview and animate a layout change',
    description:
      'Preview a new layout, apply or restore it and step through the animation.',
    search:
      'preview restore apply discard stale layout revision animation scheduler easing reduced motion camera viewport cancellation zoom fit continue layout changes layouts',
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
    title: 'Select and export with WebGL',
    description: 'Select items in WebGL and export them as PNG or SVG.',
    search:
      'renderer capability matrix webgl canvas managed images label fading label alpha selection color transitions edge dash fallback resize pickLabel PNG SVG geometry buffers inspect picking',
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
    title: 'Save and restore views',
    description:
      'Save a filter, selection and appearance as a bookmark and go back to it.',
    search:
      'saved view bookmark JSON codec serialize restore filter projection edge aggregation presentation camera clamp service codecs',
    test: 'saved-service-view.spec.ts#saved-service-view'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/shared-view-link.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'shared-view-link--open-a-colleagues-view',
    kind: 'recipe',
    task: 'explore',
    title: 'Open the view of a colleague from a link',
    description:
      'Share camera, selection, groups and filters by a link that holds no data.',
    search:
      'share link bookmark saved view second session access permission reference removed nodes unknown filter partial restore',
    test: 'shared-view-link.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/input-trace.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'input-trace--record-and-replay',
    kind: 'recipe',
    task: 'integration',
    title: 'Record an input problem and replay it',
    description:
      'Write down input, updates and results without names or data, and replay them.',
    search:
      'bug report trace record replay input region selection update graph preserve replace privacy alias deterministic',
    test: 'input-trace.spec.ts'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/analysis-freshness.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'analysis-freshness--investigate-dependencies',
    kind: 'recipe',
    task: 'explore',
    title: 'See when analysis results are out of date',
    description:
      'Compare results for the visible and full graph and see when an edit makes them outdated.',
    search:
      'analytics investigate query budget source visible stale filtering weighted path cycle evidence closed routes reduction what if topology freshness track across edits after',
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
    title: 'Show charts inside nodes',
    description:
      'Draw small ring and bar charts in nodes and read their exact values.',
    search:
      'node microchart ring bar workload share missing zero measured card node picking PNG SVG compare workloads',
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
    title: 'Flash a message on a node',
    description:
      'Show a short signal on a node without changing its hover or selection colors.',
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
    title: 'Add clickable status badges',
    description:
      'Show alerts and checks on a node that users can click or reach by keyboard.',
    search:
      'badge status action tooltip HTML overlay Canvas keyboard pointer focus drag picking small card DPR zoom export inspect two statuses activate',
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
    title: 'Measure HTML node cards',
    description:
      'Use HTML cards as nodes and keep edges attached when a card changes size.',
    search:
      'HTML node card resize observer cleanup invalidate content epoch DOM overlay viewport zoom Canvas fallback measurement ownership measured',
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
    title: 'Turn inventory changes into graph updates',
    description: 'Build a graph from inventory records and follow each change.',
    search:
      'graph store load clear node edge events records mapper normalized keys error neighbor request placement graph comparison layouts adjacency watch edits',
    test: 'store-publications.spec.ts#store-publications'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/own-shapes-on-gpu.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'own-shapes-on-gpu--draw-own-shapes',
    kind: 'recipe',
    task: 'visuals',
    title: 'Draw your own shapes with WebGL',
    description:
      'Draw your own node shapes, edge patterns and dashes on the graphics card.',
    search:
      'custom node shape edge pattern dash webgl gpu texture pictureKey createCanvasEdgePatternVisual large graph fast export',
    test: 'own-shapes-on-gpu.spec.ts#own-shapes-on-gpu'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/scaled-edge-art.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'scaled-edge-art--capture-custom-stroke',
    kind: 'recipe',
    task: 'visuals',
    title: 'Draw a custom edge at any zoom',
    description:
      'Draw your own edge style with less detail when zoomed out, and export it.',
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
    title: 'Update data while a node is dragged',
    description:
      'Load new data during a drag without losing the node or the focus.',
    search:
      'native DOM pointer ownership capture graph update defer preserve replace wheel overlay pinch focus double click zoom keyboard Escape refresh',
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
    title: 'Move a node to another group',
    description: 'Move a service to another group and undo the change.',
    search:
      'group membership native list keyboard move cancel focus history undo redo source identity between groups',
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
    title: 'Cut and paste between groups',
    description:
      'Move nodes with their connection to another group after a preview.',
    search:
      'delayed cut paste confirmation source destination host local clipboard collision stale intake',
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
    title: 'Copy, paste and undo',
    description:
      'Copy connected nodes, paste them with new IDs and undo the change.',
    search:
      'clipboard copy paste subgraph JSON format version offset edge ID history entry undo redo clear transaction records',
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
    title: 'Insert a prepared group of nodes',
    description:
      'Preview a ready-made set of nodes, place it and undo it in one step.',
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
    description: 'Split an edge with a new node, or reject the proposal.',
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
    title: 'Assign selected nodes to a group',
    description:
      'Choose several nodes, review the change and assign them in one step.',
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
    title: 'Align and distribute nodes',
    description: 'Line up nodes or space them evenly, then undo or redo.',
    search:
      'node arrangement align left top centers distribute equal gap fixed pinned world coordinates keyboard undo redo conflict canvas guide selected',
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
    title: 'Tune node mass and spring strength',
    description:
      'Change mass and spring strength and see which nodes move first.',
    search:
      'force layout pinned priority node mass inertia spring link strength seeded worker compare springs',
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
    title: 'Resize several nodes at once',
    description:
      'Scale the selected nodes from one corner and undo it in one step.',
    search:
      'selection frame resize uniform scale source rectangle size port keyboard pointer preview undo redo rectangles',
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
    title: 'Change the root of a tree',
    description:
      'View the same tree from another starting point and keep the selection.',
    search:
      'tree reroot organization directed reporting links selection native controls viewing team re-root',
    test: 'team-reroot.spec.ts#team-reroot'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/org-chart.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'org-chart--arrange-a-company',
    kind: 'recipe',
    task: 'layout',
    title: 'Arrange an organization chart',
    description:
      'Stack people under their team, or give each team its own part of a circle.',
    search:
      'organization org chart tree stacked leaves leafPlacement maxLeavesPerColumn radial placement subtree wedge crossings elbow cards',
    test: 'org-chart.spec.ts#org-chart'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/circle-pack.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'circle-pack--arrange-by-folder',
    kind: 'recipe',
    task: 'layout',
    title: 'Arrange circles inside circles',
    description:
      'Place files inside their folders and size them by lines of code.',
    search:
      'circle packing pack enclosure bubble nested hierarchy folder files parentId radius d3.pack createCirclePackLayout',
    test: 'circle-pack.spec.ts#circle-pack'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/dendrogram-distance.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'dendrogram-distance--read-the-distance-cut',
    kind: 'recipe',
    task: 'layout',
    title: 'Group nodes with a dendrogram',
    description:
      'Move a cut line through a cluster tree and see which services form a group.',
    search:
      'dendrogram single linkage merge distance hierarchy cluster threshold cut group selection read',
    test: 'dendrogram-distance.spec.ts#dendrogram-distance'
  })
})
const forcePreview = claim({
  id: 'force-preview--step-and-commit-worker',
  kind: 'recipe',
  task: 'layout',
  title: 'Preview a force layout step by step',
  description:
    'Run a force layout in a worker, then keep or discard the result.',
  search:
    'worker force simulation preview commit fixed controlled nodes typed protocol message numerical convergence max ticks timeout dispose persistent',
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
    title: 'Link two views of the same graph',
    description:
      'Show a graph in two views and link their camera or selection.',
    search:
      'compare linked graphs synchronized camera pan zoom selection stable ID filter reset responsive independent navigate',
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
    title: 'Place dependencies on a time axis',
    description:
      'Place services by time and lane and see which dependencies conflict.',
    search:
      'time timeline UTC lane fixed scale timestamps simultaneous missing dependency filter scroll explore over',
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
    title: 'Fit nodes and follow camera changes',
    description:
      'Fit the view with your own padding and log each camera change.',
    search:
      'viewport events fit bounds zoom anchor asymmetric padding scene extents measured label application journal frame painted track',
    test: 'viewport-readout.spec.ts#viewport-readout'
  })
})
targets.push({
  relative: 'apps/storybook/src/recipes/vue-result-list.ts',
  verifyTypeEvidence: true,
  story: claim({
    id: 'vue-result-list--find-services',
    kind: 'recipe',
    task: 'explore',
    title: 'Show results as a list in Vue',
    description:
      'List search results beside a graph in Vue and select a node from them.',
    search:
      'vue GraphResultList activate result list search hits buttons keyboard screen reader unavailable hidden filter',
    test: 'vue-result-list.spec.ts'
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
      title: 'Listen to graph events in ' + binding,
      description:
        'Handle clicks and drags in ' +
        binding +
        ' and control the graph from your app.',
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
    title: 'Place a new node without moving others',
    description:
      'Add a node in a free area and see what happens when a request is cancelled or outdated.',
    search:
      'incremental layout updates queue placement limits job revision source version cancel stale observer error region measure insertion added services within bounded',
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
    title: 'Delay data updates during a custom drag',
    description:
      'Connect your own input handling and hold back data updates until the drag ends.',
    search:
      'custom framework binding source graph update pointer capture released deferred publication snapshot preserve stale discard pending load focus options publish refresh through bridge',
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
    title: 'Draw a custom shape for a node group',
    description:
      'Draw a background around a pair of nodes and check which area reacts to clicks.',
    search:
      'group shape node template rounded background hit test bounds culling native fallback PNG SVG compare grouped templates bodies',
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
    title: 'Measure what the graph draws',
    description:
      'Compare the drawn size of nodes and labels with their clickable area.',
    search:
      'renderer custom drawing bounds selection rectangle label geometry placement obstacle measured metrics marker fit viewport theme actually',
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
    title: 'Make room when a card in a group grows',
    description:
      'Enlarge a card and move only the nodes that are allowed to move.',
    search:
      'bounded group layout reopen preserved release pins cancel job repair measurements route artifact label provenance source group collapsed measured moving fixed',
    test: 'group-repair.spec.ts#group-repair'
  })
})
const packedGroups = claim({
  id: 'packed-groups--compare-inventory',
  kind: 'recipe',
  task: 'layout',
  title: 'Show nested groups as packed circles',
  description:
    'Compare group sizes as circles and open a group to see its contents.',
  search:
    'circle packing nested groups inventory hierarchy weighted area keyboard drilldown reset topology empty groups inside',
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
    title: 'Load group members on demand',
    description:
      'Load the contents of a group when it opens, with retry and cancel.',
    search:
      'lazy group async delayed fetch host neighbor loader spinner empty error retry abort collapse remove stale response local placement keyboard focus camera moving neighbors lazily',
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
    title: 'Find the links inside a bundle',
    description: 'See which connections run through a shared route.',
    search:
      'edge bundling corridor shared routing picking direction source references minimum length node budget fallback individual inspect bundles',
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
    title: 'Play through graph versions',
    description:
      'Step through four versions while positions and selection stay in place.',
    search:
      'revision playback comparison reconcile sequence topology motion pause reset versions position memory revisions losing context',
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
    title: 'Show dense areas as contours or cells',
    description:
      'See where many nodes sit close together and compare two ways to show it.',
    search: 'density contour isoline hotspot grid threshold dashed solid',
    test: 'density-contours.spec.ts#density-contours'
  })
})
// Showcase stories: one file per category, checked by showcase.spec.ts.
const showcase = path.join(catalog, 'content/showcase')
const showcaseByCategory = new Map(discoveryTasks.map(({ id }) => [id, []]))
for (const filename of readdirSync(showcase).sort()) {
  const category = showcaseByCategory.get(path.basename(filename, '.json'))
  assert.ok(category, 'Name the file after a category: ' + filename)
  for (const { file, ...story } of readJson(path.join(showcase, filename))) {
    category.push(story)
    targets.push({
      relative: 'apps/storybook/src/showcase/' + file + '.tsx',
      verifyTypeEvidence: true,
      story: claim({
        ...story,
        kind: 'recipe',
        showcase: true,
        test: 'showcase.spec.ts'
      })
    })
  }
}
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
  // The catalog searches index-data.json, and each contract names its stories.
  // Without both, this published file is about 8 MB smaller.
  stories: stories.map((story) => ({
    ...story,
    search: undefined,
    references: undefined
  }))
}
write('coverage.json', JSON.stringify(packCoverage(map)) + '\n')
write(
  'index-data.json',
  JSON.stringify({
    playgrounds: stories
      .filter(({ kind, showcase }) => kind === 'recipe' && !showcase)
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
      stories: [
        ...examples
          .filter(([demo]) => !unlistedDemos.has(demo))
          .map(([demo]) => stories.find(({ id }) => id === demos.get(demo))),
        ...showcaseByCategory.get(task)
      ].map(({ id, title, description, search }) => ({
        id,
        title,
        description,
        search
      }))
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
