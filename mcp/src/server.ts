import { McpServer, type CallToolResult } from '@modelcontextprotocol/server'
import {
  getUiCapability,
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE
} from '@modelcontextprotocol/ext-apps/server'
import { z } from 'zod'
import { version } from '../package.json'
import {
  changeGraph,
  describeGraph,
  followEdges,
  listEdges,
  unknownMarks,
  DIRECTIONS,
  LAYOUTS,
  LIMITS,
  META_KEY,
  readGraph,
  type Graph,
  type Payload,
  type Positions
} from './graph'

const VIEW = 'ui://graphspotlight/graph.html'
// Claude moves results above about 150,000 characters into a file, where the
// view cannot read them. Larger graphs are loaded by the view in parts.
const MAX_META = 100_000
const PART = 80_000
const MAX_STORED = 50

/** What only a server on the user's own computer can do. */
export interface LocalFeatures {
  readFile(options: {
    path: string
    color_by?: string | undefined
    size_by?: string | undefined
  }): Promise<{ graph: Graph; notes: string[] }>
  /** Writes a page for clients that cannot show the view. Returns its path. */
  savePage(payload: Payload): Promise<string>
}

export interface ServerOptions {
  viewHtml: string
  /** Without it, the server keeps no state and reads no files. */
  local?: LocalFeatures
}

const id = z.union([z.string(), z.number()])
const nodes = z.array(
  z.object({
    id: id.describe('Short and unique. Edges refer to it.'),
    label: z
      .string()
      .optional()
      .describe('Name in the picture. Keep it under 30 characters.'),
    group: z
      .string()
      .optional()
      .describe(
        'Category. The first 8 get a color and a legend, others are gray.'
      ),
    size: z.number().optional().describe('Importance, only if it matters.'),
    details: z
      .string()
      .optional()
      .describe('Facts that appear when the user clicks. One per line.')
  })
)
const edge = {
  source: id.describe('ID of a node'),
  target: id.describe('ID of a node'),
  label: z.string().optional().describe('One to three words, or leave it out')
}
const edges = z.array(
  z.object({
    ...edge,
    group: z
      .string()
      .optional()
      .describe('Kind of relationship. Gets a color and a legend as well.'),
    weight: z.number().optional().describe('Makes the line thicker')
  })
)
const layout = z
  .enum(LAYOUTS)
  .optional()
  .describe(
    'force (default) for networks and clusters, layers for processes, hierarchies and dependencies, rings for everything around one center, circle for small cycles, grid for an inventory'
  )
const direction = z
  .enum(DIRECTIONS)
  .optional()
  .describe(
    'For layers: TB from top to bottom (default), LR from left to right'
  )
const highlight = z
  .array(id)
  .optional()
  .describe('IDs of nodes to mark, for example the answer to a question')
const graphId = z
  .string()
  .describe('From the latest result. Every change returns a new one.')

