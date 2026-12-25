import type { RawGraphInput } from '@graphspotlight/core'

import type { EngineState } from './engine-state.js'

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
const EDGE_ENDS = { from: 'source', to: 'target' }
/** Graphs are uniform, so a few items are enough and cost nothing. */
const CHECKED_ITEMS = 20
const warned = new Set<string>()

function warnOnce(key: string, message: string): void {
  if (warned.has(key)) return
  warned.add(key)
  console.warn(message)
}

/**
 * Warns once per field about a node or edge field that has no effect here, but
 * that people know from other libraries. The graph would look wrong for no
 * visible reason.
 */
export function warnIgnoredFields(graph: RawGraphInput): void {
  check('node', graph.nodes)
  check('edge', graph.edges)
}

function check(kind: 'node' | 'edge', items: unknown): void {
  // The store reports anything that is no list of objects.
  if (!Array.isArray(items)) return
  for (const item of items.slice(0, CHECKED_ITEMS) as unknown[]) {
    if (typeof item !== 'object' || item === null) continue
    const warn = (field: string, advice: string) =>
      warnOnce(
        `${kind}.${field}`,
        `GraphSpotlight ignores the field "${field}" of ${kind === 'node' ? 'a node' : 'an edge'}. ${advice}`
      )
    if (kind === 'node' && 'x' in item && !('position' in item))
      warn('x', 'Pass the place of a node as position: { x, y }.')
    for (const field of LOOK_FIELDS)
      if (field in item)
        warn(
          field,
          'Put your own fields into "data" and set the look with style rules (styleRules).'
        )
    if (kind === 'edge')
      for (const [field, name] of Object.entries(EDGE_ENDS))
        if (field in item && !(name in item))
          warn(field, `The field is called "${name}".`)
  }
}

/** Long enough for a page that is still loading its styles. */
const HOST_CHECK_DELAY_MS = 1500

/**
 * Warns when the host has a width, but no height, some time after mounting.
 * A hidden host has neither, and stays silent.
 */
export function warnFlatHost<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  container: HTMLElement
): void {
  // The empty Canvas can keep a host without a height one pixel tall.
  const isFlat = () => container.clientWidth > 1 && container.clientHeight <= 1
  if (typeof document === 'undefined' || !isFlat()) return
  const owner = runtime.mountOwner
  setTimeout(() => {
    if (runtime.mountOwner !== owner || !isFlat()) return
    warnOnce(
      'height',
      'GraphSpotlight has no room to draw: its element is 0 pixels high. Give it a height, for example style={{ height: 400 }}. "height: 100%" only works when every element around it has a height.'
    )
  }, HOST_CHECK_DELAY_MS)
}
