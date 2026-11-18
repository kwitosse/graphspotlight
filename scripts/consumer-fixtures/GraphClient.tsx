'use client'

import * as React from 'react'
import type { RawGraph } from '@graphora/core'
import { createBrowserWorkerForceLayout } from '@graphora/layouts'
import { Graph, type GraphRef } from '@graphora/react'
import { theme } from './graph.js'

/** Graph is serializable. A ref is optional and belongs to a client parent. */
export const GraphClient = React.forwardRef<GraphRef, { graph: RawGraph }>(
  function GraphClient({ graph }, ref) {
    const layout = React.useMemo(
      () => createBrowserWorkerForceLayout({ seed: 82, iterations: 24 }),
      []
    )
    React.useEffect(() => () => layout.dispose(), [layout])
    return (
      <Graph
        ref={ref}
        graph={graph}
        layout={layout}
        fitToViewOnLayout={{ padding: 48 }}
        theme={theme}
        className="graph-surface"
        ariaLabel="Installed service dependency graph"
      />
    )
  }
)
