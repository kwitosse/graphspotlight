import type { RawGraph } from '@graphora/core'
import dataset from './dataset.json'

export { dataset }
export type DocumentData = (typeof dataset.documents)[number]
export type ReferenceData = (typeof dataset.references)[number]
export const initialTopic = 'graph-library/docs/concepts/saved-views.md'
export const categories = [
  ...new Set(dataset.documents.map((item) => item.category))
]
// App-owned display names only; immutable titles and paths remain in data/details.
const documentLabels: Record<string, string> = {
  'README.md': 'Concepts',
  'accessibility-and-input.md': 'Accessibility',
  'composable-views.md': 'Composable views',
  'graph-data.md': 'Graph data',
  'graph-investigations.md': 'Investigations',
  'machine-readable-docs.md': 'JSON contracts',
  'reusable-exploration.md': 'Reusable\nexploration',
  'saved-views.md': 'Saved views',
  'style-scales.md': 'Style scales',
  'index.md': 'Getting started',
  'react.md': 'React',
  'vanilla.md': 'Vanilla',
  'dependency-explorer.md': 'Dependencies',
  'geographic-infrastructure.md': 'Geographic\ninfrastructure'
}
export const documentPositions = new Map(
  dataset.documents.map((document) => {
    const peers = dataset.documents.filter(
      (item) => item.category === document.category
    )
    const row = peers.indexOf(document) - (peers.length - 1) / 2
    return [
      document.id,
      {
        x: categories.indexOf(document.category) * 350 - 350,
        // Unequal row gaps separate reference midpoints in a directory column.
        y: row * 150 + row * row * 8
      }
    ]
  })
)
export const documentGraph: RawGraph<DocumentData, ReferenceData> = {
  nodes: dataset.documents.map((document) => ({
    id: document.id,
    label: documentLabels[document.id.split('/').at(-1)!],
    position: documentPositions.get(document.id),
    data: document
  })),
  edges: dataset.references.map((reference) => ({
    id: reference.id,
    source: reference.source,
    target: reference.target,
    directed: true,
    label: `L${reference.line}.${reference.ordinal}`,
    data: reference
  }))
}
export const sourceUrl = (path: string, line?: number) =>
  `${dataset.provenance.repository}/blob/${dataset.provenance.revision}/${path}${line === undefined ? '' : `#L${line}`}`
