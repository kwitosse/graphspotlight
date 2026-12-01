import { useEffect, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  compareDefaultLayouts,
  compareOverlapRepair,
  insertAudit,
  validateLayoutDiagnostics
} from './recipes/layout-workbench'
import source from './recipes/layout-workbench?raw'

export default {
  title: 'Arrange and present/Layout workbench',
  id: 'layout-workbench'
}

export const AlgorithmsAndDiagnostics = {
  name: 'Inspect layout defaults, repair, insertion and diagnostics',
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
        <h1>Inspect layout defaults, repair, insertion and diagnostics</h1>
        <p>
          Compare three algorithms, then inspect measured repair, local
          insertion and failure reports on the same service graph.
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
