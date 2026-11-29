import {
  Profiler,
  memo,
  useCallback,
  useRef,
  useState,
  type ProfilerOnRenderCallback
} from 'react'
import { createRoot } from 'react-dom/client'
import { createCircularLayout } from '@graphspotlight/layouts'
import { worldToScreen } from '@graphspotlight/renderer'
import {
  Graph,
  type GraphHoverTarget,
  type GraphRef,
  type GraphSelectionState
} from '@graphspotlight/react'
import type { ViewportState } from '@graphspotlight/renderer'
import { graph, markReadyOnLayout } from '../shared/graph'

/**
 * ADOPT-14 profiler fixture. Modes (query `?mode=`):
 * - quiet: app keeps only selection state; camera and hover stay inside Graphora.
 * - hover-state: app mirrors hover in React state (memoized details panel).
 * - viewport-state: app mirrors the camera in React state (memoized details panel).
 * - naive: app mirrors hover and camera, details panel is not memoized and
 *   callbacks are inline. Shows the cost of app-owned state placement.
 */
type Mode = 'quiet' | 'hover-state' | 'viewport-state' | 'naive'
const mode = (new URLSearchParams(location.search).get('mode') ??
  'quiet') as Mode
const layout = createCircularLayout()

const renders: Record<string, number> = {}
const commits: Record<string, { mount: number; update: number; ms: number }> =
  {}
const count = (name: string) => {
  renders[name] = (renders[name] ?? 0) + 1
}
const onRender: ProfilerOnRenderCallback = (id, phase, actualDuration) => {
  const entry = (commits[id] ??= { mount: 0, update: 0, ms: 0 })
  if (phase === 'mount') entry.mount += 1
  else entry.update += 1
  entry.ms += actualDuration
}

function DetailsBody({ selection }: { selection: GraphSelectionState | null }) {
  count('details')
  const id = selection?.selectedNodeIds[0]
  const node = graph.nodes.find((candidate) => candidate.id === id)
  return (
    <aside id="details">
      {node ? `${node.label} (${node.data?.team})` : 'Select a service.'}
    </aside>
  )
}
const MemoDetails = memo(DetailsBody)

function HoverReadout({ hover }: { hover: GraphHoverTarget | null }) {
  count('hover-readout')
  return (
    <output id="hover">
      {hover?.type === 'node' ? hover.nodeId : (hover?.type ?? 'none')}
    </output>
  )
}

function CameraReadout({ viewport }: { viewport: ViewportState | null }) {
  count('camera-readout')
  return (
    <output id="camera">
      {viewport ? `zoom ${viewport.zoom.toFixed(2)}` : 'zoom -'}
    </output>
  )
}

function App() {
  count('app')
  const view = useRef<GraphRef>(null)
  const [selection, setSelection] = useState<GraphSelectionState | null>(null)
  const [hover, setHover] = useState<GraphHoverTarget | null>(null)
  const [viewport, setViewport] = useState<ViewportState | null>(null)
  const onSelectionChange = useCallback(
    (next: GraphSelectionState) => setSelection(next),
    []
  )
  const onHoverChange = useCallback(
    (next: GraphHoverTarget | null) => setHover(next),
    []
  )
  const onViewportChange = useCallback(
    (next: ViewportState) => setViewport(next),
    []
  )
  const tracksHover = mode === 'hover-state' || mode === 'naive'
  const tracksCamera = mode === 'viewport-state' || mode === 'naive'
  ;(window as unknown as { adopt14: unknown }).adopt14 = {
    mode,
    renders,
    commits,
    reset() {
      for (const key of Object.keys(renders)) delete renders[key]
      for (const key of Object.keys(commits)) delete commits[key]
    },
    /** Client-space centers of all nodes, for pointer-driven hover. */
    points() {
      const engine = view.current?.getEngine()
      const host = document.querySelector('.graph')!.getBoundingClientRect()
      if (!engine) return []
      const viewportNow = engine.getViewport()
      return engine.snapshot().nodes.flatMap((node) => {
        if (node.position === null) return []
        const point = worldToScreen(viewportNow, node.position)
        return [{ id: node.id, x: host.left + point.x, y: host.top + point.y }]
      })
    },
    setZoom(zoom: number) {
      view.current?.setViewport({ zoom })
    }
  }
  return (
    <main>
      <Profiler id="graph" onRender={onRender}>
        <Graph
          ref={view}
          graph={graph}
          layout={layout}
          fitToViewOnLayout={{ padding: 32 }}
          className="graph"
          ariaLabel="Service ring"
          onReady={markReadyOnLayout}
          onSelectionChange={
            mode === 'naive' ? (next) => setSelection(next) : onSelectionChange
          }
          onHoverChange={
            tracksHover
              ? mode === 'naive'
                ? (next) => setHover(next)
                : onHoverChange
              : undefined
          }
          onViewportChange={
            tracksCamera
              ? mode === 'naive'
                ? (next) => setViewport(next)
                : onViewportChange
              : undefined
          }
        />
      </Profiler>
      <Profiler id="details" onRender={onRender}>
        {mode === 'naive' ? (
          <DetailsBody selection={selection} />
        ) : (
          <MemoDetails selection={selection} />
        )}
      </Profiler>
      {tracksHover && (
        <Profiler id="hover-readout" onRender={onRender}>
          <HoverReadout hover={hover} />
        </Profiler>
      )}
      {tracksCamera && (
        <Profiler id="camera-readout" onRender={onRender}>
          <CameraReadout viewport={viewport} />
        </Profiler>
      )}
    </main>
  )
}

createRoot(document.querySelector('#root')!).render(<App />)
