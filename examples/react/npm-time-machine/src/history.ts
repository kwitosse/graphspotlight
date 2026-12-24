import type { RawGraph } from '@graphspotlight/core'
import type { CustomGraphLayout } from '@graphspotlight/layouts'
import type { GraphTimeSpan } from '@graphspotlight/react'

export const packageNames = [
  'webpack',
  'gulp',
  'karma',
  'eslint',
  'mocha',
  'express'
] as const
export type PackageName = (typeof packageNames)[number]

/** Month numbers since `from`. An open span reaches until today. */
type MonthSpan = [from: number, to?: number]
export interface SavedHistory {
  name: string
  /** The first month, such as 2012-04. */
  from: string
  /** The version that was current at the start of each month. */
  versions: (string | null)[]
  /** The place leaves room for the packages of every month. */
  packages: [name: string, months: MonthSpan[], place: [number, number]][]
  dependencies: [from: number, to: number, months: MonthSpan[]][]
}

export interface Installed {
  readonly spans: readonly GraphTimeSpan[]
}
export interface History {
  readonly name: string
  readonly versions: SavedHistory['versions']
  /** Milliseconds at the start of each month. */
  readonly months: readonly number[]
  /** Installed packages in each month. */
  readonly counts: readonly number[]
  readonly graph: RawGraph<Installed, Installed>
  /** Puts every package in its saved place. */
  readonly layout: CustomGraphLayout<Installed, Installed>
}

const loaders: Record<PackageName, () => Promise<{ default: unknown }>> = {
  webpack: () => import('./data/webpack.json'),
  gulp: () => import('./data/gulp.json'),
  karma: () => import('./data/karma.json'),
  eslint: () => import('./data/eslint.json'),
  mocha: () => import('./data/mocha.json'),
  express: () => import('./data/express.json')
}

export async function loadHistory(name: PackageName): Promise<History> {
  return readHistory((await loaders[name]()).default as SavedHistory)
}

export function readHistory(saved: SavedHistory): History {
  const [year, month] = saved.from.split('-').map(Number) as [number, number]
  const months = saved.versions.map((_, index) =>
    Date.UTC(year, month - 1 + index, 1)
  )
  const toDates = (spans: MonthSpan[]) =>
    spans.map(([from, to]) => ({
      from: new Date(months[from]!),
      to: to === undefined ? null : new Date(months[to]!)
    }))
  const nameOf = (index: number) => saved.packages[index]![0]
  return {
    name: saved.name,
    versions: saved.versions,
    months,
    counts: months.map(
      (_, index) =>
        saved.packages.filter(([, spans]) =>
          spans.some(([from, to = Infinity]) => from <= index && index < to)
        ).length
    ),
    layout: {
      name: 'saved-places',
      run: () => ({
        positions: saved.packages.map(([id, , [x, y]]) => ({
          id,
          position: { x, y }
        }))
      })
    },
    graph: {
      nodes: saved.packages.map(([name, spans]) => ({
        id: name,
        label: name,
        data: { spans: toDates(spans) }
      })),
      edges: saved.dependencies.map(([from, to, spans]) => ({
        id: `${nameOf(from)} ${nameOf(to)}`,
        source: nameOf(from),
        target: nameOf(to),
        directed: true,
        data: { spans: toDates(spans) }
      }))
    }
  }
}

/** The span that contains a time. */
export function spanAt(
  { spans }: Installed,
  time: number
): GraphTimeSpan | undefined {
  return spans.find(
    ({ from, to }) => Number(from) <= time && (!to || time < Number(to))
  )
}

export function monthAt({ months }: History, time: number): number {
  return Math.max(
    0,
    months.findLastIndex((start) => start <= time)
  )
}

/** Direct dependencies, with everything that only they bring along. */
export function contributions(history: History, time: number) {
  const next = new Map<string, string[]>()
  for (const { source, target, data } of history.graph.edges ?? [])
    if (spanAt(data!, time)) {
      const list = next.get(String(source)) ?? []
      list.push(String(target))
      next.set(String(source), list)
    }
  /** Packages that are still installed without `skipped`. */
  const reach = (skipped?: string) => {
    const seen = new Set([history.name])
    for (const name of seen)
      for (const target of next.get(name) ?? [])
        if (target !== skipped) seen.add(target)
    return seen.size
  }
  const all = reach()
  return (next.get(history.name) ?? [])
    .map((name) => ({ name, count: all - reach(name) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/** The shortest way from the installed package to another one. */
export function wayTo(
  history: History,
  name: string,
  time: number
): readonly string[] {
  const before = new Map<string, string | null>([[history.name, null]])
  const edges = (history.graph.edges ?? []).filter(({ data }) =>
    spanAt(data!, time)
  )
  for (const [current] of before)
    for (const { source, target } of edges)
      if (source === current && !before.has(String(target)))
        before.set(String(target), current)
  const way: string[] = []
  for (
    let step: string | null | undefined = before.has(name) ? name : null;
    step;
    step = before.get(step)
  )
    way.unshift(step)
  return way
}

/** The months with the largest change, in order. */
export function turningPoints(history: History, limit = 4) {
  return history.counts
    .map((count, index) => ({
      index,
      change: index === 0 ? 0 : count - history.counts[index - 1]!
    }))
    .filter(({ change }) => Math.abs(change) >= 5)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, limit)
    .sort((a, b) => a.index - b.index)
}
