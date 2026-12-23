import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import { inspectStorePublications } from './recipes/store-publications'
import source from './recipes/store-publications?raw'

export default {
  title: 'Editing, import and export/Record updates',
  id: 'store-publications',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const ReplayInventory = {
  name: 'Turn inventory changes into graph updates',
  render: function ReplayInventory() {
    const [result, setResult] =
      useState<Awaited<ReturnType<typeof inspectStorePublications>>>()
    async function run(mode: 'lifecycle' | 'invalid') {
      setResult(await inspectStorePublications(mode))
    }
    return (
      <Chrome>
        <h1>Turn inventory changes into graph updates</h1>
        <p>
          Start with inventory records, change a dependency and add neighbors
          from a sample response. The log lists each change in order.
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
