/// <reference lib="webworker" />

import {
  IncrementalLayout,
  type IncrementalLayoutOptions
} from './incremental.js'
import {
  createLayoutInputFromWorkerDto,
  serveLayoutWorker,
  type LayoutWorkerScope
} from './worker-protocol.js'

// Package-owned entry for createBrowserWorkerIncrementalLayout. The layout
// yields every eight ticks, so a protocol cancel is observed between chunks.
serveLayoutWorker(self as unknown as LayoutWorkerScope, (input, control) => {
  const layout = new IncrementalLayout(
    (input.options ?? {}) as IncrementalLayoutOptions
  )
  return layout
    .run(createLayoutInputFromWorkerDto(input.snapshot), {
      ...(input.geometry === undefined ? {} : { geometry: input.geometry }),
      signal: control.signal
    })
    .finally(() => layout.dispose())
})
