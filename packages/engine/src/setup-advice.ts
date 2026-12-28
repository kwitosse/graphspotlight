// Texts for mistakes while setting a graph up. Few apps need them, so the others
// do not download them.
import type { RawGraphInput } from '@graphspotlight/core'

/** Long enough for a page that is still loading its styles. */
const HOST_CHECK_DELAY_MS = 1500

/** `warn` comes from the caller, so that this file imports no code. */
export function warnFlatHost(
  warn: (message: string) => void,
  isFlat: () => boolean
): void {
  setTimeout(() => {
    if (isFlat())
      warn(
        'has no room to draw: its element is 0 pixels high. Give it or its parent a height, for example style={{ height: 400 }}. "height: 100%" only works when every element around it has a height.'
      )
  }, HOST_CHECK_DELAY_MS)
}

export const MISSING_GRAPH =
  'got no graph and stays empty until it gets one. Pass graph={{ nodes, edges }}, and { nodes: [], edges: [] } while data loads.'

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

/** Graphs are uniform, so a few items are enough. */
const CHECKED_ITEMS = 20

export function warnIgnoredFields(
  warn: (message: string) => void,
  graph: RawGraphInput
): void {
  if ('links' in graph && graph.edges === undefined)
    warn(
      'ignores the field "links" of the graph. The list of edges is called "edges".'
    )
  const check = (item: unknown, isNode: boolean) => {
    if (typeof item !== 'object' || item === null) return
    const warnField = (field: string, advice: string) =>
      warn(
        `ignores the field "${field}" of ${isNode ? 'a node' : 'an edge'}. ${advice}`
      )
    if (isNode && 'x' in item && !('position' in item))
      warnField('x', 'Pass the place of a node as position: { x, y }.')
    for (const field of LOOK_FIELDS)
      if (field in item)
        warnField(
          field,
          'Put your own fields into "data" and set the look with style rules (styleRules).'
        )
    if (!('label' in item))
      for (const field of NAME_FIELDS)
        if (field in item)
          warnField(field, 'The text to show is called "label".')
  }
  for (const items of [graph.nodes, graph.edges] as unknown[])
    if (Array.isArray(items))
      for (const item of items.slice(0, CHECKED_ITEMS))
        check(item, items === graph.nodes)
}
