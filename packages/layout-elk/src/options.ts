import type { GraphId } from '@graphspotlight/core'
import type { ObstaclePortSide } from '@graphspotlight/layouts'

export type ElkLayoutOptionValue = string | number | boolean

/** Options of ELK Layered that applications often need. */
export interface ElkCommonLayoutOptions {
  /** Width divided by height that wrapping and packing aim for. */
  readonly 'elk.aspectRatio'?: number
  /** Splits a long chain of ranks into several rows. */
  readonly 'elk.layered.wrapping.strategy'?:
    'OFF' | 'SINGLE_EDGE' | 'MULTI_EDGE'
  /** Which input order ELK keeps where it can. */
  readonly 'elk.layered.considerModelOrder.strategy'?:
    'NONE' | 'NODES_AND_EDGES' | 'PREFER_EDGES' | 'PREFER_NODES'
  readonly 'elk.layered.layering.strategy'?:
    | 'NETWORK_SIMPLEX'
    | 'LONGEST_PATH'
    | 'LONGEST_PATH_SOURCE'
    | 'COFFMAN_GRAHAM'
    | 'STRETCH_WIDTH'
    | 'MIN_WIDTH'
  readonly 'elk.layered.nodePlacement.strategy'?:
    'SIMPLE' | 'LINEAR_SEGMENTS' | 'BRANDES_KOEPF' | 'NETWORK_SIMPLEX'
  /** Tries more often to avoid crossings. Default 7. */
  readonly 'elk.layered.thoroughness'?: number
  /** Lets edges that arrive or leave together share a line. */
  readonly 'elk.layered.mergeEdges'?: boolean
  readonly 'elk.separateConnectedComponents'?: boolean
  readonly 'elk.spacing.componentComponent'?: number
  /** For one node: put it into the first or the last rank. */
  readonly 'elk.layered.layering.layerConstraint'?:
    'NONE' | 'FIRST' | 'FIRST_SEPARATE' | 'LAST' | 'LAST_SEPARATE'
}

/**
 * ELK options by their id. The common ones complete in an editor. All others
 * that start with `elk.` work too:
 * https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html
 *
 * ELK ignores ids and values that it does not know.
 */
export type ElkLayoutOptionValues = ElkCommonLayoutOptions &
  Readonly<Partial<Record<`elk.${string}`, ElkLayoutOptionValue>>>

/** The place on a node where one end of an edge attaches. */
export interface ElkPortPlace {
  readonly side: ObstaclePortSide
  /** Position along the side, 0 to 1 from the top or the left. Default 0.5. */
  readonly offset?: number
}

export interface ElkPortPlaces {
  readonly source?: ObstaclePortSide | ElkPortPlace
  readonly target?: ObstaclePortSide | ElkPortPlace
}

/** Finds the fixed ends of an edge, or undefined when ELK may choose both. */
export type ElkPortResolver = (edgeId: GraphId) => ElkPortPlaces | undefined

/** The adapter sets these itself and reads the answer accordingly. */
const OWNED: Readonly<Record<string, string>> = {
  'elk.algorithm': 'This adapter supports ELK Layered only.',
  'elk.direction': 'Use the direction option.',
  'elk.edgeRouting': 'Use the edgeRouting option.',
  'elk.hierarchyHandling': 'The adapter sets it for open groups.',
  'elk.json.edgeCoords': 'The adapter reads root coordinates.',
  'elk.json.shapeCoords': 'The adapter reads root coordinates.',
  'elk.portConstraints': 'Use the ports option.',
  'elk.port.side': 'Use the ports option.'
}

/** ELK options as it takes them, or an error for those the adapter owns. */
export function readElkOptions(
  values: ElkLayoutOptionValues | undefined
): Record<string, string> {
  const result: Record<string, string> = {}
  if (values === undefined) return result
  if (values === null || typeof values !== 'object')
    throw new TypeError('ELK layout options must be an object.')
  for (const [id, value] of Object.entries(values)) {
    if (value === undefined) continue
    if (!id.startsWith('elk.'))
      throw new TypeError(
        `ELK layout option ${JSON.stringify(id)} must start with "elk.".`
      )
    if (Object.hasOwn(OWNED, id))
      throw new TypeError(`ELK layout option "${id}" is fixed. ${OWNED[id]}`)
    if (
      !['string', 'number', 'boolean'].includes(typeof value) ||
      (typeof value === 'number' && !Number.isFinite(value))
    )
      throw new TypeError(
        `ELK layout option "${id}" must be a string, a finite number or a boolean.`
      )
    result[id] = String(value)
  }
  return result
}

const SIDES: Readonly<Record<ObstaclePortSide, string>> = {
  top: 'NORTH',
  right: 'EAST',
  bottom: 'SOUTH',
  left: 'WEST'
}

export interface ElkRequestPort {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly layoutOptions: Readonly<Record<string, string>>
}

/** A port as ELK takes it, at an exact place on a node of this size. */
export function elkPort(
  nodeId: string,
  place: ObstaclePortSide | ElkPortPlace,
  { width, height }: { readonly width: number; readonly height: number }
): ElkRequestPort {
  const { side, offset = 0.5 } =
    typeof place === 'string' ? { side: place } : place
  if (!Object.hasOwn(SIDES, side))
    throw new TypeError(
      'ELK layout port side must be "top", "right", "bottom" or "left".'
    )
  if (!(offset >= 0 && offset <= 1))
    throw new RangeError('ELK layout port offset must be from 0 to 1.')
  const upright = side === 'left' || side === 'right'
  return {
    id: `${nodeId}:${side}:${String(offset)}`,
    width: 0,
    height: 0,
    x: upright ? (side === 'left' ? 0 : width) : width * offset,
    y: upright ? height * offset : side === 'top' ? 0 : height,
    layoutOptions: { 'elk.port.side': SIDES[side] }
  }
}
