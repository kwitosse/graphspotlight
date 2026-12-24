import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import { inspectServiceRecords } from './recipes/service-records'
import source from './recipes/service-records?raw'

export default {
  title: 'Editing, import and export/Record updates',
  id: 'service-records',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const modes = {
  upsert: 'Merge the incoming records',
  replace: 'Replace the source graph',
  events: 'Apply and inspect individual graph events',
  reject: 'Reject an unknown endpoint'
} as const

export const InspectUpdates = {
  name: 'Update a graph from new records',
  render: function ServiceRecords() {
    const [mode, setMode] = useState<keyof typeof modes>('upsert')
    return (
      <Chrome>
        <h1>Update a graph from new records</h1>
        <p>
          Update some records, replace all of them, or send invalid ones. See
          what changes in the graph and which events it sends.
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
