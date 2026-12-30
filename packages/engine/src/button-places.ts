import type { GraphLayerContext } from '@graphspotlight/renderer'
import { nodeBodyExtent } from '@graphspotlight/renderer/internal'
import { TARGET_PIXELS, type CollapseControl } from './collapse-control.js'

interface Box {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

const MAX_NUDGE = 8
const MAX_CONTROLS = 300

/**
 * Moves the button of a closed group or branch a little when the button of an
 * open group covers its edge. Both then keep a full click target. Buttons that
 * lie further over each other stay: a large step would look like a jump.
 */
function makeRoom(
  { x, y }: { readonly x: number; readonly y: number },
  fixed: readonly { readonly x: number; readonly y: number }[]
): { x: number; y: number } {
  for (const other of fixed) {
    const [dx, dy] = [x - (other.x + TARGET_PIXELS / 2), y - other.y]
    const [overX, overY] = [dx, dy].map(
      (distance) => TARGET_PIXELS - Math.abs(distance)
    ) as [number, number]
    const over = Math.min(overX, overY)
    if (over <= 0 || over > MAX_NUDGE) continue
    if (overX <= overY) x += Math.sign(dx) * overX
    else y += Math.sign(dy) * overY
  }
  return { x, y }
}

/** The visible sign of a button. The click target around it is larger. */
function signBox(x: number, y: number, text: string): Box {
  const half = Math.max(16, text.length * 6.5 + 10) / 2
  return { left: x - half, right: x + half, top: y - 8, bottom: y + 8 }
}
const overlap = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** With more nodes in view, names are too small a part of it to look at all. */
const MAX_NAMES = 1_000

/**
 * About where the names below the nodes will show. Of two that overlap, only the
 * more important one counts, as in the labels themselves.
 */
function nameBoxes<N, E>(layer: GraphLayerContext<N, E>): Box[] {
  const { viewport, snapshot } = layer
  const { nodes, edges } = snapshot
  const byKey = new Map(nodes.map((node) => [node.key, node]))
  const names: {
    key: string
    priority: number
    size: number
    box: Box
  }[] = []
  for (const label of snapshot.labels) {
    if (
      label.ownerType !== 'node' ||
      label.layoutCenter ||
      label.style.placement === 'inside'
    )
      continue
    const node = byKey.get(label.ownerKey)
    if (!node) continue
    const { x, y } = layer.worldToScreen(node.position)
    if (
      x < -100 ||
      y < -100 ||
      x > viewport.width + 100 ||
      y > viewport.height + 100
    )
      continue
    if (names.length >= MAX_NAMES) return []
    const { fontSize, priority = 0 } = label.style
    const extent = nodeBodyExtent(node)
    const half = (label.text.length * fontSize) / 4 + 3
    const top = y + extent.y * viewport.zoom + fontSize * 0.75
    names.push({
      key: node.key,
      priority,
      size: extent.x * extent.y,
      box: {
        left: x - half,
        right: x + half,
        top,
        bottom: top + fontSize * 1.5
      }
    })
  }
  const counts = new Map<string, number>()
  for (const { sourceKey, targetKey } of edges)
    for (const key of [sourceKey, targetKey])
      counts.set(key, (counts.get(key) ?? 0) + 1)
  names.sort(
    (one, other) =>
      other.priority - one.priority ||
      other.size - one.size ||
      (counts.get(other.key) ?? 0) - (counts.get(one.key) ?? 0)
  )
  const shown: Box[] = []
  for (const { box } of names)
    if (!shown.some((other) => overlap(other, box))) shown.push(box)
  return shown
}

/**
 * A button that would cover the name of another node goes to the other side of
 * its node, or shows only its sign. Where even that has no room, there is no
 * button until someone zooms in, or points at the node or selects it.
 */
function avoidNames<Id>(
  control: CollapseControl<Id>,
  /** Where names and the buttons before this one are. */
  taken: readonly Box[],
  isActive: boolean
): CollapseControl<Id> | null {
  const { x, y, text, node } = control
  if (!node) return { ...control, shown: text }
  const sides = node.x === x ? [x] : [x, 2 * node.x - x]
  const sign = text.slice(0, 1)
  for (const shown of [text, sign])
    for (const side of sides) {
      const box = signBox(side, y, shown)
      if (!taken.some((other) => overlap(other, box)))
        return { ...control, x: side, shown }
    }
  // It says that something runs or went wrong.
  const isNews = sign === '…' || sign === '!'
  return isNews || isActive ? { ...control, shown: sign } : null
}

/** Which buttons show, and where, so that they leave the names readable. */
export function placeControls<Id, N, E>(
  layer: GraphLayerContext<N, E>,
  all: readonly CollapseControl<Id>[],
  isFocused: (key: string) => boolean
): readonly CollapseControl<Id>[] {
  const { width, height } = layer.viewport
  const controls = all
    .filter(
      ({ x, y }) =>
        x >= -TARGET_PIXELS &&
        y >= -TARGET_PIXELS &&
        x <= width + TARGET_PIXELS &&
        y <= height + TARGET_PIXELS
    )
    .slice(0, MAX_CONTROLS)
  if (controls.length === 0) return controls
  const fixed = controls.filter(({ align }) => align === 'start')
  const taken = nameBoxes(layer)
  const { hoveredNodeId, focusedNodeId, selectedNodeIds } =
    layer.snapshot.interaction
  const active = new Set([hoveredNodeId, focusedNodeId, ...selectedNodeIds])
  const placed: CollapseControl<Id>[] = []
  for (const control of controls) {
    const next =
      control.align === 'start'
        ? { ...control, shown: control.text }
        : avoidNames(
            { ...control, ...makeRoom(control, fixed) },
            taken,
            isFocused(control.key) ||
              (control.node !== undefined && active.has(control.node.id))
          )
    if (!next) continue
    const { text, shown, title } = next
    placed.push(shown === text ? next : { ...next, title: title ?? text })
    if (next.align === 'center') taken.push(signBox(next.x, next.y, shown!))
  }
  return placed
}
