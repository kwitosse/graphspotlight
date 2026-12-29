/**
 * What a snippet may expect from the app around it.
 *
 * A snippet on a page can also use everything that earlier snippets on the same
 * page declare. GraphSpotlight names need an import on the page.
 */

const graphEngine = "import('@graphspotlight/engine').GraphEngine<any, any>"
const rawGraph = "import('@graphspotlight/core').RawGraph<any, any>"
const snapshot = "import('@graphspotlight/core').GraphSnapshot<any, any>"
const viewport = "import('@graphspotlight/renderer').ViewportState"
const point = "import('@graphspotlight/core').Point"
const react = (name) => `typeof import('react').${name}`

const anyRecord = 'Record<string, any>'

/** Names with a type, so that a wrong call on them is an error. */
export const typed = {
  engine: graphEngine,
  nextEngine: graphEngine,
  renderer: "import('@graphspotlight/renderer').CanvasGraphRenderer<any, any>",
  canvasRenderer:
    "import('@graphspotlight/renderer').CanvasGraphRenderer<any, any>",
  nextRenderer:
    "import('@graphspotlight/renderer').CanvasGraphRenderer<any, any>",
  Service: anyRecord,
  Call: anyRecord,
  store: "import('@graphspotlight/core').GraphStore<any, any>",
  layout: "import('@graphspotlight/layouts').GraphLayout",
  graph: rawGraph,
  chosenGraph: rawGraph,
  incomingGraph: rawGraph,
  initialGraph: rawGraph,
  nextGraph: rawGraph,
  positionedGraph: rawGraph,
  replacementGraph: rawGraph,
  snapshot,
  oldSnapshot: snapshot,
  viewport,
  point,
  pointer: point,
  pointerDownPoint: point,
  pointerUpPoint: point,
  container: 'HTMLElement',
  host: 'HTMLElement',
  surface: 'HTMLElement',
  companionElement: 'HTMLElement',
  editorContainer: 'HTMLElement',
  element: 'HTMLElement',
  itemsElement: 'HTMLElement',
  liveRegion: 'HTMLElement',
  overviewElement: 'HTMLElement',
  paletteElement: 'HTMLElement',
  signal: 'AbortSignal',
  xml: 'string',
  jsonText: 'string',
  fileText: 'string',
  searchText: 'string',
  token: 'string',
  useCallback: react('useCallback'),
  useEffect: react('useEffect'),
  useMemo: react('useMemo'),
  useRef: react('useRef'),
  useState: react('useState')
}

const serviceGraph =
  '{ nodes: { id: string; label: string; data: Service }[]; edges: { id: string; source: string; target: string; data: Call }[] }'

