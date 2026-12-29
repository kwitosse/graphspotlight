/**
 * Where the items of a graph stood before some of them were removed. All that
 * is known by place stays usable with it.
 */
export interface PlaceShift {
  /** The base before. */
  readonly from: object
  /** The base of the items that are left. */
  readonly base: object
  /** The place before, by the new one. -1 for an item that was not there. */
  readonly old: Int32Array
  /** Places before of the items that are gone, in rising order. */
  readonly removed: readonly number[]
}

const shifts = new WeakMap<object, PlaceShift>()

export function shiftTo(base: object): PlaceShift | undefined {
  return shifts.get(base)
}

/** Only the last one stays. A chain of them would never be freed. */
export function recordShift(shift: PlaceShift): void {
  shifts.delete(shift.from)
  shifts.set(shift.base, shift)
}

/** Places before of all items that are left. */
export function placesLeft(
  count: number,
  removed: readonly number[]
): Int32Array {
  const old = new Int32Array(count - removed.length)
  let next = 0
  let at = 0
  for (let place = 0; place < count; place++)
    if (removed[next] === place) next++
    else old[at++] = place
  return old
}

/** The place before, or -1. Without a shift, all places stay the same. */
export function placeBefore(
  shift: PlaceShift | undefined,
  place: number
): number {
  return shift ? (shift.old[place] ?? -1) : place
}

/** The new place, or -1 for an item that is gone. */
export function placeAfter(
  shift: PlaceShift | undefined,
  place: number
): number {
  if (!shift) return place
  const { removed } = shift
  let low = 0,
    high = removed.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (removed[middle] < place) low = middle + 1
    else high = middle
  }
  return removed[low] === place ? -1 : place - low
}

/** One shift after the other. */
export function joinShifts(
  first: PlaceShift | undefined,
  second: PlaceShift
): PlaceShift {
  if (!first) return second
  const old = second.old.map((place) => placeBefore(first, place))
  const removed = [...first.removed]
  for (const place of second.removed) {
    const before = placeBefore(first, place)
    if (before >= 0) removed.push(before)
  }
  return {
    from: first.from,
    base: second.base,
    old,
    removed: removed.sort((a, b) => a - b)
  }
}
