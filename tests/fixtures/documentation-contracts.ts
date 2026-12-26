// Shared matrix: schema=true/runtime=false is deliberately NOT parser parity.
export const emptyView = () => ({
  version: 1,
  camera: { center: { x: 0, y: 0 }, zoom: 1 },
  sourcePositions: [],
  syntheticPositions: [],
  filters: [],
  grouping: null,
  interaction: {
    selectedNodeIds: [],
    selectedEdgeIds: [],
    focusedNodeId: null,
    focusedEdgeId: null
  },
  layoutId: null
})
type Fixture = {
  name: string
  kind: 'raw-graph' | 'saved-view'
  value: unknown
  schema: boolean
  runtime: boolean
}
const graph = (
  name: string,
  value: unknown,
  schema = true,
  runtime = true
): Fixture => ({ name, kind: 'raw-graph', value, schema, runtime })
const view = (
  name: string,
  fields: Record<string, unknown>,
  schema = true,
  runtime = true
): Fixture => ({
  name,
  kind: 'saved-view',
  value: { ...emptyView(), ...fields },
  schema,
  runtime
})
const filter = { id: 'f', codecId: 'app', enabled: true, config: null }
const projection = { id: 'p', terminalNodeIds: [], viaNodeIds: [], edgeIds: [] }
export const contractFixtures: Fixture[] = [
  graph('empty graph, optional edges', { nodes: [] }),
  graph('all graph JSON fields', {
    nodes: [
      {
        id: 1,
        label: '',
        position: { x: 1, y: 2 },
        attributes: { list: [null, true, 1, 's'] },
        data: { safe: true }
      },
      { id: '' }
    ],
    edges: [
      {
        source: 1,
        target: '',
        directed: false,
        label: '',
        attributes: {},
        data: null
      }
    ],
    extra: 1
  }),
  graph('generated edge ID', {
    nodes: [{ id: 'a' }],
    edges: [{ source: 'a', target: 'a' }]
  }),
  graph('missing nodes', {}, false, false),
  graph('invalid ID', { nodes: [{ id: null }] }, false, false),
  graph(
    'null position',
    { nodes: [{ id: 'a', position: null }] },
    false,
    false
  ),
  graph(
    'invalid attributes',
    { nodes: [{ id: 'a', attributes: [] }] },
    false,
    false
  ),
  graph(
    'invalid edge directed',
    { nodes: [{ id: 1 }], edges: [{ source: 1, target: 1, directed: 1 }] },
    false,
    false
  ),
  graph(
    'normalized node collision is semantic',
    { nodes: [{ id: 1 }, { id: '1' }] },
    true,
    false
  ),
  graph(
    'normalized edge collision is semantic',
    {
      nodes: [{ id: 1 }],
      edges: [
        { id: 2, source: 1, target: 1 },
        { id: '2', source: 1, target: 1 }
      ]
    },
    true,
    false
  ),
  graph(
    'missing endpoint is semantic',
    { nodes: [{ id: 1 }], edges: [{ source: 1, target: 'missing' }] },
    true,
    false
  ),
  view('minimal saved v1', {}),
  view('optional branches', {
    projection,
    edgeAggregation: { id: 'a', codecId: 'app', config: {} },
    presentation: { codecId: 'app-v1', config: { safe: [null, 1, true] } }
  }),
  view('notes, boxes and arrows', {
    annotations: {
      version: 1,
      annotations: [
        { id: 'n', text: 'Note', anchor: { type: 'node', id: 1 } },
        {
          id: 'b',
          text: '',
          anchor: { type: 'world', position: { x: 0, y: 0 } },
          shape: { type: 'box', size: { width: 10, height: 5 } },
          color: '#b45309'
        },
        {
          id: 'a',
          text: '',
          anchor: { type: 'edge', id: 'e' },
          shape: { type: 'arrow', to: { type: 'node', id: 1 } }
        }
      ]
    }
  }),
  view(
    'unknown annotation shape',
    {
      annotations: {
        version: 1,
        annotations: [
          {
            id: 'n',
            text: '',
            anchor: { type: 'node', id: 1 },
            shape: { type: 'star' }
          }
        ]
      }
    },
    false,
    false
  ),
  view('legacy unknown keys ignored', {
    extra: 1,
    filters: [{ ...filter, extra: 1 }],
    sourcePositions: [{ id: 1, position: null, extra: 1 }]
  }),
  view('unknown version', { version: 2 }, false, false),
  view(
    'positive zoom',
    { camera: { center: { x: 0, y: 0 }, zoom: 0 } },
    false,
    false
  ),
  view(
    'required interaction field',
    {
      interaction: {
        selectedNodeIds: [],
        selectedEdgeIds: [],
        focusedNodeId: null
      }
    },
    false,
    false
  ),
  view(
    'strict projection keys',
    { projection: { ...projection, extra: 1 } },
    false,
    false
  ),
  view(
    'projection budget',
    { projection: { ...projection, maxHops: 33 } },
    false,
    false
  ),
  view(
    'strict aggregation keys',
    { edgeAggregation: { id: 'a', codecId: 'app', config: null, extra: 1 } },
    false,
    false
  ),
  view(
    'aggregation identity budget',
    { edgeAggregation: { id: 'a'.repeat(1025), codecId: 'app', config: null } },
    false,
    false
  ),
  view(
    'strict presentation keys',
    { presentation: { codecId: 'app', config: null, extra: 1 } },
    false,
    false
  ),
  view(
    'presentation identity',
    { presentation: { codecId: 'bad codec', config: null } },
    false,
    false
  ),
  view(
    'presentation container budget',
    { presentation: { codecId: 'app', config: Array(129).fill(null) } },
    false,
    false
  ),
  view(
    'presentation aggregate budget is semantic',
    {
      presentation: {
        codecId: 'app',
        config: [Array(70).fill(null), Array(70).fill(null)]
      }
    },
    true,
    false
  ),
  view(
    'presentation depth budget is semantic',
    { presentation: { codecId: 'app', config: [[[[[[[[[null]]]]]]]]] } },
    true,
    false
  ),
  view(
    'duplicate normalized selection is semantic',
    { interaction: { ...emptyView().interaction, selectedNodeIds: [1, '1'] } },
    true,
    false
  ),
  view(
    'duplicate normalized position is semantic',
    {
      sourcePositions: [
        { id: 1, position: null },
        { id: '1', position: null }
      ]
    },
    true,
    false
  ),
  view(
    'duplicate filters are semantic',
    { filters: [filter, filter] },
    true,
    false
  ),
  view(
    'group parent crossref is semantic',
    {
      grouping: {
        groups: [{ id: 'g', parentId: 'missing' }],
        collapsedGroupIds: []
      }
    },
    true,
    false
  ),
  view(
    'group parent cycle is semantic',
    {
      grouping: { groups: [{ id: 'g', parentId: 'g' }], collapsedGroupIds: [] }
    },
    true,
    false
  ),
  view(
    'collapsed group crossref is semantic',
    { grouping: { groups: [], collapsedGroupIds: ['missing'] } },
    true,
    false
  ),
  view(
    'group membership collision is semantic',
    {
      grouping: {
        groups: [
          { id: 'a', nodeIds: [1] },
          { id: 'b', nodeIds: ['1'] }
        ],
        collapsedGroupIds: []
      }
    },
    true,
    false
  ),
  view(
    'synthetic membership is semantic',
    { syntheticPositions: [{ id: 'missing', position: null }] },
    true,
    false
  ),
  view(
    'projection normalized overlap is semantic',
    { projection: { ...projection, terminalNodeIds: [1], viaNodeIds: ['1'] } },
    true,
    false
  )
]
