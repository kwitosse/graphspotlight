import { useEffect, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { Chrome, Source } from './Chrome'
import { runPriorityForce } from './recipes/priority-force'
import source from './recipes/priority-force?raw'

export default {
  title: 'Layouts/Force',
  id: 'priority-force',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const CompareImpulses = {
  name: 'Tune node mass and spring strength',
  render: function CompareImpulses() {
    const [mass, setMass] = useState(1)
    const [spring, setSpring] = useState(0.4)
    const [result, setResult] =
      useState<Awaited<ReturnType<typeof runPriorityForce>>>()
    const [status, setStatus] = useState('')
    useEffect(() => {
      const controller = new AbortController()
      setResult(undefined)
      setStatus('Running one tick…')
      Promise.all(
        (['cpu', 'worker'] as const).map((backend) =>
          runPriorityForce(mass, spring, backend, controller.signal)
        )
      )
        .then(([cpu, worker]) => {
          if (controller.signal.aborted) return
          const delta = Math.max(
            ...cpu.nodes.map(({ position }, i) =>
              Math.hypot(
                position.x - worker.nodes[i].position.x,
                position.y - worker.nodes[i].position.y
              )
            )
          )
          setResult(cpu)
          setStatus(
            'CPU / Worker maximum position difference: ' +
              delta.toExponential(2) +
              ' world units.'
          )
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setStatus(String(error))
        })
      return () => controller.abort()
    }, [mass, spring])
    return (
      <Chrome>
        <h1>Tune node mass and spring strength</h1>
        <p>
          Change the mass and spring values and see how far the nodes move. The
          anchor is pinned, and every run starts from the same positions.
        </p>
        <div className="catalog-controls">
          <label>
            Priority mass{' '}
            <select
              value={mass}
              onChange={(e) => setMass(Number(e.currentTarget.value))}
            >
              {[1, 2, 4].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Priority–Peer spring strength{' '}
            <select
              value={spring}
              onChange={(e) => setSpring(Number(e.currentTarget.value))}
            >
              {[0, 0.2, 0.4, 0.8].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
        <p role="status">{status}</p>
        {result && (
          <>
            <Graph
              graph={result}
              interactive={false}
              ariaLabel="Positions after one tick"
              style={{ height: 225 }}
            />
            <table>
              <caption>Travel after one tick (world units)</caption>
              <thead>
                <tr>
                  <th scope="col">Node</th>
                  <th scope="col">Distance moved</th>
                </tr>
              </thead>
              <tbody>
                {result.nodes.map((node) => (
                  <tr key={node.id}>
                    <th scope="row">{node.label}</th>
                    <td>{node.moved.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <p>
          Increase Priority mass to reduce its initial movement. Increase spring
          strength to pull both endpoints harder. A heavier node still moves.
          Use a pin when its position must stay fixed.
        </p>
        <Source source={source} />
      </Chrome>
    )
  }
}
