import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  inspectPlacementQueue,
  type QueueCase
} from './recipes/placement-queue'
import source from './recipes/placement-queue?raw'

export default {
  title: 'Lay out graphs/Incremental placement queue',
  id: 'placement-queue'
}

const options: [QueueCase, string][] = [
  ['place', 'Place the measured worker'],
  ['cancel job', 'Cancel queued work'],
  ['obsolete', 'Expire the application request'],
  ['limited', 'Limit the source to two nodes'],
  ['disabled', 'Disable placement and re-enable the queue']
]

export const PlaceWithinBudget = {
  name: 'Place added services within a bounded queue',
  render: function PlaceWithinBudget() {
    const [mode, setMode] = useState<QueueCase>('place')
    const [busy, setBusy] = useState(false)
    const [result, setResult] = useState<unknown>()
    async function run() {
      setBusy(true)
      try {
        setResult(await inspectPlacementQueue(mode))
      } finally {
        setBusy(false)
      }
    }
    return (
      <Chrome>
        <h1>Place added services within a bounded queue</h1>
        <p>
          Insert a measured worker inside an allowed region while keeping the
          existing services fixed. Compare successful placement with
          cancellation, a stale request and the source budget.
        </p>
        <div className="catalog-controls">
          <label>
            Scenario{' '}
            <select
              value={mode}
              disabled={busy}
              onChange={(event) => setMode(event.target.value as QueueCase)}
            >
              {options.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={busy} onClick={() => void run()}>
            Run placement queue
          </button>
        </div>
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
