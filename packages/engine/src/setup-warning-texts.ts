import type { RawGraphInput, SkippedEdge } from '@graphspotlight/core'
import { warnOnce } from '@graphspotlight/renderer/internal'

/** Fields that other graph libraries read from a node or an edge. */
const LOOK_FIELDS = [
  'color',
  'fill',
  'stroke',
  'style',
  'shape',
  'size',
  'radius',
  'width',
  'height'
]
/** Text that other libraries draw. A node without a label shows no name here. */
const NAME_FIELDS = ['name', 'title', 'caption']

/**
 * Warns once per field about a node or edge field that has no effect here, but
 * that people know from other libraries. The graph would look wrong for no
 * visible reason.
 */
export function warnIgnoredFields(
  graph: RawGraphInput,
  /** How many nodes and edges to look at. */
  count: number
): void {
  if ('links' in graph && graph.edges === undefined)
    warnOnce(
      'ignores the field "links" of the graph. The list of edges is called "edges".'
    )
  check('node', graph.nodes, count)
  check('edge', graph.edges, count)
}

/** An app often mounts the graph while its data is still loading. */
export function warnMissingGraph(): void {
  warnOnce(
    'got no graph and stays empty until it gets one. Pass graph={{ nodes, edges }}, and { nodes: [], edges: [] } while data loads.'
  )
}

/** Above that, a size is more likely a number of the app than a width. */
const LARGE_SIZE = 1000

/** Fields that set the look, unless their value is of no use. */
function hasEffect(
  kind: 'node' | 'edge',
  field: string,
  item: object
): boolean {
  const value: unknown = (item as Record<string, unknown>)[field]
  if (value === undefined) return true
  if (field === 'color') return typeof value === 'string'
  if (kind === 'edge' || field !== 'size' || typeof value !== 'number')
    return false
  if (value > LARGE_SIZE)
    warnOnce(
      `draws a node ${value} units wide, because "size" is the width of a node. Put a number that means something else into "data".`
    )
  return true
}

function check(kind: 'node' | 'edge', items: unknown, count: number): void {
  // The store reports anything that is no list of objects.
  if (!Array.isArray(items)) return
  for (const item of items.slice(0, count) as unknown[]) {
    if (typeof item !== 'object' || item === null) continue
    const warn = (field: string, advice: string) =>
      warnOnce(
        `ignores the field "${field}" of ${kind === 'node' ? 'a node' : 'an edge'}. ${advice}`
      )
    if (kind === 'node' && 'x' in item && !('position' in item))
      warn('x', 'Pass the place of a node as position: { x, y }.')
    for (const field of LOOK_FIELDS)
      if (field in item && !hasEffect(kind, field, item))
        warn(
          field,
          'Put your own fields into "data" and set the look with style rules (styleRules).'
        )
    if (!('label' in item))
      for (const field of NAME_FIELDS)
        if (field in item) warn(field, 'The text to show is called "label".')
  }
}

export function warnFlatHost(): void {
  warnOnce(
    'has no room to draw: its element is 0 pixels high. Give it or its parent a height, for example style={{ height: 400 }}. "height: 100%" only works when every element around it has a height.'
  )
}

export function warnSkippedEdges(skipped: readonly SkippedEdge[]): void {
  warnOnce(
    `skipped ${skipped.length} invalid ${skipped.length === 1 ? 'edge' : 'edges'}. ${skipped[0].issues[0].message}`
  )
}

export function warnMissingLayout(): void {
  globalThis.console?.warn(
    'runLayout() did nothing, because this graph has no layout. ' +
      'Pass `layout`, call engine.startLayout(layout), or arrange the nodes ' +
      'automatically with startInitialLayout(engine, { rearrange: true }).'
  )
}

/** A renderer of the app draws with its own options. */
export function warnUnusedDrawing(prop: 'labels' | 'visuals'): void {
  warnOnce(
    `ignores the \`${prop}\` prop next to \`rendererFactory\`. Pass it to the renderer that the factory creates.`
  )
}
