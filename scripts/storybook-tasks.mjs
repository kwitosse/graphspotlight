import { readFileSync } from 'node:fs'
import { URL } from 'node:url'

// The gallery categories are the single source for groups and their order.
// Storybook adds a topic below each group and the demos the gallery leaves out.
// Discovery groups can change independently of the published Storybook IDs.
const chapters = JSON.parse(
  readFileSync(
    new URL('../examples/gallery/chapters.json', import.meta.url),
    'utf8'
  )
)
const topics = {
  start: {
    'vanilla-quick-start': 'First graph',
    'react-quick-start': 'First graph',
    'vanilla-first-graph': 'Your own data',
    'react-first-graph': 'Your own data',
    playground: 'Your own data',
    'react-templates': 'Templates',
    'vanilla-csv-import': 'Your own data'
  },
  'nodes-edges': {
    'vanilla-custom-styles': 'Shapes and styles',
    'vanilla-visual-recipes': 'Shapes and styles',
    'vanilla-node-shapes': 'Shapes and styles',
    'vanilla-network-topology': 'Images and SVG',
    'react-html-nodes': 'HTML cards',
    'vanilla-waterpipe': 'Flow and width',
    'vanilla-edge-bundling': 'Edge bundling',
    'vanilla-obstacle-routing': 'Edge routing',
    'vanilla-layers': 'Annotations'
  },
  layouts: {
    'vanilla-force-layout': 'Force',
    'vanilla-grid-layout': 'Spacing and packing',
    'vanilla-structural-layouts': 'Trees and rings',
    'vanilla-elk-layout': 'ELK',
    'vanilla-subtree-packing': 'Spacing and packing',
    'vanilla-layout-geometry': 'Spacing and packing',
    'vanilla-team-lanes': 'Lanes',
    'vanilla-layout-lab': 'Updates and preview',
    'vanilla-layout-updates': 'Updates and preview',
    'react-layout-updates': 'Updates and preview'
  },
  groups: {
    'vanilla-expand-collapse': 'Expand and collapse',
    'vanilla-clustering': 'Clustering and packing',
    'vanilla-local-groups': 'Expand and collapse',
    'react-local-groups': 'Expand and collapse',
    'vanilla-group-scope': 'Drill down',
    'react-group-scope': 'Drill down'
  },
  interaction: {
    'vanilla-interaction': 'Pan and zoom',
    'vanilla-exploration': 'Search and lists',
    'react-minimap-appearance': 'Minimap and overview',
    'vanilla-composable-filters': 'Filters',
    'vanilla-temporal-infrastructure': 'Filters',
    'vanilla-saved-queries': 'Saved views',
    'react-saved-queries': 'Saved views',
    'react-knowledge-graph': 'Search and lists',
    'vanilla-investigation-story': 'Saved views'
  },
  analysis: {
    'react-explorer': 'Dependencies',
    'vanilla-dependency-flow': 'Dependencies',
    'react-dependency-flow': 'Dependencies',
    'react-service-map': 'Dependencies',
    'react-npm-explorer': 'Dependencies',
    'react-repo-map': 'Dependencies',
    'react-graphify-viewer': 'Dependencies',
    'react-agent-replay': 'Paths and routes',
    'react-npm-time-machine': 'Version comparison',
    'react-fraud-investigation': 'Paths and routes',
    'react-dbt-lineage': 'Dependencies',
    'vanilla-bounded-traversal': 'Dependencies',
    'vanilla-hop-rings': 'Dependencies',
    'vanilla-investigations': 'Paths and routes',
    'vanilla-centrality-comparison': 'Communities and ranking',
    'vanilla-what-if': 'What-if',
    'vanilla-version-comparison': 'Version comparison',
    'vanilla-documentation-references': 'Dependencies'
  },
  data: {
    'vanilla-edge-editing': 'Connections',
    'vanilla-batch-mutations': 'Record updates',
    'vanilla-data-roundtrip': 'JSON and Graphology',
    'vanilla-graphml': 'GraphML and GEXF',
    'vanilla-gexf': 'GraphML and GEXF',
    'vanilla-image-export': 'Image and print export'
  },
  'maps-3d': {
    'vanilla-geographic-infrastructure': 'Maps',
    'react-geographic-infrastructure': 'Maps',
    'vanilla-spatial': '3D view'
  },
  frameworks: {
    'vanilla-basic': 'TypeScript',
    'react-basic': 'React',
    'react-callbacks': 'React',
    'vue-basic': 'Vue',
    'vue-building-blocks': 'Vue',
    'vue-node-cards': 'Vue',
    'vue-standalone-27': 'Vue',
    'angular-basic': 'Angular',
    'angular-building-blocks': 'Angular',
    'angular-node-cards': 'Angular',
    'svelte-basic': 'Svelte',
    'svelte-building-blocks': 'Svelte',
    'svelte-node-cards': 'Svelte',
    'vanilla-integration-inspector': 'Debugging',
    'performance-medium-graph': 'Larger graphs',
    'performance-combined-quality': 'Larger graphs'
  }
}

