import React from 'react'
import { groupViewNodeId, installGraphExtension } from '@graphspotlight/engine'
import {
  Graph,
  type GraphRef,
  type GraphSelectionState
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  createCanvasRingVisual,
  type GraphLayerHandle
} from '@graphspotlight/renderer'

const graph = {
  nodes: [
    { id: 'a', label: 'Intake', position: { x: -94, y: -45 } },
    { id: 'b', label: 'Queue', position: { x: -75, y: 38 } },
    { id: 'c', label: 'Worker', position: { x: 82, y: 0 } }
  ],
  edges: [
    { id: 'a-c', source: 'a', target: 'c' },
    { id: 'b-c', source: 'b', target: 'c' }
  ]
}
const themes = {
  light: { backgroundColor: '#ffffff' },
  dark: { backgroundColor: '#172437', label: { color: '#f0f5ff' } }
}
const group = { id: 'queue', nodeIds: ['a', 'b'], label: 'Input queue' }
const guide = { x: 12, y: 12, width: 34, height: 5, fill: '#2869ad' }

function download(dataUrl: string, filename: string) {
  const link = document.createElement('a')
  link.href = dataUrl
  link.download = filename
  link.click()
}

export function RendererExample() {
  const [dark, setDark] = React.useState(false)
  const [collapsed, setCollapsed] = React.useState(false)
  const [guideVisible, setGuideVisible] = React.useState(true)
  const [selection, setSelection] = React.useState<GraphSelectionState>({
    selectedNodeIds: ['c'],
    selectedEdgeIds: []
  })
  const [frame, setFrame] = React.useState({
    group: false,
    layer: false,
    selected: ''
  })
  const [lifecycle, setLifecycle] = React.useState({ mounted: 0, retired: 0 })
  const ref = React.useRef<GraphRef>(null)
  const canvas = React.useRef<CanvasGraphRenderer | null>(null)
  const layer = React.useRef<GraphLayerHandle | null>(null)
  const factory = React.useCallback(() => {
    const ring = createCanvasRingVisual({ radius: 11, innerRadius: 6 })
    const renderer = new CanvasGraphRenderer({
      visuals: { node: (node) => (node.id === 'c' ? ring : null) }
    })
    canvas.current = renderer
    return renderer
  }, [])

  function setGroups(api: GraphRef | null, next: boolean) {
    api?.getEngine()?.setViewGroups({
      groups: [group],
      collapsedGroupIds: next ? [group.id] : []
    })
  }

  function ready(api: GraphRef) {
    const engine = api.getEngine()
    const renderer = canvas.current
    if (!engine || !renderer) return
    setGroups(api, collapsed)
    installGraphExtension(engine, {
      id: 'host-guide-owner',
      category: 'plugin',
      activate(scope) {
        const handle = renderer.addLayer({
          id: 'host-guide',
          type: 'canvas',
          order: 'overlay',
          coordinates: 'screen',
          draw(context) {
            context.fillStyle = guide.fill
            context.fillRect(guide.x, guide.y, guide.width, guide.height)
          },
          svg: () => [{ type: 'rect', ...guide }]
        })
        layer.current = handle
        if (!guideVisible) handle.disable()
        setLifecycle((current) => ({
          ...current,
          mounted: current.mounted + 1
        }))
        scope.onCleanup(() => {
          handle.dispose()
          if (layer.current === handle) layer.current = null
          if (canvas.current === renderer) canvas.current = null
          setLifecycle((current) => ({
            ...current,
            retired: current.retired + 1
          }))
        })
        const update = () => {
          setFrame({
            group: engine
              .viewSnapshot()
              .nodes.some(({ id }) => id === groupViewNodeId(group.id)),
            layer: handle.enabled,
            selected: engine
              .getInteractionState()
              .selectedNodeIds.map(String)
              .join(', ')
          })
        }
        scope.onCleanup(engine.onLifecycle('render:after', update))
        update()
      }
    })
  }

  return (
    <main>
      <h1>Renderer, layers and export</h1>
      <div className="actions">
        <label>
          <input
            type="checkbox"
            checked={dark}
            onChange={(event) => setDark(event.target.checked)}
          />
          Dark theme
        </label>
        <label>
          <input
            type="checkbox"
            checked={collapsed}
            onChange={(event) => {
              setCollapsed(event.target.checked)
              setGroups(ref.current, event.target.checked)
            }}
          />
          Collapse input queue
        </label>
        <label>
          <input
            type="checkbox"
            checked={guideVisible}
            onChange={(event) => {
              setGuideVisible(event.target.checked)
              if (event.target.checked) layer.current?.enable()
              else layer.current?.disable()
            }}
          />
          Show guide layer
        </label>
      </div>
      <div
        className="graph"
        data-mounted={lifecycle.mounted}
        data-retired={lifecycle.retired}
      >
        <Graph
          ref={ref}
          graph={graph}
          ariaLabel="Export graph"
          style={{ height: 330 }}
          theme={dark ? themes.dark : themes.light}
          rendererFactory={factory}
          selection={selection}
          onSelectionChange={setSelection}
          onReady={ready}
        />
      </div>
      <p role="status">
        Queue {frame.group ? 'collapsed' : 'expanded'}. Guide{' '}
        {frame.layer ? 'visible' : 'hidden'}. Selected{' '}
        {frame.selected || 'none'}.
      </p>
      <div className="actions">
        <button
          type="button"
          onClick={() => {
            const png = canvas.current?.exportImage({ scope: 'viewport' })
            if (png) download(png.dataUrl, 'graph.png')
          }}
        >
          Download PNG
        </button>
        <button
          type="button"
          onClick={() => {
            const svg = canvas.current?.exportSvg({ scope: 'viewport' })
            if (svg) download(svg.dataUrl, 'graph.svg')
          }}
        >
          Download SVG
        </button>
      </div>
    </main>
  )
}
