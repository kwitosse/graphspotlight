import type { RawGraph } from '@graphspotlight/core'

type Entry = readonly [id: string, label: string, after: readonly string[]]

// A made-up run, in the order in which its steps started.
const entries: readonly Entry[] = [
  ['task', 'Task', []],
  ['test', 'Run tests', ['task']],
  ['shipping', 'Check shipping', ['test']],
  ['search', 'Search rules', ['shipping']],
  ['prices', 'Check prices', ['test']],
  ['cart', 'Read cart', ['prices']],
  ['zones', 'Read zones', ['shipping']],
  ['coupon', 'Read coupon', ['prices']],
  ['rates', 'Read rates', ['shipping']],
  ['fix-price', 'Fix coupon', ['cart', 'coupon']],
  ['fix-rate', 'Fix rates', ['search', 'zones', 'rates']],
  ['again', 'Run tests', ['fix-price', 'fix-rate']],
  ['report', 'Report', ['again']]
]

export interface StepData {
  readonly order: number
}
export const stepCount = entries.length
export const labels = entries.map(([, label]) => label)

export const run: RawGraph<StepData, StepData> = {
  nodes: entries.map(([id, label], order) => ({ id, label, data: { order } })),
  edges: entries.flatMap(([target, , after], order) =>
    after.map((source) => ({
      id: `${source}->${target}`,
      source,
      target,
      data: { order }
    }))
  )
}
