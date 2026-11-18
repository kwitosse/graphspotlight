import type { RawGraph } from '@graphora/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphora/renderer'
import type { ComponentData, ConnectionData } from './data.js'
import dataset from './workspace-dependencies.json'

export const workspaceDataset = dataset
export const workspaceGraph: RawGraph<ComponentData, ConnectionData> = {
  nodes: dataset.packages.map((item) => ({
    id: item.name,
    label: item.name,
    data: {
      kind: 'Package',
      description: item.description,
      owner: 'Graphora contributors',
      version: item.version,
      license: item.license,
      manifestPath: item.manifestPath
    },
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#312c85', radius: 17 }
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
  `${dataset.provenance.repository}/blob/${dataset.provenance.revision}/${path}`
