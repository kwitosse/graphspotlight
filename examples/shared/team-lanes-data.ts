import type { GraphAttributes, GraphBatchOperation } from '@graphspotlight/core'

/** Fictional service catalog for the team-lane recipe; not a real inventory. */
export interface ServiceRecord {
  readonly team?: string
  readonly width: number
  readonly height: number
}

export const TEAM_ORDER = ['platform', 'payments', 'checkout', 'data'] as const

export const TEAM_LABELS: Readonly<Record<string, string>> = {
  platform: 'Platform',
  payments: 'Payments',
  checkout: 'Checkout',
  data: 'Data & Reporting'
}

export const SERVICES: Readonly<Record<string, ServiceRecord>> = {
  postgres: { team: 'platform', width: 120, height: 40 },
  kafka: { team: 'platform', width: 96, height: 40 },
  identity: { team: 'platform', width: 112, height: 40 },
  ledger: { team: 'payments', width: 104, height: 56 },
  'payments-api': { team: 'payments', width: 136, height: 40 },
  cart: { team: 'checkout', width: 88, height: 40 },
  'checkout-api': { team: 'checkout', width: 136, height: 40 },
  'web-shop': { team: 'checkout', width: 112, height: 48 },
  'events-etl': { team: 'data', width: 120, height: 40 },
  'revenue-report': { team: 'data', width: 144, height: 40 },
  'legacy-cron': { width: 120, height: 40 }
}

/** Provider → consumer; the flow axis reads "is needed by". */
export const DEPENDENCIES: readonly (readonly [string, string])[] = [
  ['postgres', 'ledger'],
  ['postgres', 'cart'],
  ['postgres', 'legacy-cron'],
  ['kafka', 'events-etl'],
  ['identity', 'payments-api'],
  ['identity', 'checkout-api'],
  ['ledger', 'payments-api'],
  ['ledger', 'events-etl'],
  ['payments-api', 'checkout-api'],
  ['cart', 'checkout-api'],
  ['checkout-api', 'web-shop'],
  ['events-etl', 'revenue-report'],
  ['legacy-cron', 'revenue-report']
]

/** The service inserted by the "add a service" step of the walkthrough. */
export const INSERTED_SERVICE = {
  id: 'fraud-check',
  record: { team: 'payments', width: 120, height: 40 } as ServiceRecord,
  dependencies: [
    ['identity', 'fraud-check'],
    ['fraud-check', 'payments-api']
  ] as const
}

/** Insert through an ordinary atomic store batch, like an application would. */
export function insertService(
  engine: {
    readonly store: {
      applyBatch(
        operations: readonly GraphBatchOperation<ServiceRecord>[]
      ): unknown
    }
    updateNodeMeasurements(
      measurements: readonly { id: string; width: number; height: number }[]
    ): unknown
  },
  attributes: GraphAttributes = {}
): void {
  const { id, record, dependencies } = INSERTED_SERVICE
  engine.store.applyBatch([
    { type: 'add-node', node: { id, label: id, data: record, attributes } },
    ...dependencies.map(
      ([source, target]): GraphBatchOperation<ServiceRecord> => ({
        type: 'add-edge',
        edge: { id: `${source}->${target}`, source, target, directed: true }
      })
    )
  ])
  engine.updateNodeMeasurements([
    { id, width: record.width, height: record.height }
  ])
}

export function teamGraph(withInserted = false) {
  const services: Record<string, ServiceRecord> = { ...SERVICES }
  const edges = [...DEPENDENCIES]
  if (withInserted) {
    services[INSERTED_SERVICE.id] = INSERTED_SERVICE.record
    edges.push(...INSERTED_SERVICE.dependencies)
  }
  return {
    nodes: Object.entries(services).map(([id, data]) => ({
      id,
      label: id,
      data
    })),
    edges: edges.map(([source, target]) => ({
      id: `${source}->${target}`,
      source,
      target,
      directed: true
    }))
  }
}

export function measurements(withInserted = false) {
  const services: Record<string, ServiceRecord> = { ...SERVICES }
  if (withInserted) services[INSERTED_SERVICE.id] = INSERTED_SERVICE.record
  return Object.entries(services).map(([id, s]) => ({
    id,
    width: s.width,
    height: s.height
  }))
}

/** Downstream impact of a failing service, grouped by owning team. */
export function impactByTeam(
  failing: string,
  edges: readonly { readonly source: string; readonly target: string }[],
  teamOf: (id: string) => string
): Record<string, string[]> {
  const next = new Map<string, string[]>()
  for (const e of edges) {
    if (!next.has(e.source)) next.set(e.source, [])
    next.get(e.source)!.push(e.target)
  }
  const seen = new Set<string>()
  const queue = [failing]
  while (queue.length) {
    for (const target of next.get(queue.shift()!) ?? [])
      if (!seen.has(target)) {
        seen.add(target)
        queue.push(target)
      }
  }
  const grouped: Record<string, string[]> = {}
  for (const id of [...seen].sort()) (grouped[teamOf(id)] ??= []).push(id)
  return grouped
}
