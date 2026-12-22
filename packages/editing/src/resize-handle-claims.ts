import type { ScreenPoint } from '@graphspotlight/renderer'

type ResizeHitTest = (point: ScreenPoint) => boolean

const hitTests = new WeakMap<HTMLElement, Set<ResizeHitTest>>()

export function registerResizeHitTest(
  container: HTMLElement,
  test: ResizeHitTest
): () => void {
  const tests = hitTests.get(container) ?? new Set<ResizeHitTest>()
  tests.add(test)
  hitTests.set(container, tests)
  return () => {
    tests.delete(test)
    if (!tests.size) hitTests.delete(container)
  }
}

export function hasResizeHit(container: HTMLElement, point: ScreenPoint) {
  for (const test of hitTests.get(container) ?? []) {
    if (test(point)) return true
  }
  return false
}

type HandleDistance = (point: ScreenPoint) => number

const handleDistances = new WeakMap<HTMLElement, Map<object, HandleDistance>>()

/** Let sibling tools on one container compare handles for a touch press. */
export function registerHandleDistance(
  container: HTMLElement,
  owner: object,
  measure: HandleDistance
): () => void {
  const owners =
    handleDistances.get(container) ?? new Map<object, HandleDistance>()
  owners.set(owner, measure)
  handleDistances.set(container, owners)
  return () => {
    owners.delete(owner)
    if (!owners.size) handleDistances.delete(container)
  }
}

/** Distance to the closest handle of any other tool on the container. */
export function siblingHandleDistance(
  container: HTMLElement,
  owner: object,
  point: ScreenPoint
): number {
  let closest = Infinity
  for (const [other, measure] of handleDistances.get(container) ?? [])
    if (other !== owner) closest = Math.min(closest, measure(point))
  return closest
}
