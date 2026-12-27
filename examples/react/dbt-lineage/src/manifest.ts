/** Reads the two files that dbt writes to its `target` folder. */

export const KINDS = [
  'source',
  'seed',
  'model',
  'snapshot',
  'semantic_model',
  'metric',
  'saved_query',
  'exposure'
] as const
export type Kind = (typeof KINDS)[number]

export type State = 'failed' | 'skipped' | 'warning' | 'passed' | 'unknown'

export interface Item {
  id: string
  title: string
  kind: Kind
  state: State
  description: string
  /** For example `table` or `view`. */
  materialized: string
  path: string
  owner: string
  /** Seconds of the last run, without the tests. */
  seconds: number | null
  /** All tests that check this item. */
  tests: number
  /** Names of the tests that failed or warned. */
  problems: string[]
  /** Those that a YAML file of the project describes. */
  columns: string[]
}

export interface Lineage {
  items: Map<string, Item>
  parents: Map<string, string[]>
  children: Map<string, string[]>
  hasResults: boolean
}

/** A problem that the page can show as it is. */
export class FileProblem extends Error {}

type Json = Record<string, unknown>
const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const record = (value: unknown): Json => (isRecord(value) ? value : {})
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const strings = (value: unknown) =>
  Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : []

const FAILED = ['error', 'fail', 'runtime error', 'partial success']
/** Other commands write a file too, but it says nothing about the data. */
const COMMANDS = ['build', 'run', 'test', 'seed', 'snapshot', 'retry']
const GROUPS = [
  'nodes',
  'sources',
  'exposures',
  'metrics',
  'semantic_models',
  'saved_queries'
]

/** Accepts manifest.json and run_results.json in any order. */
export function readFiles(files: readonly { name: string; text: string }[]) {
  let manifest: Json | undefined
  let results: Json | undefined
  for (const file of files) {
    let content: unknown
    try {
      content = JSON.parse(file.text)
    } catch {
      throw new FileProblem(`${file.name} is not valid JSON.`)
    }
    if (isRecord(content) && isRecord(content.nodes)) {
      // catalog.json has nodes too, but describes tables, not dependencies.
      if (isRecord(content.parent_map) || hasDependencies(content.nodes))
        manifest = content
      else
        throw new FileProblem(
          `${file.name} contains no dependencies. Open manifest.json from the target folder.`
        )
    } else if (isRecord(content) && Array.isArray(content.results))
      results = content
    else throw new FileProblem(`${file.name} is not a file from dbt.`)
  }
  if (!manifest)
    throw new FileProblem(
      'Open manifest.json as well. It contains the lineage.'
    )
  const lineage = readLineage(manifest, results)
  if (lineage.items.size === 0)
    throw new FileProblem('This project has no models or sources.')
  return lineage
}

const hasDependencies = (nodes: Json) =>
  Object.values(nodes).some((node) => isRecord(record(node).depends_on))

export function readLineage(manifest: Json, runResults?: Json): Lineage {
  const all = new Map<string, Json>()
  for (const group of GROUPS)
    for (const [id, resource] of Object.entries(record(manifest[group])))
      if (isRecord(resource)) all.set(id, resource)

  const parentMap = record(manifest.parent_map)
  const parentsOf = (id: string) =>
    strings(parentMap[id] ?? record(all.get(id)?.depends_on).nodes)

  const command = text(record(runResults?.args).which)
  if (command && !COMMANDS.includes(command))
    throw new FileProblem(
      `run_results.json is from "dbt ${command}". Run dbt build and open it again.`
    )
  const results = new Map<string, Json>()
  if (Array.isArray(runResults?.results))
    for (const result of runResults.results)
      if (isRecord(result)) results.set(text(result.unique_id), result)
  const stateOf = (id: string): State => {
    const status = text(results.get(id)?.status)
    if (FAILED.includes(status)) return 'failed'
    if (status === 'skipped') return 'skipped'
    if (status === 'warn') return 'warning'
    return status === 'success' || status === 'pass' ? 'passed' : 'unknown'
  }

  const items = new Map<string, Item>()
  for (const [id, resource] of all) {
    const kind = KINDS.find((name) => name === resource.resource_type)
    if (!kind) continue
    const seconds = results.get(id)?.execution_time
    const config = record(resource.config)
    const owner = record(resource.owner)
    items.set(id, {
      id,
      // "model.shop.orders.v2" becomes "orders.v2".
      title: id.split('.').slice(2).join('.') || text(resource.name) || id,
      kind,
      state: stateOf(id),
      description: text(resource.description),
      materialized: kind === 'model' ? text(config.materialized) : '',
      path: text(resource.original_file_path),
      owner:
        text(owner.name) || strings([owner.email])[0] || ownerInMeta(resource),
      seconds:
        typeof seconds === 'number' && stateOf(id) !== 'skipped'
          ? seconds
          : null,
      tests: 0,
      problems: [],
      columns: Object.keys(record(resource.columns))
    })
  }

  // Tests would be more boxes than the models. Count them where they belong.
  for (const [id, resource] of all) {
    if (resource.resource_type !== 'test') continue
    const attached = text(resource.attached_node)
    const state = stateOf(id)
    for (const target of attached ? [attached] : parentsOf(id)) {
      const item = items.get(target)
      if (!item) continue
      item.tests++
      if (state !== 'failed' && state !== 'warning') continue
      item.problems.push(text(resource.name) || id)
      if (state === 'failed') item.state = 'failed'
      else if (item.state !== 'failed') item.state = 'warning'
    }
  }

  const parents = new Map<string, string[]>()
  const children = new Map([...items.keys()].map((id) => [id, [] as string[]]))
  for (const id of items.keys()) {
    const known = [...new Set(parentsOf(id))].filter(
      (parent) => parent !== id && items.has(parent)
    )
    parents.set(id, known)
    for (const parent of known) children.get(parent)!.push(id)
  }
  return { items, parents, children, hasResults: results.size > 0 }
}

function ownerInMeta(resource: Json) {
  const meta = [resource.meta, record(resource.config).meta].map(record)
  return text(meta[0]!.owner) || text(meta[1]!.owner)
}

/** Everything before or after an item, nearest first, without the item. */
export function follow(
  links: Lineage['parents'],
  start: string,
  steps = Infinity
): string[] {
  const seen = new Set([start])
  let edge = [start]
  for (let step = 0; step < steps && edge.length > 0; step++) {
    const next: string[] = []
    for (const id of edge)
      for (const other of links.get(id) ?? [])
        if (!seen.has(other)) {
          seen.add(other)
          next.push(other)
        }
    edge = next
  }
  seen.delete(start)
  return [...seen]
}

/** The item with the most direct links. A good place to start reading. */
export function busiest({ items, parents, children }: Lineage): string {
  let best = ''
  let most = -1
  for (const id of items.keys()) {
    const count = parents.get(id)!.length + children.get(id)!.length
    if (count > most) [best, most] = [id, count]
  }
  return best
}

/** Best matches first: exact name, start of the name, anywhere. */
export function search({ items }: Lineage, query: string, limit = 8): Item[] {
  const wanted = query.trim().toLowerCase()
  if (!wanted) return []
  const ranked: [number, Item][] = []
  for (const item of items.values()) {
    const title = item.title.toLowerCase()
    const at = title.indexOf(wanted)
    if (at < 0) continue
    ranked.push([title === wanted ? 0 : at === 0 ? 1 : 2, item])
  }
  return ranked
    .sort(([a, x], [b, y]) => a - b || x.title.localeCompare(y.title))
    .slice(0, limit)
    .map(([, item]) => item)
}
