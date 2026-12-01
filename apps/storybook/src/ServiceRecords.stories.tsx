import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import { inspectServiceRecords } from './recipes/service-records'
import source from './recipes/service-records?raw'

export default {
  title: 'Create and update graphs/Service records and events',
  id: 'service-records'
}

const modes = {
  upsert: 'Merge the incoming records',
  replace: 'Replace the source graph',
  events: 'Apply and inspect individual graph events',
  reject: 'Reject an unknown endpoint'
} as const

export const InspectUpdates = {
  name: 'Reconcile service records and inspect graph events',
  render: function ServiceRecords() {
    const [mode, setMode] = useState<keyof typeof modes>('upsert')
    return (
      <Chrome>
        <h1>Reconcile service records and inspect graph events</h1>
        <p>
          Compare a partial upsert, a full replacement and a rejected input.
          Inspect the resulting graph indices and event payloads.
        </p>
        <div className="catalog-controls">
          <label>
            Update policy{' '}
            <select
              value={mode}
              onChange={(event) =>
                setMode(event.target.value as keyof typeof modes)
              }
            >
              {Object.entries(modes).map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <pre role="status" tabIndex={0}>
          {JSON.stringify(inspectServiceRecords(mode), null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
