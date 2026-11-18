import { createRawGraphFromRecords } from '@graphora/core'
import type { GraphId } from '@graphora/core'

export const initialRecords = {
  services: [
    { key: 'gateway', name: 'Gateway' },
    { key: 'orders', name: 'Orders' },
    { key: 'database', name: 'Database' }
  ],
  dependencies: [
    { from: 'gateway', to: 'orders' },
    { from: 'orders', to: 'database' }
  ]
}

// These are application/domain fields, not Graphora's raw graph format.
export function graphFromText(text: string) {
  const input: unknown = JSON.parse(text)
  if (typeof input !== 'object' || input === null) {
    throw new Error('Expected an object with services and dependencies arrays.')
  }
  const { services, dependencies } = input as Record<string, unknown>
  if (!Array.isArray(services) || !Array.isArray(dependencies)) {
    throw new Error('Expected services and dependencies arrays.')
  }
  function record(value: unknown): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error('Every service and dependency must be an object.')
    }
    return value as Record<string, unknown>
  }
  function id(value: unknown): GraphId {
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new Error('IDs and endpoints must be strings or finite numbers.')
    }
    return value // The public mapper validates finite numbers and endpoints.
  }
  return createRawGraphFromRecords({
    nodes: services.map(record),
    edges: dependencies.map(record),
    node: {
      id: (service) => id(service.key),
      label: (service) => {
        if (typeof service.name !== 'string') {
          throw new Error('Every service needs a string name.')
        }
        return service.name
      },
      data: (service) => service
    },
    edge: {
      source: (dependency) => id(dependency.from),
      target: (dependency) => id(dependency.to),
      directed: () => true
    }
  })
}

export function graphMessage(nodeCount: number): string {
  return nodeCount === 0
    ? 'No services loaded. Add services to draw a graph.'
    : `Loaded ${nodeCount} services. Click a node or connection.`
}

export const themes = {
  blue: {
    backgroundColor: '#f8fafc',
    node: { fill: '#2563eb', radius: 22 },
    edge: { stroke: '#64748b', strokeWidth: 2, arrow: { end: true } },
    label: { visible: true, fill: '#0f172a', fontSize: 13 }
  },
  teal: {
    backgroundColor: '#f8fafc',
    node: { fill: '#0f766e', radius: 22 },
    edge: { stroke: '#64748b', strokeWidth: 2, arrow: { end: true } },
    label: { visible: true, fill: '#0f172a', fontSize: 13 }
  }
}
