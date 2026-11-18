import type { RawGraph } from '@graphora/core'
import dataset from './dataset.json'

export { dataset }
export type DocumentData = (typeof dataset.documents)[number]
export type ReferenceData = (typeof dataset.references)[number]
export const initialTopic = 'graph-library/docs/concepts/saved-views.md'
export const categories = [
  ...new Set(dataset.documents.map((item) => item.category))
]
export const documentPositions = new Map(
  dataset.documents.map((document) => {
    const peers = dataset.documents.filter(
      (item) => item.category === document.category
    )
    return [
      document.id,
      {
        x: categories.indexOf(document.category) * 440 - 440,
        y: (peers.indexOf(document) - (peers.length - 1) / 2) * 95
      }
    ]
  })
)
export const documentGraph: RawGraph<DocumentData, ReferenceData> = {
  nodes: dataset.documents.map((document) => ({
    id: document.id,
    label: document.id.split('/').at(-1)!.replace(/\.md$/, ''),
    position: documentPositions.get(document.id),
    data: document
  })),
  edges: dataset.references.map((reference) => ({
    id: reference.id,
    source: reference.source,
    target: reference.target,
    directed: true,
    label: `${reference.source.split('/').at(-1)} → ${reference.label}`,
    data: reference
  }))
}
export const sourceUrl = (path: string, line?: number) =>
  `${dataset.provenance.repository}/blob/${dataset.provenance.revision}/${path}${line === undefined ? '' : `#L${line}`}`
