export interface GraphologySnapshotLimits {
  readonly maxNodes?: number
  readonly maxEdges?: number
  readonly maxDepth?: number
  readonly maxEntries?: number
  readonly maxStringUnits?: number
  readonly maxDiagnosticIds?: number
}
export type SnapshotLimits = Required<GraphologySnapshotLimits>
export class GraphologySnapshotError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly path?: readonly string[]
  ) {
    super(message)
    this.name = 'GraphologySnapshotError'
  }
}
/** Core's documented GraphId normalization; no private Core import. */
export function snapshotKey(value: unknown): string {
  if (
    typeof value !== 'string' &&
    (typeof value !== 'number' || !Number.isFinite(value))
  )
    throw new GraphologySnapshotError('id', 'Invalid graph key.')
  return String(value)
}
export function snapshotLimits(
  input: GraphologySnapshotLimits = {}
): SnapshotLimits {
  plainOptions(input, [
    'maxNodes',
    'maxEdges',
    'maxDepth',
    'maxEntries',
    'maxStringUnits',
    'maxDiagnosticIds'
  ])
  // One capture visits every value about five times: source, mapped graph,
  // second source read and comparison. The entry and string defaults cover the
  // default node and edge counts with about six short attributes per item.
  const bounds = {
    maxNodes: [10000, 100000],
    maxEdges: [50000, 500000],
    maxDepth: [32, 128],
    maxEntries: [4000000, 40000000],
    maxStringUnits: [32000000, 320000000],
    maxDiagnosticIds: [100, 1000]
  } as const
  const result = {} as Record<keyof SnapshotLimits, number>
  for (const key of Object.keys(bounds) as (keyof SnapshotLimits)[]) {
    const value = input[key] ?? bounds[key][0]
    if (!Number.isSafeInteger(value) || value < 1 || value > bounds[key][1])
      throw new GraphologySnapshotError('limit', `Invalid ${key}.`)
    result[key] = value
  }
  return Object.freeze(result)
}
export function plainOptions(input: unknown, allowed: readonly string[]): void {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input))
  )
    throw new GraphologySnapshotError('options', 'Expected plain options.')
  const descriptors = Object.getOwnPropertyDescriptors(input)
  for (const key of Reflect.ownKeys(input))
    if (typeof key !== 'string' || !allowed.includes(key))
      throw new GraphologySnapshotError(
        'options',
        `Unknown option ${JSON.stringify(String(key))}. Allowed: ${allowed.join(', ')}.`
      )
  if (
    Object.values(descriptors).some(
      (value) => !('value' in value) || !value.enumerable
    )
  )
    throw new GraphologySnapshotError(
      'options',
      'Options must be plain values, without accessors.'
    )
}
export class JsonWork {
  entries = 0
  stringUnits = 0
  constructor(readonly limits: SnapshotLimits) {}
  text(value: string) {
    this.stringUnits += value.length
    if (this.stringUnits > this.limits.maxStringUnits)
      throw new GraphologySnapshotError(
        'string-budget',
        'Snapshot string budget exceeded. Raise limits.maxStringUnits.'
      )
  }
  copy<T>(input: T, freeze = true, rootPath: readonly string[] = []): T {
    const root: { value?: unknown } = {},
      ancestors = new WeakSet<object>()
    type Path = { key: string; parent: Path | null }
    let currentPath: Path | null = null
    for (const key of rootPath) currentPath = { key, parent: currentPath }
    type Job =
      | {
          input: unknown
          target: object
          key: string
          depth: number
          path: Path | null
        }
      | { exit: object; output: object }
    const jobs: Job[] = [
      { input, target: root, key: 'value', depth: 0, path: currentPath }
    ]
    try {
      while (jobs.length) {
        const job = jobs.pop()!
        if ('exit' in job) {
          ancestors.delete(job.exit)
          if (freeze) Object.freeze(job.output)
          continue
        }
        currentPath = job.path
        if (++this.entries > this.limits.maxEntries)
          throw new GraphologySnapshotError(
            'value-budget',
            'Snapshot value budget exceeded. Raise limits.maxEntries.'
          )
        if (job.depth > this.limits.maxDepth)
          throw new GraphologySnapshotError(
            'depth-budget',
            'Snapshot depth budget exceeded.'
          )
        const value = job.input
        if (
          value === null ||
          typeof value === 'boolean' ||
          typeof value === 'string' ||
          typeof value === 'number'
        ) {
          if (typeof value === 'number' && !Number.isFinite(value))
            throw new GraphologySnapshotError(
              'json',
              'Nonfinite snapshot number.'
            )
          if (typeof value === 'string') this.text(value)
          Object.defineProperty(job.target, job.key, {
            value,
            enumerable: true,
            configurable: true,
            writable: true
          })
          continue
        }
        if (!value || typeof value !== 'object')
          throw new GraphologySnapshotError(
            'json',
            'Snapshot values must be plain JSON.'
          )
        const array = Array.isArray(value)
        if (
          array
            ? Object.getPrototypeOf(value) !== Array.prototype
            : ![Object.prototype, null].includes(Object.getPrototypeOf(value))
        )
          throw new GraphologySnapshotError(
            'json',
            'Unsupported snapshot prototype.'
          )
        if (ancestors.has(value))
          throw new GraphologySnapshotError('json', 'Cyclic snapshot value.')
        const descriptors = Object.getOwnPropertyDescriptors(value),
          keys = Reflect.ownKeys(value)
        if (
          keys.some((key) => typeof key !== 'string') ||
          Object.entries(descriptors).some(
            ([key, descriptor]) =>
              (!array || key !== 'length') &&
              (!('value' in descriptor) || !descriptor.enumerable)
          )
        ) {
          const invalid =
            keys.find((key) => typeof key !== 'string') ??
            Object.entries(descriptors).find(
              ([key, descriptor]) =>
                (!array || key !== 'length') &&
                (!('value' in descriptor) || !descriptor.enumerable)
            )?.[0]
          if (invalid !== undefined)
            currentPath = { key: String(invalid), parent: job.path }
          throw new GraphologySnapshotError(
            'json',
            'Snapshot accessors or hidden/symbol fields are unsupported.'
          )
        }
        const names = array
          ? (keys.filter((key) => key !== 'length') as string[])
          : (keys as string[])
        if (
          array &&
          (names.length !== (value as unknown[]).length ||
            names.some((key, index) => key !== String(index)))
        )
          throw new GraphologySnapshotError(
            'json',
            'Sparse or extended snapshot arrays are unsupported.'
          )
        if (this.entries + jobs.length + names.length > this.limits.maxEntries)
          throw new GraphologySnapshotError(
            'value-budget',
            'Snapshot value budget exceeded. Raise limits.maxEntries.'
          )
        const output = array ? [] : {}
        Object.defineProperty(job.target, job.key, {
          value: output,
          enumerable: true,
          configurable: true,
          writable: true
        })
        ancestors.add(value)
        // Track ancestors of input, while freezing the separate detached output.
        jobs.push({ exit: value, output })
        for (let index = names.length - 1; index >= 0; index--) {
          const key = names[index]!
          this.text(key)
          jobs.push({
            input: descriptors[key]!.value,
            target: output,
            key,
            depth: job.depth + 1,
            path: { key, parent: job.path }
          })
        }
      }
    } catch (error) {
      if (error instanceof GraphologySnapshotError) {
        const path: string[] = []
        for (let entry = currentPath; entry; entry = entry.parent)
          path.push(entry.key)
        throw new GraphologySnapshotError(
          error.code,
          error.message,
          Object.freeze(path.reverse())
        )
      }
      throw error
    }
    return root.value as T
  }
  equal(left: unknown, right: unknown): boolean {
    if (Object.is(left, right)) return true
    let safe: unknown
    try {
      safe = this.copy(left)
    } catch (error) {
      if (error instanceof GraphologySnapshotError && error.code === 'json')
        return false
      throw error
    }
    const stack: [unknown, unknown][] = [[safe, right]]
    while (stack.length) {
      const [a, b] = stack.pop()!
      if (Object.is(a, b)) continue
      if (
        a === null ||
        b === null ||
        typeof a !== 'object' ||
        typeof b !== 'object' ||
        Array.isArray(a) !== Array.isArray(b)
      )
        return false
      const keys = Object.keys(a)
      if (keys.length !== Object.keys(b).length) return false
      for (const key of keys) {
        if (!Object.hasOwn(b, key)) return false
        stack.push([
          (a as Record<string, unknown>)[key],
          (b as Record<string, unknown>)[key]
        ])
      }
    }
    return true
  }
}