/** Types that differ from page to page. They win over the snippets above. */
export const pages = {
  'blog/posts/moving-a-read-only-graph-from-react-flow.md': {
    Service: "{ label: string; status: 'ok' | 'slow' | 'down' }",
    Edge: anyRecord,
    // The node of React Flow, not of the browser.
    'Node<Data>': '{ id: string; selected?: boolean; data: Data }',
    nodes: 'Node<Service>[]',
    edges: 'Edge[]',
    fromReactFlow:
      "(nodes: Node<Service>[], edges: Edge[]) => import('@graphspotlight/core').RawGraph<Service>"
  },
  'docs/concepts/engine-lifecycle.md': { status: 'HTMLElement' },
  'docs/concepts/structural-layouts.md': {
    Entry: '{ folder?: string; lines: number }'
  },
  // The same records in every recipe, so that a wrong field is an error.
  'docs/guides/common-tasks.md': {
    Service:
      "{ id: string; name: string; team: string; status: 'ok' | 'slow' | 'down' }",
    Call: '{ requests: number }',
    Person:
      '{ id: string; name: string; role: string; managerId: string | null }',
    services: 'Service[]',
    people: 'Person[]',
    graph: serviceGraph,
    more: serviceGraph,
    engine: "import('@graphspotlight/engine').GraphEngine<Service, Call>",
    renderer:
      "import('@graphspotlight/renderer').CanvasGraphRenderer<Service, Call>",
    dark: 'boolean',
    team: 'string | undefined',
    collapsed: 'ReadonlySet<string>',
    parentOf: 'Map<string, string>',
    view: "import('react').RefObject<import('@graphspotlight/react').GraphRef<Service, Call> | null>",
    openDetails: '(id: unknown, data: unknown) => void',
    highlightNeighbors: '(id: string | null) => void'
  },
  // Nuxt imports these by itself.
  'docs/getting-started/nuxt.md': {
    defineEventHandler: '<Data>(handler: () => Data) => () => Data',
    useFetch: "(url: string) => Promise<{ data: import('vue').Ref<any> }>",
    shallowRef: "typeof import('vue').shallowRef",
    onMounted: "typeof import('vue').onMounted",
    onBeforeUnmount: "typeof import('vue').onBeforeUnmount"
  },
  'docs/guides/csv-import.md': {
    mapPage: `(page: unknown) => { services: ${anyRecord}[]; links: ${anyRecord}[] }`
  },
  'docs/guides/geographic-infrastructure.md': { ServiceData: anyRecord },
  'docs/guides/gexf-exchange.md': {
    result:
      "Extract<import('@graphspotlight/adapter-gexf').GexfParseResult, { ok: true }>"
  },
  'docs/guides/graphml-exchange.md': {
    result:
      "Extract<import('@graphspotlight/adapter-graphml').GraphMlParseResult, { ok: true }>"
  },
  'docs/guides/npm-time-machine.md': {
    Installed:
      "{ spans: readonly import('@graphspotlight/react').GraphTimeSpan[] }"
  },
  'docs/migrations/cytoscape.md': {
    fromCytoscape: `<Data>(elements: unknown[]) => import('@graphspotlight/core').RawGraph<Data>`
  },
  'docs/migrations/gojs.md': {
    diagram: `{ findNodeForKey(key: unknown): { actualBounds: { center: ${point} } } | null }`,
    fromGoJS: `(nodes: ${anyRecord}[], links: ${anyRecord}[], options: { position(node: ${anyRecord}): ${point} | undefined }) => { graph: ${rawGraph}; groups: import('@graphspotlight/engine').GraphViewGroup[] }`,
    model: `{ nodeDataArray: ${anyRecord}[]; linkDataArray: ${anyRecord}[] }`
  },
  'docs/migrations/sigma.md': {
    fromSigma: `(graph: unknown) => ${rawGraph}`,
    graph: "import('graphology').default"
  },
  'docs/migrations/yfiles.md': {
    fromYFiles: `<Data>(graph: unknown, options: { nodeId(node: ${anyRecord}): string; keepPositions?: boolean }) => { graph: import('@graphspotlight/core').RawGraph<Data>; groups: import('@graphspotlight/engine').GraphViewGroup[]; skippedEdges: unknown[] }`,
    graphComponent: '{ graph: unknown }'
  },
  'packages/adapter-neo4j/README.md': {
    driver:
      "{ executeQuery: (cypher: string) => Promise<import('@graphspotlight/adapter-neo4j').Neo4jResult> }"
  },
  'packages/core/README.md': {
    services: `${anyRecord}[]`,
    dependencies: `${anyRecord}[]`
  },
  'packages/engine/README.md': {
    store: "import('@graphspotlight/core').GraphStore<any, any>"
  },
  'packages/interactions/README.md': {
    snapshot: "import('@graphspotlight/renderer').RenderSnapshot<any, any>"
  }
}

/** Functions and values of the app that no type can check. */
export const app = `
  ReactFlow ServiceCard appFilterCodecs appGestureActive appOwnedMap
  appOwnedOverlayHost attributes binding callers canOpenMenu cellLegend
  context contourLegend coreKey createRenderer dagre defaultEdgeOptions
  dependents drag elements exploration fetchNeighbors filterCodecIds
  fontRevision from graphMlCompoundSample graphology groups groupsHost
  imageCache inspect inspectEdge inspectPointer labels legendStatus
  loadNeighbors loadNetwork loadedNeighbors loadedRevision mailer map
  measureReferenceLabel mode moveCamera myApi nextFilters nextState
  nextVisibleGraph onEdgesChange onNodesChange openMenu otherFilters removeEdge
  outerKey overlayHost positions previousOverview refreshData
  renderBreadcrumb renderNodes replay restart resultsHost retainedPositions
  reviewSplit rules saveText screenPointFromEvent scrollPage selected
  setDetails setSelected showApplicationMenu showError showFullView
  showIssues showMessage showNodeMenu showSelection showSourceDetails
  showTooltip sizes slider span styleRules subscribeToAnnotationChanges
  theme to updateAnnotation updateCounter viewSwitchButton visibleGraph
`
  .trim()
  .split(/\s+/)
