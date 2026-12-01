import type { RawGraph } from '@graphspotlight/core'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import { Graph, type GraphProps } from '@graphspotlight/svelte'

export const DemoGraph = Graph
const createLayout = () => createBrowserWorkerForceLayout({ iterations: 12 })

type Callbacks = Pick<
  GraphProps,
  | 'ongraphEvent'
  | 'onviewportChange'
  | 'onready'
  | 'onselectionChange'
  | 'onerror'
>

export function demoBindings(
  graph: RawGraph,
  callbacks: Callbacks
): GraphProps {
  return {
    graph,
    createLayout,
    ariaLabel: 'Service dependency graph',
    ongraphEvent: callbacks.ongraphEvent,
    onviewportChange: callbacks.onviewportChange,
    onready: callbacks.onready,
    onselectionChange: callbacks.onselectionChange,
    onerror: callbacks.onerror
  }
}
