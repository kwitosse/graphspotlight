'use client'

import * as React from 'react'
import type { RawGraph } from '@graphspotlight/core'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { theme } from './graph.js'

/** Graph is serializable. A ref is optional and belongs to a client parent. */
export const GraphClient = React.forwardRef<GraphRef, { graph: RawGraph }>(
  function GraphClient({ graph }, ref) {
    const [layout, setLayout] =
      React.useState<ReturnType<typeof createBrowserWorkerForceLayout>>()
    React.useEffect(() => {
      const current = createBrowserWorkerForceLayout({
        seed: 82,
        iterations: 24
      })
      setLayout(current)
      return () => {
        // Next.js can hide this page and show it again with the same state.
        setLayout(undefined)
        current.dispose()
      }
    }, [])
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
