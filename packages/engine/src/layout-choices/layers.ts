import { createHierarchicalLayout } from '@graphspotlight/layouts'

// Loaded when someone chooses it. Once people know the picture, `keepOrder`
// keeps it calm when the data changes.
export const createLayers = (direction: 'TB' | 'LR', keepOrder: boolean) =>
  createHierarchicalLayout({ direction, keepOrder })
