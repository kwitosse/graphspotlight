import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { KindIcon } from './KindIcon'
import type { KnowledgeRow, KnowledgeSource } from './neo4j/source'
import { toMessage } from './useKnowledgeGraph'

/** Searches the whole database, not only the nodes on screen. */
export function Search(props: {
  source: KnowledgeSource
  onOpen(row: KnowledgeRow): void
}) {
  const { source, onOpen } = props
  const [text, setText] = useState('')
  const [rows, setRows] = useState<KnowledgeRow[]>()
  const [error, setError] = useState<string>()
  const query = text.trim()

  useEffect(() => {
    setError(undefined)
    if (query.length < 2) {
      setRows(undefined)
      return
    }
    const request = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const found = await source.search(query, request.signal)
        if (!request.signal.aborted) setRows(found)
      } catch (reason) {
        if (!request.signal.aborted) setError(toMessage(reason))
      }
    }, 200)
    return () => {
      clearTimeout(timer)
      request.abort()
    }
  }, [source, query])

  return (
    <div className="search" role="search">
      <label htmlFor="search">
        <span className="sr-only">Search the whole database</span>
        <Icon name="search" />
      </label>
      <input
        id="search"
        type="search"
        placeholder="Search all data, for example “roof” or “Amara”"
        autoComplete="off"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {(rows || error) && (
        // Keep the focus in the field, because the results close without it.
        <div className="menu" onMouseDown={(event) => event.preventDefault()}>
          {!error &&
            rows?.map((row) => {
              const { node } = row
              const kind = node.labels[0] ?? 'Node'
              return (
                <button
                  key={node.elementId}
                  type="button"
                  onClick={() => {
                    setText('')
                    onOpen(row)
                  }}
                >
                  <KindIcon kind={kind} />
                  {String(
                    node.properties.name ?? node.properties.title ?? kind
                  )}
                  <small>{kind}</small>
                </button>
              )
            })}
          {error ? (
            <p role="alert">Search failed. {error}</p>
          ) : (
            rows?.length === 0 && (
              <p role="status">Nothing found for “{query}”.</p>
            )
          )}
        </div>
      )}
    </div>
  )
}
