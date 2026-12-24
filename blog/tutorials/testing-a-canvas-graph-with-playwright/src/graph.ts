import type { RawGraph } from '@graphspotlight/react'

export interface Service {
  id: string
  name: string
  team: string
  status: 'ok' | 'down'
}
export interface ServiceData {
  services: Service[]
  calls: { from: string; to: string }[]
}

export function toGraph({ services, calls }: ServiceData): RawGraph<Service> {
  const known = new Set(services.map((service) => service.id))
  return {
    nodes: services.map((service) => ({
      id: service.id,
      label: service.name,
      data: service
    })),
    edges: calls
      .filter(({ from, to }) => known.has(from) && known.has(to))
      .map(({ from, to }) => ({
        id: `${from}-${to}`,
        source: from,
        target: to,
        directed: true
      }))
  }
}
