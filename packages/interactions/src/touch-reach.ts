import type { Point } from '@graphspotlight/core'
import type { PickResult, ViewportState } from '@graphspotlight/renderer'
import { worldToScreen } from '@graphspotlight/renderer/internal'
import type {
  GraphInputPolicy,
  GraphPointerInput
} from './pointer-controller.js'

/** CSS pixels around a finger. With the reach of a small node, about 44 wide. */
const NEAR = 8
const FAR = 16
const DIRECTIONS = Array.from({ length: 8 }, (_, step) => ({
  x: Math.cos((step * Math.PI) / 4),
  y: Math.sin((step * Math.PI) / 4)
}))

/** How far a press may move and still count as a click. */
export const dragThreshold = (
  { dragThresholdPx }: Required<Pick<GraphInputPolicy, 'dragThresholdPx'>>,
  { pointerType }: GraphPointerInput
): number => (pointerType === 'touch' ? 2 * dragThresholdPx : dragThresholdPx)

type Item<N, E> = Extract<PickResult<N, E>, { type: 'node' | 'edge' }>

/**
 * What a person means who taps at a point. A finger covers more than a small
 * node, and edges run close to every node. So a node right beside the finger
 * wins over an edge below it, and an empty place takes what is closest.
 */
export function pickNearFinger<N, E>(
  pick: (point: Readonly<Point>) => PickResult<N, E> | null,
  point: Readonly<Point>,
  viewport: ViewportState
): PickResult<N, E> | null {
  const exact = pick(point)
  if (exact === null || exact.type === 'node') return exact
  const around = (radius: number) =>
    DIRECTIONS.map(({ x, y }) =>
      pick({ x: point.x + radius * x, y: point.y + radius * y })
    )
  const closest = (
    found: readonly (PickResult<N, E> | null)[],
    type: 'node' | 'edge'
  ): PickResult<N, E> | undefined => {
    let best: Item<N, E> | undefined
    let least = Infinity
    for (const item of found) {
      if (item?.type !== type) continue
      let distance = item.distance ?? 0
      if (item.type === 'node') {
        const { x, y } = worldToScreen(viewport, item.node.position)
        distance = Math.hypot(x - point.x, y - point.y)
      }
      if (distance >= least) continue
      least = distance
      best = item as Item<N, E>
    }
    if (!best) return undefined
    // The finger is beside the item, so it is not on one of its labels either.
    return {
      ...best,
      label: undefined,
      screenPoint: exact.screenPoint,
      worldPoint: exact.worldPoint
    } as PickResult<N, E>
  }
  const near = around(NEAR)
  const node = closest(near, 'node')
  if (node) return node
  if (exact.type === 'edge') return exact
  const far = around(FAR)
  return (
    closest(far, 'node') ??
    closest(near, 'edge') ??
    closest(far, 'edge') ??
    exact
  )
}
