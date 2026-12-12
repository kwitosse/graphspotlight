import type { RawGraph } from '@graphspotlight/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'
import { colors, type ComponentData, type ConnectionData } from './data.js'
import dataset from './workspace-dependencies.json'

export const workspaceDataset = dataset
export const workspaceGraph: RawGraph<ComponentData, ConnectionData> = {
  nodes: dataset.packages.map((item) => ({
    id: item.name,
    label: item.name,
    data: {
      kind: 'Package',
      description: item.description,
      owner: 'GraphSpotlight contributors',
      version: item.version,
      license: item.license,
      manifestPath: item.manifestPath
    },
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: { fill: colors.Package, radius: 17 }
    }
  })),
  edges: dataset.dependencies.map((item) => ({
    id: `${item.source}:${item.section}:${item.target}`,
    source: item.source,
    target: item.target,
    directed: true,
    label: item.section,
    data: {
      purpose: `${item.source} declares ${item.target} in ${item.section}.`,
      protocol: item.section,
      range: item.range,
      manifestPath: item.manifestPath
    }
  }))
}
export const manifestUrl = (path: string): string =>
  `${dataset.provenance.repository}/blob/main/${path}`
