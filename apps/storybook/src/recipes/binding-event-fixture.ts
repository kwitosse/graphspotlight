import type { RawGraph } from '@graphspotlight/core'
import { createGridLayout } from '@graphspotlight/layouts'

export type Service = { team: string }
export type Dependency = { requests: number }

export const services: RawGraph<Service, Dependency> = {
  nodes: [
    {
      id: 'edge',
      label: 'Edge service',
      position: { x: -80, y: 0 },
      data: { team: 'Platform' }
    },
    {
      id: 'store',
      label: 'Storage',
      position: { x: 80, y: 0 },
      data: { team: 'Data' }
    }
  ],
  edges: [
    {
      id: 'writes',
      label: 'Writes',
      source: 'edge',
      target: 'store',
      data: { requests: 42 }
    }
  ]
}
export const layout = createGridLayout<Service, Dependency>({
  columns: 2,
  cellWidth: 150
})
export type BindingAction =
  | 'viewport'
  | 'layout'
  | 'selection'
  | 'clear'
  | 'vue controlled'
  | 'vue constrain'
  | 'vue invalid'
  | 'vue restore'
  | 'vue filter'
  | 'vue locate'
