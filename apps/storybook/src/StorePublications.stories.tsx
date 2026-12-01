import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import { inspectStorePublications } from './recipes/store-publications'
import source from './recipes/store-publications?raw'

export default {
  title: 'Create and update graphs/Record import and events',
  id: 'store-publications'
}

export const ReplayInventory = {
  name: 'Trace store publications from inventory records',
  render: function ReplayInventory() {
    const [result, setResult] =
      useState<Awaited<ReturnType<typeof inspectStorePublications>>>()
    async function run(mode: 'lifecycle' | 'invalid') {
      setResult(await inspectStorePublications(mode))
    }
    return (
      <Chrome>
        <h1>Trace store publications from inventory records</h1>
        <p>
          Map business records into a graph, compare a changed dependency, place
          neighbors from a local response and read the published changes in
          order.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => void run('lifecycle')}>
            Replay inventory import
          </button>
          <button type="button" onClick={() => void run('invalid')}>
            Reject a missing inventory key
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