export const tasks = chapters.map(({ id, label, summary, examples }) => {
  const byDemo = topics[id]
  if (!byDemo) throw new Error('Add Storybook topics for category ' + id)
  for (const example of examples)
    if (!byDemo[example])
      throw new Error('Add a Storybook topic for ' + example + ' in ' + id)
  return { id, name: label, summary, examples: Object.entries(byDemo) }
})

export const taskByDemo = new Map()
for (const { id, name, examples } of tasks) {
  for (const [demo, topic] of examples) {
    if (taskByDemo.has(demo)) throw new Error('Duplicate task example ' + demo)
    taskByDemo.set(demo, { id, name, topic })
  }
}

// This existing fixture accepts a cheap graph and main-thread layout.
export const smallDemoQueries = new Map([
  ['performance-medium-graph', { nodes: 32, iterations: 12, layout: 'main' }]
])

// The same example for another framework stays available by direct link and
// from its counterpart, so the sidebar lists each topic once.
const frameworkPairs = [
  ['vanilla-first-graph', 'react-first-graph'],
  ['vanilla-layout-updates', 'react-layout-updates'],
  ['vanilla-local-groups', 'react-local-groups'],
  ['vanilla-group-scope', 'react-group-scope'],
  ['vanilla-saved-queries', 'react-saved-queries'],
  ['vanilla-dependency-flow', 'react-dependency-flow'],
  ['vanilla-geographic-infrastructure', 'react-geographic-infrastructure']
]
export const counterparts = new Map(
  frameworkPairs.flatMap(([typescript, react]) => [
    [typescript, { label: 'React version', demo: react }],
    [react, { label: 'TypeScript version', demo: typescript }]
  ])
)

// Also unlisted: a stress test that shows many features at once.
export const unlistedDemos = new Set([
  ...frameworkPairs.map(([, react]) => react),
  'performance-combined-quality',
  // Showcase stories tell these more clearly.
  'vanilla-bounded-traversal',
  'vanilla-dependency-flow',
  'vanilla-documentation-references',
  'vanilla-hop-rings',
  'vanilla-investigations',
  'vanilla-version-comparison',
  'vanilla-what-if',
  'performance-medium-graph',
  'react-callbacks',
  'vanilla-integration-inspector',
  'vanilla-batch-mutations',
  // Showcase stories cover choosing a layout, new nodes and overlaps.
  'vanilla-structural-layouts',
  'vanilla-layout-lab',
  'vanilla-layout-updates',
  'vanilla-layout-geometry',
  // The grouping showcase stories cover this ground.
  'vanilla-local-groups',
  // The showcase stories about nodes and edges cover these.
  'vanilla-custom-styles',
  'vanilla-visual-recipes',
  'vanilla-node-shapes',
  'react-html-nodes',
  'vanilla-edge-bundling',
  'vanilla-obstacle-routing',
  'vanilla-layers',
  // The interaction showcase stories tell these one message at a time.
  'vanilla-interaction',
  'vanilla-exploration',
  'vanilla-composable-filters',
  'vanilla-saved-queries',
  'react-minimap-appearance',
  // The first graph examples cover the same ground.
  'vanilla-basic',
  'react-basic',
  'vue-standalone-27'
])
