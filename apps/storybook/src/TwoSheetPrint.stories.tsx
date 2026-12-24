import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { createTwoSheetPrintDocument } from './recipes/two-sheet-print'
import source from './recipes/two-sheet-print?raw'

export default {
  title: 'Editing, import and export/Image and print export',
  id: 'two-sheet-print',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const FollowAcrossSheets = {
  name: 'Print a graph across two sheets',
  render: function FollowAcrossSheets() {
    const preview = useRef<HTMLIFrameElement>(null)
    const [documentUrl, setDocumentUrl] = useState('')
    const [ready, setReady] = useState(false)
    useEffect(() => {
      const blob = new Blob([createTwoSheetPrintDocument(document)], {
        type: 'text/html'
      })
      const url = URL.createObjectURL(blob)
      setDocumentUrl(url)
      return () => URL.revokeObjectURL(url)
    }, [])

    return (
      <Chrome>
        <h1>Print a graph across two sheets</h1>
        <p>
          Both sheets use the same scale. Match a cut edge by its ID and use the
          incoming or outgoing reference to find the other end.
        </p>
        <button
          type="button"
          disabled={!ready}
          onClick={() => preview.current?.contentWindow?.print()}
        >
          Print both sheets
        </button>
        {documentUrl && (
          <iframe
            className="catalog-preview"
            style={{ height: 630, marginTop: 16 }}
            ref={preview}
            onLoad={() => setReady(true)}
            title="Two-sheet print preview"
            sandbox="allow-same-origin allow-modals"
            src={documentUrl}
          />
        )}
        <p>
          <a href="../docs/guides/two-sheet-print.html">
            Read the print and Visio decisions
          </a>
        </p>
        <Source source={source} />
      </Chrome>
    )
  }
}
