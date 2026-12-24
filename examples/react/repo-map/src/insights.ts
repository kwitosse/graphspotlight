import { analyzeDependencies } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import type { Import, MapFile, RepoMap } from './map'

export interface Links {
  /** Imports by the file that contains them. */
  from: ReadonlyMap<string, readonly Import[]>
  /** Imports by the file they point to. */
  to: ReadonlyMap<string, readonly Import[]>
  /** Imports by the index files that only pass them on. */
  via: ReadonlyMap<string, readonly Import[]>
}
export function linksOf({ imports }: RepoMap): Links {
  return {
    from: Map.groupBy(imports, ({ source }) => source),
    to: Map.groupBy(imports, ({ target }) => target),
    via: viaOf(imports)
  }
}

function viaOf(imports: readonly Import[]): Map<string, Import[]> {
  const all = new Map<string, Import[]>()
  for (const item of imports)
    for (const index of item.via ?? [])
      all.set(index, [...(all.get(index) ?? []), item])
  return all
}

/**
 * Every file that a change could reach, with its distance: files that import
 * this one are 1 away, files that import those are 2 away. With several
 * changed files, the nearest one counts. A change to an index file itself
 * reaches everybody who imports it.
 */
export function impactOf(
  links: Links,
  ...changed: readonly string[]
): Map<string, number> {
  const distances = new Map(changed.map((path) => [path, 0]))
  for (const [at, distance] of distances)
    for (const { source } of [
      ...(links.to.get(at) ?? []),
      ...(distance === 0 ? (links.via.get(at) ?? []) : [])
    ])
      if (!distances.has(source)) distances.set(source, distance + 1)
  return distances
}

export interface Reach {
  file: MapFile
  direct: number
  /** Direct and indirect, without the file itself. */
  all: number
}
/** Files that reach the most other files when they change. */
export function widestReach(
  map: RepoMap,
  links: Links,
  count: number
): Reach[] {
  return map.files
    .map((file) => ({ file, direct: links.to.get(file.path)?.length ?? 0 }))
    .sort((a, b) => b.direct - a.direct)
    .slice(0, 80)
    .map((entry) => ({
      ...entry,
      all: impactOf(links, entry.file.path).size - 1
    }))
    .filter(({ all }) => all > 0)
    .sort((a, b) => b.all - a.all || b.direct - a.direct)
    .slice(0, count)
}

/**
 * Groups of files that import each other in a circle. Types do not count, and
 * neither does Rust, where a module and its parts always know each other.
 */
export function cyclesOf(map: RepoMap): string[][] {
  const store = createGraphStore({
    nodes: map.files.map(({ path }) => ({ id: path })),
    edges: map.imports
      .filter(({ source, typeOnly }) => !typeOnly && !source.endsWith('.rs'))
      .flatMap(({ source, target, via = [] }) =>
        // An index file is part of the circle, also when it only passes on.
        [target, ...via].map((to) => ({ source, target: to, directed: true }))
      )
  })
  return analyzeDependencies(store.snapshot())
    .cyclicComponents.map((ids) => ids.map(String))
    .sort((a, b) => a.length - b.length || a[0]!.localeCompare(b[0]!, 'en'))
}

/** One short way around, starting and ending with the same file. */
export function wayAround(links: Links, group: readonly string[]): string[] {
  const inside = new Set(group)
  let best: string[] = []
  for (const start of group.slice(0, 50)) {
    const cameFrom = new Map<string, string | null>([[start, null]])
    search: for (const at of cameFrom.keys())
      for (const { target, typeOnly, via = [] } of links.from.get(at) ?? [])
        for (const next of [target, ...via]) {
          if (typeOnly || !inside.has(next)) continue
          if (next === start) {
            const way = [start]
            for (let step: string | null = at; step; step = cameFrom.get(step)!)
              way.unshift(step)
            if (best.length === 0 || way.length < best.length) best = way
            break search
          }
          if (!cameFrom.has(next)) cameFrom.set(next, at)
        }
  }
  return best
}

export function neverImported(map: RepoMap, links: Links): string[] {
  return map.files
    .map(({ path }) => path)
    .filter((path) => !links.to.has(path) && !links.via.has(path))
}

export const formatCount = (value: number) =>
  value >= 10_000
    ? `${Math.round(value / 1000)}k`
    : value.toLocaleString('en-US')
