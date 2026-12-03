// Discovery groups can change independently of the published Storybook IDs.
export const tasks = [
  {
    id: 'start',
    name: 'Getting started',
    summary: 'Build a small graph and connect it to your data.',
    examples: [
      ['vanilla-basic', 'First graph'],
      ['react-basic', 'First graph'],
      ['vanilla-quick-start', 'First graph'],
      ['react-quick-start', 'First graph'],
      ['vanilla-first-graph', 'Map records'],
      ['react-first-graph', 'Map records']
    ]
  },
  {
    id: 'nodes',
    name: 'Nodes and shapes',
    summary: 'Draw with SVG, use HTML cards, and style nodes.',
    examples: [
      ['vanilla-network-topology', 'SVG nodes'],
      ['react-html-nodes', 'HTML cards'],
      ['vanilla-node-shapes', 'Node shapes'],
      ['vanilla-custom-styles', 'Node shapes'],
      ['vanilla-visual-recipes', 'Node shapes']
    ]
  },
  {
    id: 'edges',
    name: 'Edges and labels',
    summary: 'Show link utilization, route edges, and place labels.',
    examples: [
      ['vanilla-waterpipe', 'Waterpipe'],
      ['vanilla-edge-bundling', 'Edge bundles'],
      ['vanilla-obstacle-routing', 'Edge routing']
    ]
  },
  {
    id: 'explore',
    name: 'Explore and filter',
    summary: 'Find nodes, follow dependencies, and narrow a view.',
    examples: [
      ['vanilla-exploration', 'Search and select'],
      ['vanilla-composable-filters', 'Filters'],
      ['vanilla-temporal-infrastructure', 'Filters'],
      ['react-explorer', 'Dependencies'],
      ['vanilla-dependency-flow', 'Dependencies'],
      ['react-dependency-flow', 'Dependencies'],
      ['vanilla-investigations', 'Dependencies'],
      ['vanilla-bounded-traversal', 'Dependencies'],
      ['vanilla-centrality-comparison', 'Network analysis'],
      ['vanilla-hop-rings', 'Dependencies'],
      ['vanilla-investigation-story', 'Dependencies'],
      ['vanilla-what-if', 'Compare graphs'],
      ['vanilla-version-comparison', 'Compare graphs'],
      ['vanilla-saved-queries', 'Saved views'],
      ['react-saved-queries', 'Saved views']
    ]
  },
  {
    id: 'navigate',
    name: 'Navigation and minimap',
    summary: 'Pan, zoom, fit the view, and navigate with a minimap.',
    examples: [
      ['react-minimap-appearance', 'Minimap'],
      ['vanilla-interaction', 'Pan and zoom'],
      ['vanilla-layers', 'Overview layers'],
      ['vanilla-spatial', 'Spatial view']
    ]
  },
  {
    id: 'edit',
    name: 'Edit graphs',
    summary: 'Connect ports, change records, and undo edits.',
    examples: [
      ['vanilla-edge-editing', 'Connections'],
      ['vanilla-batch-mutations', 'Record updates']
    ]
  },
  {
    id: 'layout',
    name: 'Layout and groups',
    summary: 'Arrange nodes, expand groups, and manage larger graphs.',
    examples: [
      ['vanilla-layout-lab', 'Layout options'],
      ['vanilla-force-layout', 'Layout options'],
      ['vanilla-grid-layout', 'Layout options'],
      ['vanilla-elk-layout', 'Layout options'],
      ['vanilla-layout-geometry', 'Layout options'],
      ['vanilla-structural-layouts', 'Layout options'],
      ['vanilla-subtree-packing', 'Layout options'],
      ['vanilla-team-lanes', 'Layout options'],
      ['vanilla-local-groups', 'Groups'],
      ['react-local-groups', 'Groups'],
      ['react-group-scope', 'Groups'],
      ['vanilla-group-scope', 'Groups'],
      ['vanilla-expand-collapse', 'Groups'],
      ['vanilla-clustering', 'Groups'],
      ['vanilla-layout-updates', 'Layout updates'],
      ['react-layout-updates', 'Layout updates'],
      ['performance-medium-graph', 'Larger graphs'],
      ['performance-combined-quality', 'Larger graphs']
    ]
  },
  {
    id: 'exchange',
    name: 'Import, export and integrate',
    summary: 'Read graph files, export images, and connect a framework.',
    examples: [
      ['vanilla-csv-import', 'Import data'],
      ['vanilla-graphml', 'Import data'],
      ['vanilla-gexf', 'Import data'],
      ['vanilla-data-roundtrip', 'Import data'],
      ['vanilla-image-export', 'Export an image'],
      ['react-callbacks', 'Frameworks'],
      ['vue-basic', 'Frameworks'],
      ['angular-basic', 'Frameworks'],
      ['svelte-basic', 'Frameworks'],
      ['vue-standalone-27', 'Frameworks'],
      ['vanilla-geographic-infrastructure', 'Maps'],
      ['react-geographic-infrastructure', 'Maps'],
      ['vanilla-documentation-references', 'Read a dataset'],
      ['vanilla-integration-inspector', 'Read a dataset']
    ]
  }
]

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
