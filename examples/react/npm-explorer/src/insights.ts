import type { Package, Requirement, Tree } from './resolve'

export interface Weight {
  packages: number
  bytes: number
}
export interface Links {
  /** Requirements by the package that asks. */
  from: ReadonlyMap<string, readonly Requirement[]>
  /** Requirements by the package that is asked for. */
  to: ReadonlyMap<string, readonly Requirement[]>
}

export function linksOf(tree: Tree): Links {
  return {
    from: Map.groupBy(tree.requirements, ({ source }) => source),
    to: Map.groupBy(tree.requirements, ({ target }) => target)
  }
}

/** Every package that can be reached from one, including itself. */
export function reach(
  links: Links,
  start: string,
  direction: 'from' | 'to',
  without?: string
): Set<string> {
  const found = new Set([start])
  for (const id of found)
    for (const { source, target } of links[direction].get(id) ?? []) {
      const next = direction === 'from' ? target : source
      if (next !== without) found.add(next)
    }
  return found
}

/** The packages that would go away together with this one. */
export function onlyThrough(tree: Tree, links: Links, id: string): Package[] {
  if (id === tree.root) return tree.packages
  const rest = reach(links, tree.root, 'from', id)
  return tree.packages.filter((entry) => !rest.has(entry.id))
}

export function weigh(packages: readonly Package[]): Weight {
  return {
    packages: packages.length,
    bytes: packages.reduce(
      (sum, { manifest }) => sum + (manifest?.size ?? 0),
      0
    )
  }
}

/** The shortest way from the package you searched for. */
export function wayTo(tree: Tree, links: Links, id: string): Requirement[] {
  const cameBy = new Map<string, Requirement | null>([[tree.root, null]])
  for (const at of cameBy.keys()) {
    if (at === id) break
    for (const step of links.from.get(at) ?? [])
      if (!cameBy.has(step.target)) cameBy.set(step.target, step)
  }
  const way: Requirement[] = []
  for (let step = cameBy.get(id); step; step = cameBy.get(step.source))
    way.unshift(step)
  return way
}

export interface Finding {
  id: 'deprecated' | 'versions' | 'scripts' | 'unknown'
  packages: Package[]
}

/** What is worth a look, without a judgment about the package. */
export function findingsOf(tree: Tree): Finding[] {
  const byName = Map.groupBy(tree.packages, ({ name }) => name)
  const is: Record<Finding['id'], (entry: Package) => boolean> = {
    deprecated: ({ manifest }) => Boolean(manifest?.deprecated),
    versions: ({ name }) => byName.get(name)!.length > 1,
    scripts: ({ manifest }) => manifest?.installScript === true,
    unknown: ({ manifest }) => manifest === null
  }
  return (Object.keys(is) as Finding['id'][])
    .map((id) => ({
      id,
      packages: tree.packages
        .filter(is[id])
        .sort((a, b) => a.id.localeCompare(b.id, 'en'))
    }))
    .filter(({ packages }) => packages.length > 0)
}

export function licensesOf(tree: Tree): [license: string, ids: string[]][] {
  const groups = Map.groupBy(
    // Your own project needs no license to be installed.
    tree.packages.filter(
      ({ id, manifest }) =>
        manifest && !(id === tree.root && manifest.license === 'Unknown')
    ),
    ({ manifest }) => manifest!.license
  )
  return [...groups]
    .map(([license, entries]): [string, string[]] => [
      license,
      entries.map(({ id }) => id)
    ])
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'en'))
}

export function formatBytes(bytes: number): string {
  if (bytes >= 999_500) {
    const megabytes = bytes / 1e6
    return `${megabytes.toFixed(megabytes < 10 ? 1 : 0)} MB`
  }
  return bytes > 0 && bytes < 1000 ? '<1 kB' : `${Math.round(bytes / 1000)} kB`
}
