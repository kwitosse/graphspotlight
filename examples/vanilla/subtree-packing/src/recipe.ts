import { createTreeLayout } from '@graphspotlight/layouts'

export type Packing = 'interval' | 'compact'

export function createPackingLayout(packing: Packing = 'interval') {
  return createTreeLayout({
    subtreePacking: packing,
    nodeGap: 24,
    levelGap: 54
  })
}

export const cardPadding = 4

export const cards = [
  { id: 'root', label: 'Storefront', width: 144, height: 40 },
  { id: 'a', parent: 'root', label: 'Catalog', width: 112, height: 56 },
  { id: 'b', parent: 'root', label: 'Delivery', width: 120, height: 42 },
  { id: 'a1', parent: 'a', label: 'Search index', width: 166, height: 52 },
  { id: 'a2', parent: 'a', label: 'Stock lookup', width: 153, height: 64 },
  { id: 'a3', parent: 'a', label: 'Product media', width: 169, height: 52 },
  { id: 'b1', parent: 'b', label: 'Dispatch', width: 108, height: 45 },
  { id: 'a2-note', parent: 'a2', label: 'Cache', width: 88, height: 41 },
  { id: 'b1a', parent: 'b1', label: 'Carrier API', width: 162, height: 54 },
  {
    id: 'b1b',
    parent: 'b1',
    label: 'Delivery tracker',
    width: 179,
    height: 56
  },
  { id: 'b1c', parent: 'b1', label: 'Rate quotes', width: 144, height: 40 }
]

export const connections = cards.flatMap(({ id, parent }) =>
  parent === undefined
    ? []
    : [{ id, source: parent, target: id, directed: true }]
)
