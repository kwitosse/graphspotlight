import type { RenderNode, RenderSnapshot } from './contract.js'
import type {
  CanvasNodeVisual,
  ResolvedCanvasVisuals
} from './custom-visuals.js'

/** The drawing of a node with a card: nothing. */
export interface CardVisual<N, E> extends CanvasNodeVisual<N, E> {
  readonly isCard?: true
}

/** They do not reach the canvas, or only through the nodes and edges. */
const NOT_DRAWN = new Set(['version', 'sourceVersion', 'nodes'])
/** What a card shows itself. The canvas draws neither body nor label below it. */
const IN_THE_CARD = new Set(['data', 'attributes', 'label'])

/**
 * Whether only the contents of cards differ, so that the canvas can stay as it
 * is. False if nothing differs, because then something else asked for a paint.
 */
export function onlyCardContentsChanged<N, E>(
  before: RenderSnapshot<N, E>,
  after: RenderSnapshot<N, E>,
  visuals: ResolvedCanvasVisuals<N, E>
): boolean {
  const { nodes } = before
  return (
    nodes !== after.nodes &&
    nodes.length === after.nodes.length &&
    // Themes have colors inside of parts.
    isSame(before, after, NOT_DRAWN, 3) &&
    after.nodes.every(
      (node, i) => node === nodes[i] || isSameCard(nodes[i], node, visuals)
    )
  )
}

const isSameCard = <N, E>(
  before: RenderNode<N>,
  after: RenderNode<N>,
  visuals: ResolvedCanvasVisuals<N, E>
): boolean =>
  (visuals.nodes.get(before.key)?.definition as CardVisual<N, E> | undefined)
    ?.isCard === true && isSame(before, after, IN_THE_CARD, 2)

/** Compares plain records. `depth` says how many levels can be copies. */
function isSame(
  a: object,
  b: object,
  ignored?: ReadonlySet<string>,
  depth = 1
): boolean {
  const old = a as Record<string, unknown>
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.entries(b).every(([name, value]) => {
      const known = old[name]
      return (
        ignored?.has(name) ||
        Object.is(known, value) ||
        (depth > 1 &&
          typeof known === 'object' &&
          typeof value === 'object' &&
          known !== null &&
          value !== null &&
          isSame(known, value, undefined, depth - 1))
      )
    })
  )
}
