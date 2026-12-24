import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  inspectPlacementQueue,
  type QueueCase
} from './recipes/placement-queue'
import source from './recipes/placement-queue?raw'

export default {
  title: 'Layouts/Updates and preview',
  id: 'placement-queue',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const options: [QueueCase, string][] = [
  ['place', 'Place the new worker'],
  ['cancel job', 'Cancel queued work'],
  ['obsolete', 'Send an outdated request'],
  ['limited', 'Limit the source to two nodes'],
  ['disabled', 'Disable placement and re-enable the queue']
]

export const PlaceWithinBudget = {
  name: 'Place a new node without moving others',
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
        <h1>Place a new node without moving others</h1>
        <p>
          Add a worker inside an allowed area while the existing services stay
          where they are. Then compare a cancelled request, an outdated one and
          one that exceeds the limit.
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
