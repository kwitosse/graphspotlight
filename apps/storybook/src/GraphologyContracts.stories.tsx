import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  graphologyPresets,
  inspectGraphologyExport,
  inspectGraphologyMapping,
  inspectGraphologyPull,
  type GraphologyPreset
} from './recipes/graphology-contracts'
import source from './recipes/graphology-contracts?raw'

export default {
  title: 'Editing, import and export/JSON and Graphology',
  id: 'graphology-contracts',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const WalkThrough = {
  name: 'Exchange data with Graphology',
  render: function GraphologyContracts() {
    const [mode, setMode] = useState('mapping')
    const [preset, setPreset] = useState<GraphologyPreset>('Normal pull')
    const [project, setProject] = useState(false)
    const result =
      mode === 'mapping'
        ? inspectGraphologyMapping()
        : mode === 'pull'
          ? inspectGraphologyPull(preset)
          : inspectGraphologyExport(project)
    return (
      <Chrome>
        <h1>Exchange data with Graphology</h1>
        <p>
          Convert a Graphology graph, load it into GraphSpotlight and export it
          as a new Graphology graph.
        </p>
        <label>
          Workflow{' '}
          <select
            value={mode}
            onChange={(event) => setMode(event.target.value)}
          >
            <option value="mapping">Map the source</option>
            <option value="pull">Pull into Core</option>
            <option value="export">Export a snapshot</option>
          </select>
        </label>
        {mode === 'pull' && (
          <label>
            Pull case{' '}
            <select
              value={preset}
              onChange={(event) =>
                setPreset(event.target.value as GraphologyPreset)
              }
            >
              {graphologyPresets.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        )}
        {mode === 'export' && (
          <label>
            <input
              type="checkbox"
              checked={project}
              onChange={(event) => setProject(event.target.checked)}
            />{' '}
            Project custom attributes
          </label>
        )}
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
