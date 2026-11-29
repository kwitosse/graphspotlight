import type { RawGraph } from '@graphspotlight/core'

export interface ServiceNode {
  readonly team: string
  readonly kind: 'entry' | 'edge' | 'service' | 'data' | 'external' | 'ops'
}
export interface ServiceEdge {
  /** What the dependency means in this fictional platform. */
  readonly meaning: string
}

/**
 * Fictional shop platform. A directed edge A -> B reads "A calls or needs B".
 * The replication link between the databases is undirected. Two parallel
 * links reach the payment provider, and the mail retry forms a cycle.
 */
export const servicePlatform: RawGraph<ServiceNode, ServiceEdge> = {
  nodes: (
    [
      ['storefront', 'Storefront', 'Experience', 'entry', -500, 0],
      ['cdn', 'CDN', 'Platform', 'edge', -360, 0],
      ['lb-a', 'Load balancer A', 'Platform', 'edge', -220, -90],
      ['lb-b', 'Load balancer B', 'Platform', 'edge', -220, 90],
      ['api', 'API gateway', 'Platform', 'service', -80, 0],
      ['auth', 'Auth', 'Identity', 'service', 80, -170],
      ['catalog', 'Catalog', 'Commerce', 'service', 80, 0],
      ['checkout', 'Checkout', 'Commerce', 'service', 80, 170],
      ['cache', 'Cache', 'Platform', 'data', 240, -70],
      ['db-primary', 'DB primary', 'Data', 'data', 400, -170],
      ['db-replica', 'DB replica', 'Data', 'data', 400, 0],
      ['queue', 'Order queue', 'Platform', 'service', 240, 120],
      ['mailer', 'Mailer', 'Commerce', 'service', 400, 160],
      ['psp', 'Payment provider', 'External', 'external', 240, 260],
      ['monitoring', 'Monitoring', 'Operations', 'ops', -220, -230]
    ] as const
  ).map(([id, label, team, kind, x, y]) => ({
    id,
    label,
    data: { team, kind },
    position: { x, y }
  })),
  edges: (
    [
      [
        'storefront-cdn',
        'storefront',
        'cdn',
        true,
        'serves assets and requests'
      ],
      ['cdn-lb-a', 'cdn', 'lb-a', true, 'routes to zone A'],
      ['cdn-lb-b', 'cdn', 'lb-b', true, 'routes to zone B'],
      ['lb-a-api', 'lb-a', 'api', true, 'forwards'],
      ['lb-b-api', 'lb-b', 'api', true, 'forwards'],
      ['api-auth', 'api', 'auth', true, 'checks sessions'],
      ['api-catalog', 'api', 'catalog', true, 'reads products'],
      ['api-checkout', 'api', 'checkout', true, 'places orders'],
      ['catalog-cache', 'catalog', 'cache', true, 'reads cached products'],
      ['cache-replica', 'cache', 'db-replica', true, 'refills from'],
      ['catalog-replica', 'catalog', 'db-replica', true, 'reads on cache miss'],
      ['auth-primary', 'auth', 'db-primary', true, 'stores sessions'],
      ['checkout-primary', 'checkout', 'db-primary', true, 'writes orders'],
      [
        'replication',
        'db-primary',
        'db-replica',
        false,
        'replicates both ways'
      ],
      ['checkout-queue', 'checkout', 'queue', true, 'publishes order events'],
      ['queue-mailer', 'queue', 'mailer', true, 'delivers events'],
      ['mailer-retry', 'mailer', 'queue', true, 'requeues failed mail'],
      ['psp-link-1', 'checkout', 'psp', true, 'pays via primary link'],
      ['psp-link-2', 'checkout', 'psp', true, 'pays via backup link'],
      ['monitoring-api', 'monitoring', 'api', true, 'probes']
    ] as const
  ).map(([id, source, target, directed, meaning]) => ({
    id,
    source,
    target,
    directed,
    data: { meaning }
  }))
}
