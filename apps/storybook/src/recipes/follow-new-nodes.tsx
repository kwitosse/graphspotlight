import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  GraphFollowNewNodesOptions,
  GraphRef,
  GraphViewportChangeSource
} from '@graphspotlight/react'
import { Graph } from '@graphspotlight/react'

const steps = [
  'Read ticket',
  'Search code',
  'Open cart.ts',
  'Run tests',
  'Edit cart.ts',
  'Add test',
  'Run tests again',
  'Fix rounding',
  'Run all tests',
  'Write summary'
]
const follow: GraphFollowNewNodesOptions = { padding: 60, durationMs: 500 }

/** Every step sits right of the one before, in a slight zigzag. */
function runWith(count: number) {
  const ids = Array.from({ length: count }, (_, i) => i)
  return {
    nodes: ids.map((id) => ({
      id,
      label: steps[id % steps.length],
      position: { x: id * 130, y: id % 2 === 0 ? 0 : 60 }
    })),
    edges: ids
      .slice(1)
      .map((id) => ({ source: id - 1, target: id, directed: true }))
  }
}

export function LiveRun() {
  const view = useRef<GraphRef>(null)
  const [count, setCount] = useState(3)
  const [running, setRunning] = useState(false)
  const [following, setFollowing] = useState(true)
  const graph = useMemo(() => runWith(count), [count])

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setCount((current) => current + 1), 250)
    return () => clearInterval(timer)
  }, [running])

  // The camera already stays where a person puts it. This shows the button.
  const stopForPerson = (_: unknown, source?: GraphViewportChangeSource) => {
    if (source === 'user') setFollowing(false)
  }

  return (
    <>
      <div className="catalog-controls">
        <button type="button" data-primary onClick={() => setRunning(!running)}>
          {running ? 'Pause run' : 'Start run'}
        </button>
        <button type="button" onClick={() => setCount(count + 1)}>
          Add step
        </button>
        <button
          type="button"
          onClick={() =>
            view.current?.fitToView({ nodeIds: [0, 1, 2], padding: 40 })
          }
        >
          Show first steps
        </button>
        <button
          type="button"
          disabled={following}
          onClick={() => {
            view.current?.fitToView({ nodeIds: [count - 1], maxZoom: 1 })
            setFollowing(true)
          }}
        >
          Follow the run
        </button>
      </div>
      <Graph
        ref={view}
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        defaultViewport={{ center: { x: 130, y: 30 }, zoom: 1 }}
        followNewNodes={following && follow}
        onViewportChange={stopForPerson}
        ariaLabel="Steps of a run"
        style={{ width: '100%', height: 320 }}
      />
      <p role="status">
        {count} steps. The camera {following ? 'follows' : 'stays'}.
      </p>
    </>
  )
}
