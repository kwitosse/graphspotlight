import type { RenderNode, RenderSnapshot } from './contract.js'
import type {
  CanvasNodeVisual,
  ResolvedCanvasVisuals
} from './custom-visuals.js'
import { hasNodeDecorations } from './node-decorations.js'

/** The drawing of a node with a card: nothing. */
export interface CardVisual<N, E> extends CanvasNodeVisual<N, E> {
  readonly isCard?: true
}

/** They do not reach the canvas, or only through the nodes and edges. */
const NOT_DRAWN = new Set(['version', 'sourceVersion', 'nodes'])
/** What a moving picture of the canvas takes from any camera. */
const OF_THE_CAMERA = new Set(['viewport', 'displayDetail'])
/** What a card shows itself. The canvas draws neither body nor label below it. */
const IN_THE_CARD = new Set(['data', 'attributes', 'label'])
/** Edges end at the box of a card, whatever its border looks like. */
const LOOK_OF_THE_BODY = new Set([
  'fill',
  'stroke',
  'strokeWidth',
  'haloWidth',
  'opacity'
])

/**
 * Whether only the contents of cards differ, so that the canvas can stay as it
 * is. False if nothing differs, because then something else asked for a paint.
 */
export function onlyCardContentsChanged<N, E>(
  before: RenderSnapshot<N, E>,
  after: RenderSnapshot<N, E>,
  visuals: ResolvedCanvasVisuals<N, E>
): boolean {
  return (
    (before.nodes !== after.nodes ||
      before.interaction !== after.interaction) &&
    drawsTheSame(before, after, visuals)
  )
}

/** Whether the canvas below cards needs no other paint for a new snapshot. */
export function drawsTheSame<N, E>(
  before: RenderSnapshot<N, E>,
  after: RenderSnapshot<N, E>,
  visuals: ResolvedCanvasVisuals<N, E> | null,
  /** Only the camera may differ too. */
  anyCamera = false
): boolean {
  const { nodes } = before
  const ignored = new Set(NOT_DRAWN)
  if (anyCamera) for (const name of OF_THE_CAMERA) ignored.add(name)
  // It decides which names come first. Its styles are in the nodes and edges.
  if (!hasNames(after.labels)) ignored.add('interaction')
  return (
    (nodes === after.nodes || nodes.length === after.nodes.length) &&
    // Themes have colors inside of parts.
    isSame(before, after, ignored, 3) &&
    (nodes === after.nodes ||
      after.nodes.every(
        (node, i) => node === nodes[i] || isSameCard(nodes[i], node, visuals)
      ))
  )
}

const known = new WeakMap<object, boolean>()

/** Asked in each frame of a move, for a list that stays the same then. */
function hasNames(labels: RenderSnapshot['labels']): boolean {
  let result = known.get(labels)
  if (result === undefined) {
    result = labels.some(({ style }) => style.visible)
    known.set(labels, result)
  }
  return result
}

export const isCard = <N, E>(
  visuals: ResolvedCanvasVisuals<N, E> | null,
  key: string
): boolean =>
  (visuals?.nodes.get(key)?.definition as CardVisual<N, E> | undefined)
    ?.isCard === true

const isSameCard = <N, E>(
  before: RenderNode<N>,
  after: RenderNode<N>,
  visuals: ResolvedCanvasVisuals<N, E> | null
): boolean =>
  isCard(visuals, before.key) &&
  isSame(
    { ...before, style: null },
    { ...after, style: null },
    IN_THE_CARD,
    2
  ) &&
  isSame(
    before.style,
    after.style,
    hasNodeDecorations(before.style) || hasNodeDecorations(after.style)
      ? undefined
      : LOOK_OF_THE_BODY,
    2
  )

/** Compares plain records. `depth` says how many levels can be copies. */
function isSame(
  a: object,
  b: object,
  ignored?: ReadonlySet<string>,
  depth = 1
): boolean {
  const old = a as Record<string, unknown>
  // Such as the width of a glow that only one of them has.
  const count = (record: object) => {
    const names = Object.keys(record)
    return ignored
      ? names.filter((name) => !ignored.has(name)).length
      : names.length
  }
  return (
    count(a) === count(b) &&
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
