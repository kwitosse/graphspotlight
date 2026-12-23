import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  createClipboardExample,
  type ClipboardAction
} from './recipes/subgraph-edit-history'
import source from './recipes/subgraph-edit-history?raw'

export default {
  title: 'Editing, import and export/Clipboard and undo',
  id: 'subgraph-edit-history',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const actions: [ClipboardAction, string][] = [
  ['duplicate', 'Duplicate API and cache'],
  ['undo', 'Undo duplication'],
  ['redo', 'Redo duplication'],
  ['clear history', 'Clear history'],
  ['reject links', 'Reject external links'],
  ['reject format', 'Try a foreign clipboard']
]

export const ReplayClipboard = {
  name: 'Copy, paste and undo',
  render: function ReplayClipboard() {
    const workspace = useRef<ReturnType<typeof createClipboardExample>>()
    const [result, setResult] = useState<unknown>()
    useEffect(() => {
      const sample = createClipboardExample(setResult)
      workspace.current = sample
      return () => {
        workspace.current = undefined
        sample.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Copy, paste and undo</h1>
        <p>
          Copy two connected services and paste them with an offset. See their
          new IDs, then undo, redo or try to paste invalid data.
        </p>
        <div className="catalog-controls">
          {actions.map(([action, label]) => (
            <button
              key={action}
              type="button"
              onClick={() => workspace.current?.run(action)}
            >
              {label}
            </button>
          ))}
        </div>
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
