import { differentEdges, differentPlaces } from './changed-places.js'
import type {
  RenderLabel,
  RenderNode,
  RenderSnapshot,
  ResolvedTheme
} from './contract.js'
import type {
  CanvasNodeVisual,
  CanvasVisualRuntime,
  ResolvedCanvasVisuals
} from './custom-visuals.js'
import { hasNodeDecorations } from './node-decorations.js'
import { parseOpaqueColor } from './opaque-color.js'
import { recordChanges } from './record-changes.js'

/** The drawing of a node with a card: nothing. */
export interface CardVisual<N, E> extends CanvasNodeVisual<N, E> {
  readonly isCard?: true
}

/** They do not reach the canvas, or only through the nodes and edges. */
const NOT_DRAWN = new Set(['version', 'sourceVersion', 'nodes'])
/** What a moving picture of the canvas takes from any camera. */
const OF_THE_CAMERA = new Set(['viewport', 'displayDetail'])
/** What a card shows itself. The canvas draws neither body nor label below it. */
const CONTENTS = new Set(['data', 'attributes', 'label'])
/** Edges end at the box of a card, whatever its border looks like. */
const LOOK_OF_THE_BODY = new Set([
  'fill',
  'stroke',
  'strokeWidth',
  'haloWidth',
  'opacity'
])
/** What a line can change without another shape. */
const LOOK_OF_A_LINE = new Set([
  'stroke',
  'strokeWidth',
  'opacity',
  'haloWidth',
  'arrow'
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

/**
 * Edges whose new look covers the old one, by their place, such as the one under
 * the pointer. Drawing them on top is enough then. Null if anything else changes.
 */
export function coveringEdges<N, E>(
  before: RenderSnapshot<N, E>,
  after: RenderSnapshot<N, E>,
  visuals: ResolvedCanvasVisuals<N, E> | null
): readonly number[] | null {
  if (!drawsTheSame({ ...before, edges: after.edges }, after, visuals, true))
    return null
  const nodes = differentPlaces(before.nodes, after.nodes)
  const places = nodes && differentEdges(before, after, nodes)
  if (!places) return null
  const old = recordChanges(before.edges),
    now = recordChanges(after.edges)
  const covering: number[] = []
  for (const place of places) {
    const a = old.changed.get(place) ?? old.base[place],
      b = now.changed.get(place) ?? now.base[place]
    if (isSame(a, b, CONTENTS, 3)) continue
    if (
      !isSame({ ...a, style: null }, { ...b, style: null }, CONTENTS, 2) ||
      !isSame(a.style, b.style, LOOK_OF_A_LINE, 2) ||
      b.style.opacity !== 1 ||
      !parseOpaqueColor(b.style.stroke) ||
      b.style.strokeWidth < a.style.strokeWidth ||
      (b.style.haloWidth ?? 0) < (a.style.haloWidth ?? 0) ||
      (b.style.arrow?.size ?? 0) < (a.style.arrow?.size ?? 0)
    )
      return null
    covering.push(place)
  }
  const { raised } = now
  // Raised ones in their order, above all others.
  return covering.sort((a, b) => raised.indexOf(a) - raised.indexOf(b))
}

const known = new WeakMap<object, boolean>()

/** Asked in each frame of a move, for a list that stays the same then. */
export function hasNames(labels: RenderSnapshot['labels']): boolean {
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

/** Graph units between the name and the border of the box in a file. */
const PICTURE_PADDING = 8

/**
 * The graph as a file shows it. Cards are elements of the page, so boxes of the
 * same size with the names of the nodes take their place. Returns the snapshot
 * itself if it has no cards.
 */
export function withCardPictures<N, E>(
  snapshot: RenderSnapshot<N, E>,
  runtime: CanvasVisualRuntime<N, E>
): RenderSnapshot<N, E> {
  const visualOf = runtime['options'].node
  const labels: RenderLabel[] = []
  const nodes = snapshot.nodes.map((node) => {
    const visual: CardVisual<N, E> | null | undefined =
      node.style.visible && visualOf ? visualOf(node, snapshot) : null
    if (!visual?.isCard) return node
    const picture = pictureOf(node, snapshot.theme)
    runtime.cardPictures.add(picture)
    labels.push(nameOf(node, snapshot.theme))
    return picture
  })
  return labels.length > 0
    ? { ...snapshot, nodes, labels: [...snapshot.labels, ...labels] }
    : snapshot
}

/** A box in the color of the node. Without a measured size, the node itself. */
function pictureOf<N>(node: RenderNode<N>, theme: ResolvedTheme) {
  const { style } = node
  if (node.boundary !== 'rectangle') return { ...node }
  return {
    ...node,
    style: {
      ...style,
      shape: 'rounded-rect' as const,
      fill: theme.backgroundColor,
      // The outline of a dot has the color of the page.
      stroke: style.stroke === theme.node.stroke ? style.fill : style.stroke,
      strokeWidth: Math.max(1.5, style.strokeWidth)
    }
  }
}

/** The name fills the box and grows with it. */
function nameOf(node: RenderNode, theme: ResolvedTheme): RenderLabel {
  const { id, key, position, size, style } = node
  const { label, backgroundColor } = theme
  const lineHeight = label.lineHeight ?? label.fontSize * 1.2
  const isBox = node.boundary === 'rectangle'
  return {
    id: `node:${key}:label`,
    ownerType: 'node',
    ownerId: id,
    ownerKey: key,
    text: node.label ?? String(id),
    position,
    ...(isBox && { scalesWithZoom: true }),
    style: {
      ...label,
      visible: true,
      fill: faded(label.fill, backgroundColor, style.opacity),
      ...(isBox && {
        placement: 'inside',
        maxWidth: Math.max(1, size.width - 2 * PICTURE_PADDING),
        maxLines: Math.max(
          1,
          Math.floor((size.height - PICTURE_PADDING) / lineHeight)
        )
      })
    }
  }
}

/** The name of a node that fades still has to be readable. */
function faded(color: string, behind: string, opacity: number): string {
  const from = parseOpaqueColor(behind),
    to = parseOpaqueColor(color)
  if (opacity >= 1 || !from || !to) return color
  const share = Math.max(0.6, opacity)
  return `rgb(${to.map((part, i) => Math.round(from[i] + (part - from[i]) * share)).join()})`
}

const isSameCard = <N, E>(
  before: RenderNode<N>,
  after: RenderNode<N>,
  visuals: ResolvedCanvasVisuals<N, E> | null
): boolean =>
  isCard(visuals, before.key) &&
  isSame({ ...before, style: null }, { ...after, style: null }, CONTENTS, 2) &&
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
