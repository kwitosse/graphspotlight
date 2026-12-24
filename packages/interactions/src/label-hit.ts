import type { LabelHit } from '@graphspotlight/renderer'

/**
 * Target metadata changes matter even while the owner remains hovered.
 *
 * @internal
 */
export function sameLabelHit(
  a: LabelHit | undefined,
  b: LabelHit | undefined
): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.id === b.id &&
    a.ownerType === b.ownerType &&
    a.ownerId === b.ownerId &&
    a.ownerKey === b.ownerKey &&
    a.text === b.text &&
    a.position.x === b.position.x &&
    a.position.y === b.position.y &&
    a.bounds.left === b.bounds.left &&
    a.bounds.right === b.bounds.right &&
    a.bounds.top === b.bounds.top &&
    a.bounds.bottom === b.bounds.bottom &&
    Object.keys({ ...a.style, ...b.style }).every(
      (key) =>
        a.style[key as keyof typeof a.style] ===
        b.style[key as keyof typeof b.style]
    )
  )
}
