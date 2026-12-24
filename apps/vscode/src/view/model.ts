import {
  impactOf,
  type Links
} from '../../../../examples/react/repo-map/src/insights'
import type { RepoMap } from '../../../../examples/react/repo-map/src/map'
import type { Project } from '../messages'

/** Tests that a test runner can start. Fixtures and stories are not. */
const RUNNABLE =
  /(^|\/)__tests__\/|[._-](test|spec)\.[^/]+$|(^|\/)test_[^/]+\.py$|(Test|Tests|IT)\.(java|kt|php)$|(^|\/)tests\/[^/]+\.rs$/

/** What a change could reach, split into the graph and the tests. */
export interface Reach {
  /** Drawn files with their distance. */
  impact: Map<string, number>
  /** Tests, the nearest first. */
  tests: string[]
}

export function reachOf(
  links: Links,
  tests: ReadonlySet<string>,
  changed: readonly string[]
): Reach {
  const all = [...impactOf(links, ...changed)]
  return {
    impact: new Map(all.filter(([path]) => !tests.has(path))),
    tests: all
      .filter(([path]) => tests.has(path) && RUNNABLE.test(path))
      .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
      .map(([path]) => path)
  }
}

/**
 * The map without tests. Circles keep the size they had at first, so that an
 * edit does not move everything around the file.
 */
export function drawnMap(
  { map, tests }: Project,
  sizes: Map<string, number>
): RepoMap {
  const hidden = new Set(tests)
  return {
    ...map,
    files: map.files
      .filter(({ path }) => !hidden.has(path))
      .map((file) => {
        const sizedBy = sizes.get(file.path) ?? file.lines
        sizes.set(file.path, sizedBy)
        return { ...file, sizedBy }
      }),
    imports: map.imports.filter(
      ({ source, target }) => !hidden.has(source) && !hidden.has(target)
    )
  }
}

/** Keeps the old value while nothing in it changed. */
export function sameOr<Value>(old: Value | null, next: Value): Value {
  return old !== null && toText(old) === toText(next) ? old : next
}
const toText = (value: unknown) =>
  JSON.stringify(value, (_, item: unknown) =>
    item instanceof Map ? [...item] : item
  )
