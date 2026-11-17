import type { RawGraph } from '@graphora/core'
export interface InvestigationNode {
  readonly team: string
}
export interface InvestigationEdge {
  readonly cost: number
}
/** Small service dependency fixture; costs are application-owned configuration. */
export const investigationGraph: RawGraph<
  InvestigationNode,
  InvestigationEdge
> = {
  nodes: [
    ['web', 'Web', 'Experience', -240, -100],
    ['gateway', 'API gateway', 'Platform', -80, -100],
    ['orders', 'Orders', 'Commerce', 80, -100],
    ['payments', 'Payments', 'Commerce', 240, -100],
    ['ledger', 'Ledger', 'Commerce', 240, 60],
    ['archive', 'Archive', 'Data', 80, 160],
    ['queue', 'Events', 'Platform', -80, 60],
    ['worker', 'Worker', 'Data', -240, 60],
    ['isolated', 'Disconnected sandbox', 'Sandbox', -240, 200]
  ].map(([id, label, team, x, y]) => ({
    id: String(id),
    label: String(label),
    data: { team: String(team) },
    position: { x: Number(x), y: Number(y) }
  })),
  edges: [
    ['web-gateway', 'web', 'gateway', 1],
    ['gateway-orders-slow', 'gateway', 'orders', 8],
    ['gateway-orders-fast', 'gateway', 'orders', 1],
    ['orders-payments', 'orders', 'payments', 2],
    ['payments-ledger', 'payments', 'ledger', 1],
    ['ledger-orders', 'ledger', 'orders', 1],
    ['ledger-archive', 'ledger', 'archive', 1],
    ['gateway-events', 'gateway', 'queue', 2],
    ['events-worker', 'queue', 'worker', 1]
  ].map(([id, source, target, cost]) => ({
    id: String(id),
    source: String(source),
    target: String(target),
    directed: true,
    data: { cost: Number(cost) },
    label: String(id)
  }))
}
