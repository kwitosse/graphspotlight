import { createElement as h, createRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Graph,
  GraphControls,
  GraphMinimap,
  type GraphRef
} from '@graphspotlight/react'
import {
  createForceLayout,
  createHierarchicalLayout
} from '@graphspotlight/layouts'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway with a name that needs two lines' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' }
  ],
  edges: [
    { id: 'a', source: 'gateway', target: 'orders', label: 'calls' },
    { id: 'b', source: 'orders', target: 'payments' }
  ]
}
const layouts = {
  hierarchical: createHierarchicalLayout({ nodeSpacing: 100 }),
  force: createForceLayout()
}
// Rounded minimap nodes and wrapped labels use the newest browser functions.
const styleRules = {
  nodes: [
    {
      id: 'node',
      appearance: () => ({
        node: { shape: 'pill', radius: 24 },
        label: { maxWidth: 90, maxLines: 2 }
      })
    }
  ]
}
const ref = createRef<GraphRef>()
const createWebGL = () => new WebGLGraphRenderer()
const webgl = new URLSearchParams(location.search).has('webgl')

function App() {
  const [selected, setSelected] = useState('')
  const [layout, setLayout] = useState<keyof typeof layouts>('hierarchical')
  return h(
    'main',
    null,
    h(
      Graph,
      {
        ref,
        graph,
        layout: layouts[layout],
        styleRules,
        ariaLabel: 'Services',
        style: { width: 640, height: 420 },
        fitToViewOnLayout: { padding: 32 },
        rendererFactory: webgl ? createWebGL : undefined,
        onSelectionChange: ({ selectedNodeIds }) =>
          setSelected([...selectedNodeIds].join())
      } as never,
      h(GraphControls),
      h(GraphMinimap)
    ),
    h('output', { id: 'selected' }, selected),
    h('button', { id: 'force', onClick: () => setLayout('force') }, 'Force')
  )
}

Object.assign(window, { graphRef: ref })
createRoot(document.querySelector('#root')!).render(h(App))
