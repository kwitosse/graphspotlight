import { useEffect, useState } from 'react'
import { Chrome, CopyCode } from './Chrome'

type Contract = Index['contracts'][number]

/** The published file names entry points, stories and source files by their place. */
type PublishedIndex = Omit<Index, 'contracts'> & {
  sources: string[]
  contracts: (Omit<Contract, 'entry' | 'stories' | 'evidence'> & {
    stories: number[]
    evidence?: Omit<NonNullable<Contract['evidence']>, 'story' | 'source'> & {
      story: number
      source: number
    }
  })[]
}

interface Index {
  revision: string
  entries: { id: string }[]
  contracts: {
    id: string
    entry: string
    kind: string
    stories: string[]
    typeValues?: { example: string; cases: [string, string][] }
    evidence?: {
      story: string
      source: string
      line: number
      code: string
      mode: 'type' | 'runtime'
      fixture?: true
      through?: string
    }
  }[]
  stories: { id: string; title: string }[]
}

function filterParam(key: string) {
  const own = new URLSearchParams(window.location.search).get(key)
  try {
    return (
      own ?? new URLSearchParams(window.parent.location.search).get(key) ?? ''
    )
  } catch {
    return own ?? ''
  }
}

export default { title: 'API reference/Public exports', id: 'api-index' }

export const BrowseExports = {
  name: 'Browse public exports',
  render: function ApiIndex() {
    const [index, setIndex] = useState<Index>()
    const [error, setError] = useState(false)
    const [entry, setEntry] = useState('')
    const [query, setQuery] = useState(() => filterParam('q'))
    const [demo, setDemo] = useState(() => filterParam('demo'))
    const [limit, setLimit] = useState(40)
    useEffect(() => {
      const controller = new AbortController()
      void fetch('./coverage.json', { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Could not load API index.')
          const published = (await response.json()) as PublishedIndex
          setIndex({
            ...published,
            contracts: published.contracts.map(({ evidence, ...row }) => {
              const nameAt = row.id.indexOf('#')
              const entry =
                published.entries[Number(row.id.slice(0, nameAt))]!.id
              return {
                ...row,
                id: entry + row.id.slice(nameAt),
                entry,
                stories: row.stories.map(
                  (place) => published.stories[place]!.id
                ),
                ...(evidence && {
                  evidence: {
                    ...evidence,
                    story: published.stories[evidence.story]!.id,
                    source: published.sources[evidence.source]!
                  }
                })
              }
            })
          })
        })
        .catch(() => {
          if (!controller.signal.aborted) setError(true)
        })
      return () => controller.abort()
    }, [])
    const matches =
      index?.contracts.filter(
        (row) =>
          (!demo || row.stories.includes(demo)) &&
          (!entry || row.entry === entry) &&
          row.id.toLowerCase().includes(query.trim().toLowerCase())
      ) ?? []
    const titles = new Map(
      index?.stories.map((story) => [story.id, story.title])
    )
    return (
      <Chrome>
        <h1>Browse public exports</h1>
        <p>Find types, options and events by package or symbol.</p>
        {demo && (
          <div className="catalog-controls">
            <a
              href={'./?path=/story/' + encodeURIComponent(demo)}
              target="_top"
            >
              {titles.get(demo) ?? 'Back to demo'}
            </a>
            <button
              type="button"
              onClick={() => {
                setDemo('')
                setLimit(40)
              }}
            >
              Show all APIs
            </button>
          </div>
        )}
        <div className="api-filters">
          <label>
            Entry point{' '}
            <select
              value={entry}
              onChange={(event) => {
                setEntry(event.target.value)
                setLimit(40)
              }}
            >
              <option value="">All entry points</option>
              {index?.entries.map(({ id }) => (
                <option key={id}>{id}</option>
              ))}
            </select>
          </label>
          <label htmlFor="api-search">
            Public symbol or member
            <input
              id="api-search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setLimit(40)
              }}
            />
          </label>
        </div>
        <p>
          <a href="../docs/api/reference/index.html" target="_top">
            Full API reference
          </a>
        </p>
        {error ? (
          <p role="alert">The API index could not be loaded.</p>
        ) : !index ? (
          <p role="status">Loading API entries…</p>
        ) : (
          <p role="status">
            {matches.length} {matches.length === 1 ? 'result' : 'results'} ·
            Revision <code>{index.revision.slice(0, 12)}</code>
          </p>
        )}
        <ul className="catalog-index api-results">
          {matches.slice(0, limit).map((row) => (
            <li key={row.id}>
              <span>
                <code>{row.id.slice(row.entry.length + 1)}</code>
                <br />
                <small>{row.entry}</small>
              </span>
              <ul>
                {row.evidence && (
                  <li>
                    <a
                      href={'./?path=/story/' + row.evidence.story}
                      target="_top"
                    >
                      {titles.get(row.evidence.story)}
                    </a>
                    <br />
                    <small>
                      {row.evidence.mode === 'runtime'
                        ? row.evidence.fixture
                          ? 'Checked executable fixture'
                          : 'Runtime example'
                        : 'Type-checked usage'}
                    </small>
                    {row.evidence.through && (
                      <small>
                        {' '}
                        · Same declaration as{' '}
                        <code>{row.evidence.through}</code>
                      </small>
                    )}
                    <pre tabIndex={0}>
                      <code>{row.evidence.code}</code>
                    </pre>
                    <CopyCode source={row.evidence.code} />
                    <small>
                      {row.evidence.source}:{row.evidence.line}
                    </small>
                  </li>
                )}
                {row.stories
                  .filter((id) => id !== row.evidence?.story)
                  .slice(0, 3)
                  .map((id) => (
                    <li key={id}>
                      <a href={'./?path=/story/' + id} target="_top">
                        {titles.get(id) ?? id}
                      </a>
                    </li>
                  ))}
                {row.typeValues && (
                  <li>
                    <details>
                      <summary>Type-checked values</summary>
                      <dl>
                        {row.typeValues.cases.map(([value, meaning]) => (
                          <div key={value}>
                            <dt>
                              <code>{value}</code>
                            </dt>
                            <dd>{meaning}</dd>
                          </div>
                        ))}
                      </dl>
                      <CopyCode source={row.typeValues.example} />
                      <pre tabIndex={0}>
                        <code>{row.typeValues.example}</code>
                      </pre>
                    </details>
                  </li>
                )}
                {!row.evidence && !row.typeValues && (
                  <li>
                    <a href="../docs/api/reference/index.html" target="_top">
                      Read the declaration reference
                    </a>
                  </li>
                )}
              </ul>
            </li>
          ))}
        </ul>
        {matches.length > limit && (
          <button type="button" onClick={() => setLimit(limit + 40)}>
            Show 40 more results
          </button>
        )}
      </Chrome>
    )
  }
}
