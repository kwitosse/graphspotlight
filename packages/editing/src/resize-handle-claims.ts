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
