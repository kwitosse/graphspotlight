import type { GraphId } from '@graphspotlight/core'
import type { GraphViewIdentity } from './view.js'

export interface GraphNodeMeasurement {
  readonly id: GraphId
  readonly width: number
  readonly height: number
}
export interface GraphNodeMeasurementOptions {
  readonly owner?: object
  /** Establish/replace ownership on a new mounted session's first valid report. */
  readonly claim?: boolean
  readonly expectedSourceVersion?: number
  /** null guards the original, untransformed view. */
  readonly expectedView?: GraphViewIdentity | null
}
export interface GraphNodeMeasurementClearOptions {
  readonly owner?: object
}
interface Entry {
  readonly measurement: GraphNodeMeasurement
  readonly owner?: object
}

/** Engines whose nodes keep their sizes in a new graph. */
export const keptMeasurements = new WeakSet<object>()

/** Internal atomic runtime measurements; never touches source graph records. */
export class NodeMeasurementRegistry {
  private entries = new Map<string, Entry>()
  revision = 0

  get(key: string): GraphNodeMeasurement | undefined {
    return this.entries.get(key)?.measurement
  }
  snapshot(): readonly GraphNodeMeasurement[] {
    return Object.freeze(
      [...this.entries.values()].map((entry) => entry.measurement)
    )
  }
  get size(): number {
    return this.entries.size
  }

  update(
    updates: readonly GraphNodeMeasurement[],
    valid: (key: string, id: GraphId) => GraphId | undefined,
    options: GraphNodeMeasurementOptions
  ): { accepted: boolean; changed: boolean } {
    validateOwner(options.owner)
    if (options.claim !== undefined && typeof options.claim !== 'boolean')
      throw new TypeError('Measurement claim must be boolean.')
    const replacements: Array<readonly [string, Entry]> = []
    const seen = new Set<string>()
    let changed = false
    for (const update of updates) {
      const key = String(update.id)
      if (seen.has(key))
        throw new Error('Node measurement updates contain duplicate IDs.')
      seen.add(key)
      const id = valid(key, update.id)
      if (id === undefined)
        throw new Error(`Cannot measure unknown node ${key}.`)
      if (
        !Number.isFinite(update.width) ||
        !Number.isFinite(update.height) ||
        update.width <= 0 ||
        update.height <= 0
      )
        throw new RangeError(
          'Node measurement dimensions must be positive and finite.'
        )
      const previous = this.entries.get(key)
      if (
        options.owner !== undefined &&
        !options.claim &&
        previous !== undefined &&
        previous.owner !== options.owner
      )
        return { accepted: false, changed: false }
      if (
        !previous ||
        previous.measurement.width !== update.width ||
        previous.measurement.height !== update.height
      )
        changed = true
      if (
        !previous ||
        previous.measurement.width !== update.width ||
        previous.measurement.height !== update.height ||
        previous.owner !== options.owner ||
        previous.measurement.id !== id
      )
        replacements.push([
          key,
          {
            measurement: Object.freeze({
              id,
              width: update.width,
              height: update.height
            }),
            owner: options.owner
          }
        ])
    }
    if (replacements.length)
      this.entries = new Map([...this.entries, ...replacements])
    if (changed) this.revision++
    return { accepted: true, changed }
  }

  clear(
    ids?: readonly GraphId[],
    options: GraphNodeMeasurementClearOptions = {}
  ): number {
    validateOwner(options.owner)
    const keys =
      ids === undefined
        ? [...this.entries.keys()]
        : [...new Set(ids.map(String))]
    let count = 0
    for (const key of keys) {
      const previous = this.entries.get(key)
      if (
        previous &&
        (options.owner === undefined || options.owner === previous.owner)
      ) {
        this.entries.delete(key)
        count++
      }
    }
    if (count) this.revision++
    return count
  }
  prune(valid: ReadonlySet<string>): number {
    return this.clear([...this.entries.keys()].filter((key) => !valid.has(key)))
  }
}

function validateOwner(owner: object | undefined): void {
  if (owner !== undefined && (owner === null || typeof owner !== 'object'))
    throw new TypeError('Measurement owner must be a non-null object.')
}
