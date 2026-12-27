/// <reference lib="webworker" />

import {
  HierarchicalLayout,
  type HierarchicalLayoutOptions
} from './hierarchical.js'
import {
  createLayoutInputFromWorkerDto,
  serveLayoutWorker,
  type LayoutWorkerScope
} from './worker-protocol.js'

// Package-owned entry for createBrowserWorkerHierarchicalLayout.
serveLayoutWorker(
  self as unknown as LayoutWorkerScope,
  ({ snapshot, options, ...context }) =>
    new HierarchicalLayout(options as HierarchicalLayoutOptions).run(
      createLayoutInputFromWorkerDto(snapshot),
      context
    )
)