export function createGraphServer({ viewHtml, local }: ServerOptions) {
  const server = new McpServer(
    { name: 'graphspotlight', title: 'GraphSpotlight', version },
    {
      instructions:
        'Shows interactive graphs in the chat. Use it whenever relationships are easier to see than to read: dependencies, architectures, processes, organizations, knowledge graphs, networks, links between people or topics.' +
        (local
          ? ' Change a graph that is already shown with update_graph instead of showing it anew.'
          : '')
    }
  )
  const stored = new Map<string, Payload>()
  const store = (graph: Graph, positions?: Positions): Payload => {
    const payload = {
      id: crypto.randomUUID().slice(0, 8),
      graph,
      ...(positions ? { positions } : {})
    }
    if (!local) return payload
    stored.set(payload.id, payload)
    if (stored.size > MAX_STORED) stored.delete(stored.keys().next().value!)
    return payload
  }
  const find = (id: string): Payload => {
    const payload = stored.get(id)
    if (payload) return payload
    throw new Error(
      `There is no graph ${id} anymore. Call show_graph with the whole graph.`
    )
  }

  async function answer(
    payload: Payload,
    notes: readonly string[]
  ): Promise<CallToolResult> {
    const { graph } = payload
    if (graph.nodes.length === 0) throw new Error('The graph has no nodes.')
    if (graph.nodes.length > LIMITS.nodes || graph.edges.length > LIMITS.edges)
      throw new Error(
        `At most ${LIMITS.nodes} nodes and ${LIMITS.edges} edges can be shown. Show a part or combine nodes.`
      )
    const lines = [
      `The graph "${graph.title}" is ready${local ? ` (graph_id: ${payload.id})` : ''}. ${describeGraph(graph)}`,
      ...notes
    ]
    const ui = getUiCapability(server.server.getClientCapabilities())
    if (ui)
      lines.push(
        'The user sees it in the chat and can zoom, search and click. Add a short explanation at most, and do not repeat the graph as text or as a diagram.'
      )
    else if (local)
      lines.push(
        `This client cannot show it in the chat. Tell the user to open this page in a browser: ${await local.savePage(payload)}`
      )
    else
      lines.push(
        'This client may not be able to show it. If the user sees no graph, describe it in words.'
      )
    const content = [{ type: 'text' as const, text: lines.join('\n') }]
    // The view has the arguments. There is nothing here that it could ask for.
    if (!local) return { content }
    const small = JSON.stringify(payload).length <= MAX_META
    return {
      content,
      _meta: { [META_KEY]: small ? payload : { id: payload.id } }
    }
  }

  registerAppResource(server, 'Graph view', VIEW, {}, async () => ({
    contents: [
      {
        uri: VIEW,
        mimeType: RESOURCE_MIME_TYPE,
        text: viewHtml,
        // The page contains everything it needs and connects to nothing.
        _meta: { ui: { prefersBorder: false } }
      }
    ]
  }))

  const annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  }
  const ui = { resourceUri: VIEW }

  registerAppTool(
    server,
    'show_graph',
    {
      title: 'Show a graph',
      description:
        'Shows nodes and edges as an interactive graph in the chat. The user can zoom, search, click a node for its details and ask about it. Use short labels and put longer facts into details.',
      inputSchema: z.object({
        title: z.string().describe('Short heading'),
        layout,
        direction,
        directed: z
          .boolean()
          .optional()
          .describe('false hides the arrows. Default: true'),
        nodes,
        edges,
        highlight
      }),
      annotations,
      _meta: { ui }
    },
    async (input) => {
      const graph = readGraph(input)
      const named = new Set(input.nodes.map(({ id }) => String(id).trim()))
      const extra = graph.nodes.filter(({ id }) => !named.has(id))
      return answer(store(graph), [
        ...unknownMarks(graph, input.highlight),
        ...(extra.length > 0
          ? [
              `These nodes were only mentioned in edges: ${extra
                .slice(0, 10)
                .map(({ id }) => id)
                .join(', ')}. If that is a typing error, show the graph again.`
            ]
          : [])
      ])
    }
  )
  if (!local) return server

  registerAppTool(
    server,
    'update_graph',
    {
      title: 'Change a graph',
      description:
        'Changes a graph from an earlier result and shows it again. In the force layout, known nodes stay in their place, so the user sees at once what is new. The other layouts are arranged again. Send only the changes.',
      inputSchema: z.object({
        graph_id: graphId,
        title: z.string().optional().describe('New heading'),
        set_nodes: nodes
          .optional()
          .describe('New nodes, or known ones with the fields that change'),
        add_edges: edges.optional(),
        remove_nodes: z
          .array(id)
          .optional()
          .describe('IDs. Their edges disappear as well'),
        remove_edges: z.array(z.object(edge)).optional(),
        highlight: highlight.describe(
          'IDs of nodes to mark. Replaces earlier marks. Default: the new nodes. [] marks nothing'
        ),
        layout,
        direction
      }),
      annotations,
      _meta: { ui }
    },
    async ({ graph_id, ...changes }) => {
      const before = find(graph_id)
      const { graph, notes } = changeGraph(before.graph, changes)
      return answer(store(graph, before.positions), notes)
    }
  )

  registerAppTool(
    server,
    'show_graph_file',
    {
      title: 'Show a graph from a file',
      description:
        "Shows a file on the user's computer as an interactive graph without reading it into the chat. Supports CSV and TSV with a header and one row per edge (columns such as source and target, or from and to), JSON with nodes and edges, Mermaid flowcharts, and text with lines like a -> b.",
      inputSchema: z.object({
        path: z.string().describe('Absolute path'),
        title: z.string().optional().describe('Default: the file name'),
        color_by: z
          .string()
          .optional()
          .describe('Node attribute for the colors, for example team'),
        size_by: z
          .string()
          .optional()
          .describe('Node attribute with numbers for the sizes'),
        layout,
        direction
      }),
      annotations,
      _meta: { ui }
    },
    async ({ title, layout, direction, ...options }) => {
      const { graph, notes } = await local.readFile(options)
      return answer(
        store({
          ...graph,
          ...(title ? { title } : {}),
          ...(layout ? { layout } : {}),
          ...(direction ? { direction } : {})
        }),
        [...notes, listEdges(graph)]
      )
    }
  )

  server.registerTool(
    'follow_edges',
    {
      title: 'Follow edges',
      description:
        'Answers questions about a graph that is already shown: what a node leads to, what leads to it, over how many steps, or the shortest path between two nodes. Then name the answer in one sentence and mark it. Returns IDs for the highlight of update_graph.',
      inputSchema: z.object({
        graph_id: graphId,
        from: id.describe('ID or label of the node to start from'),
        follow: z
          .enum(['outgoing', 'incoming', 'both'])
          .describe('outgoing goes with the arrows, incoming against them'),
        steps: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe('1 for direct neighbors only. Default: as far as possible'),
        to: id.optional().describe('Returns the shortest path to this node')
      }),
      annotations
    },
    async ({ graph_id, from, follow, steps, to }) => ({
      content: [
        {
          type: 'text',
          text: followEdges(find(graph_id).graph, String(from), {
            follow,
            steps: steps ?? Infinity,
            ...(to === undefined ? {} : { to: String(to) })
          })
        }
      ]
    })
  )

  const hidden = { ui: { resourceUri: VIEW, visibility: ['app' as const] } }
  registerAppTool(
    server,
    'load_graph',
    {
      title: 'Load a graph',
      description: 'Used by the graph view. Not for the assistant.',
      inputSchema: z.object({
        graph_id: graphId,
        offset: z.number().int().min(0)
      }),
      annotations,
      _meta: hidden
    },
    async ({ graph_id, offset }) => {
      const text = JSON.stringify(find(graph_id))
      return {
        content: [{ type: 'text', text: text.slice(offset, offset + PART) }],
        _meta: { [META_KEY]: { length: text.length } }
      }
    }
  )
  registerAppTool(
    server,
    'save_positions',
    {
      title: 'Remember positions',
      description: 'Used by the graph view. Not for the assistant.',
      inputSchema: z.object({
        graph_id: graphId,
        positions: z.record(z.string(), z.tuple([z.number(), z.number()]))
      }),
      annotations,
      _meta: hidden
    },
    async ({ graph_id, positions }) => {
      find(graph_id).positions = positions
      return { content: [{ type: 'text', text: 'Saved.' }] }
    }
  )
  return server
}
