import { Graph, GraphControls, type GraphRef } from '@graphspotlight/react'
import { useRef, useState } from 'react'
import { loadNeighbors, start, type City } from './cities'
import { downloadPicture, downloadTables } from './files'
import { readSaved, save, type Saved } from './saved'
import { useSteps } from './useSteps'

interface Session {
  id: number
  camera?: Saved<City>['camera']
}

export function Explorer() {
  const view = useRef<GraphRef<City>>(null)
  const { graph, canUndo, add, undo, reset } = useSteps(start)
  const [session, setSession] = useState<Session>({ id: 0 })
  const [message, setMessage] = useState('Click a city to load its lines.')

  async function expand(id: string) {
    try {
      add(await loadNeighbors(id))
      setMessage('')
    } catch (error) {
      setMessage(`Could not load ${id}. ${String(error)}`)
    }
  }
  function restore() {
    const saved = readSaved<City>()
    if (!saved) return setMessage('Nothing is saved yet.')
    reset(saved.graph)
    setSession(({ id }) => ({ id: id + 1, camera: saved.camera }))
    setMessage('Restored.')
  }

  return (
    <>
      <button type="button" disabled={!canUndo} onClick={undo}>
        Undo
      </button>{' '}
      <button
        type="button"
        onClick={() => {
          save(view.current)
          setMessage('Saved.')
        }}
      >
        Save
      </button>{' '}
      <button type="button" onClick={restore}>
        Restore
      </button>{' '}
      <button type="button" onClick={() => downloadPicture(view.current)}>
        Picture
      </button>{' '}
      <button type="button" onClick={() => downloadTables(graph)}>
        Tables
      </button>
      <Graph
        // A new key starts the graph again, with the saved camera.
        key={session.id}
        defaultViewport={session.camera}
        ref={view}
        graph={graph}
        graphUpdatePolicy="preserve"
        followNewNodes
        onNodeClick={({ nodeId }) => expand(String(nodeId))}
        ariaLabel="Train lines"
        style={{ width: '100%', height: 480 }}
      >
        <GraphControls />
      </Graph>
      <p role="status">{message}</p>
    </>
  )
}
