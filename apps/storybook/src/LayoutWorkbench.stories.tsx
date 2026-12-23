import { useEffect, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  compareDefaultLayouts,
  comparePlacementVariants,
  compareOverlapRepair,
  defaultPlacement,
  insertAudit,
  placementMatrix,
  type PlacementChoice,
  validateLayoutDiagnostics
} from './recipes/layout-workbench'
import source from './recipes/layout-workbench?raw'

export default {
  title: 'Layouts/Diagnostics',
  id: 'layout-workbench',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const AlgorithmsAndDiagnostics = {
  name: 'See how layouts handle edits and limits',
  render: function LayoutWorkbench() {
    const [operation, setOperation] = useState('defaults')
    const [limited, setLimited] = useState(false)
    const [result, setResult] = useState('')
    useEffect(() => {
      let latest = true
      setResult('Running layout…')
      async function run() {
        const value =
          operation === 'defaults'
            ? compareDefaultLayouts()
            : operation === 'repair'
              ? compareOverlapRepair(limited)
              : operation === 'insert'
                ? await insertAudit(limited)
                : await validateLayoutDiagnostics(limited)
        if (latest) setResult(JSON.stringify(value, null, 2))
      }
      void run().catch((error: unknown) => {
        if (latest) setResult(String(error))
      })
      return () => {
        latest = false
      }
    }, [operation, limited])
    return (
      <Chrome>
        <h1>See how layouts handle edits and limits</h1>
        <p>
          Compare three layouts of the same service graph. Then resize a node,
          insert one, and see what is reported when a layout fails.
        </p>
        <label>
          Layout operation{' '}
          <select
            value={operation}
            onChange={(event) => {
              setOperation(event.target.value)
              setLimited(false)
            }}
          >
            <option value="defaults">Compare defaults</option>
            <option value="repair">Repair overlap</option>
            <option value="insert">Insert audit service</option>
            <option value="diagnostics">Validate diagnostics</option>
          </select>
        </label>
        {operation !== 'defaults' && (
          <label>
            <input
              type="checkbox"
              checked={limited}
              onChange={(event) => setLimited(event.target.checked)}
            />{' '}
            Test the failure boundary
          </label>
        )}
        <pre role="status" tabIndex={0}>
          {result}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}

export const ComparePlacementVariants = {
  name: 'Compare hierarchy and tree options',
  render: function ComparePlacements() {
    const [choice, setChoice] = useState<PlacementChoice>(defaultPlacement)
    const comparison = comparePlacementVariants(choice)
    const row = placementMatrix.find(({ choices }) =>
      choices.some(({ id }) => id === choice)
    )!
    const selected = row.choices.find(({ id }) => id === choice)!
    function placement(result: typeof comparison.baseline, key: string) {
      const { x, y } = result.positions.find(
        (item) => item.key === key
      )!.position
      const group = result.groups.find(({ nodeKeys }) =>
        nodeKeys.includes(key)
      )!
      return group.label + ' · (' + x.toFixed(2) + ', ' + y.toFixed(2) + ')'
    }

    return (
      <Chrome>
        <h1>Compare hierarchy and tree options</h1>
        <p>
          Pick an option to compare its node positions with the first one in
          that row. Every run uses the same three services.
        </p>
        <table aria-label="Layout comparison matrix">
          <thead>
            <tr>
              <th scope="col">Task</th>
              <th scope="col">Variants</th>
              <th scope="col">Boundary</th>
            </tr>
          </thead>
          <tbody>
            {placementMatrix.map(({ task, choices, limitation }) => (
              <tr key={task}>
                <th scope="row">{task}</th>
                <td>
                  <div className="catalog-controls">
                    {choices.map(({ id, label }) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={choice === id}
                        onClick={() => setChoice(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </td>
                <td>{limitation}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={() => setChoice(defaultPlacement)}>
          Reset comparison
        </button>

        <h2>Node positions in world units</h2>
        <p role="status">
          {selected.label}.{' '}
          {comparison.samePositions
            ? 'Same positions as the baseline on this fixture.'
            : 'Positions differ from the baseline.'}
        </p>
        <table aria-label="Input services and output positions">
          <thead>
            <tr>
              <th scope="col">Service</th>
              <th scope="col">Type and group</th>
              <th scope="col">Baseline · {row.choices[0].label}</th>
              <th scope="col">Selected · {selected.label}</th>
            </tr>
          </thead>
          <tbody>
            {comparison.fixture.nodes.map(({ id, type, group }) => (
              <tr key={id}>
                <th scope="row">{id}</th>
                <td>
                  {type} · {group}
                </td>
                <td>{placement(comparison.baseline, id)}</td>
                <td>{placement(comparison.selected, id)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <details>
          <summary>Input, options and full coordinates</summary>
          <pre aria-label="Layout comparison data" tabIndex={0}>
            {JSON.stringify(comparison, null, 2)}
          </pre>
        </details>
        <Source source={source} />
      </Chrome>
    )
  }
}
