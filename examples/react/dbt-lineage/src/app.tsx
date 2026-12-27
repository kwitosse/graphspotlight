import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import sampleManifest from '../../../../blog/tutorials/dbt-lineage-graph/src/data/manifest.json'
import sampleResults from '../../../../blog/tutorials/dbt-lineage-graph/src/data/run_results.json'
import { colorMode, watchColorMode } from '../../../shared/product-appearance'
import { LineageGraph } from './lineage-graph'
import {
  busiest,
  FileProblem,
  follow,
  readFiles,
  readLineage,
  type Lineage
} from './manifest'
import { Details, Overview } from './panel'
import { sampleColumns } from './sample-columns'
import { Search } from './search'

/** Above this size the page starts with one item and what is around it. */
const LARGE = 150
/** Arranging more than this takes seconds, and nobody could read it. */
const MOST = 300
const STEPS = [1, 2, 3, Infinity]

const sample = readLineage(sampleManifest, sampleResults)
for (const [id, columns] of sampleColumns)
  sample.items.get(id)!.columns = columns

export function App() {
  const [lineage, setLineage] = useState<Lineage>(sample)
  const [selected, setSelected] = useState('model.jaffle_shop.orders')
  /** How far the graph reaches around the selection, or null for everything. */
  const [steps, setSteps] = useState<number | null>(() =>
    // On a phone, the whole sample is too small to read.
    matchMedia('(max-width: 800px)').matches ? 1 : null
  )
  /** Stays in place while nothing is selected. */
  const [center, setCenter] = useState(selected)
  const [showsColumns, setShowsColumns] = useState(false)
  const [problem, setProblem] = useState('')
  const panel = useRef<HTMLElement>(null)
  const page = document.documentElement
  const dark = useSyncExternalStore(
    (changed) => watchColorMode(page, changed),
    () => colorMode(page) === 'dark'
  )

  const visible = useMemo(
    () =>
      steps === null
        ? new Set(lineage.items.keys())
        : around(lineage, center, steps),
    // The whole project stays as it is when the selection changes.
    [lineage, steps === null ? '' : center, steps]
  )
  const highlighted = useMemo(
    () =>
      selected && steps === null ? around(lineage, selected, Infinity) : null,
    [lineage, selected, steps]
  )

  const hasColumns = useMemo(
    () => [...lineage.items.values()].some(({ columns }) => columns.length > 0),
    [lineage]
  )

  function select(id: string) {
    setSelected(id)
    if (id) setCenter(id)
    panel.current?.scrollTo({ top: 0 })
  }

  async function open(files: readonly File[]) {
    if (files.length === 0) return
    try {
      const next = readFiles(
        await Promise.all(
          files.map(async (file) => ({
            name: file.name,
            text: await file.text()
          }))
        )
      )
      const isLarge = next.items.size > LARGE
      const start = busiest(next)
      setLineage(next)
      setCenter(start)
      setSelected(isLarge ? start : '')
      if (isLarge) setSteps(1)
      setProblem('')
    } catch (error) {
      setProblem(
        error instanceof FileProblem
          ? error.message
          : 'The file could not be read.'
      )
    }
  }

  const item = lineage.items.get(selected)
  return (
    <div
      className="app"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault()
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        void open([...event.dataTransfer.files])
      }}
    >
      <header className="top">
        <h1 className="sr-only">dbt lineage explorer</h1>
        <Search lineage={lineage} onSelect={select} />
        <label className="button primary file">
          Open manifest.json
          <input
            type="file"
            multiple
            accept=".json,application/json"
            aria-describedby="privacy"
            onChange={({ target }) => {
              const files = [...(target.files ?? [])]
              // Choosing the same file again should read it again.
              target.value = ''
              void open(files)
            }}
          />
        </label>
      </header>

      <main className="stage">
        {visible.size <= MOST ? (
          <LineageGraph
            lineage={lineage}
            visible={visible}
            selected={selected}
            highlighted={highlighted}
            dark={dark}
            // The boxes are different ones, so the graph starts again.
            key={String(hasColumns && showsColumns)}
            showsColumns={hasColumns && showsColumns}
            onSelect={select}
          />
        ) : (
          <p className="too-many" role="status">
            {visible.size} items are too many to read. Choose fewer steps, or
            search for a model.
          </p>
        )}
        <div className="scope">
          <label>
            Show{' '}
            <select
              value={String(steps)}
              onChange={({ target }) =>
                setSteps(target.value === 'null' ? null : Number(target.value))
              }
            >
              <option value="null">the whole project</option>
              {STEPS.map((count) => (
                <option key={count} value={count}>
                  {count === Infinity
                    ? 'everything connected'
                    : `${count} ${count === 1 ? 'step' : 'steps'} around it`}
                </option>
              ))}
            </select>
          </label>
          <output>
            {visible.size} of {lineage.items.size}
          </output>
          {hasColumns && (
            <label title="Lines connect columns with the same name">
              <input
                type="checkbox"
                checked={showsColumns}
                onChange={({ target }) => setShowsColumns(target.checked)}
              />{' '}
              Columns
            </label>
          )}
        </div>
        {hasColumns && showsColumns && (
          <p className="column-hint">
            Lines connect columns with the same name. Click a column to follow
            it.
          </p>
        )}
        {problem && (
          <div className="problem" role="alert">
            <p>{problem}</p>
            <button
              type="button"
              className="button"
              onClick={() => setProblem('')}
            >
              Close
            </button>
          </div>
        )}
      </main>

      <section className="side" aria-label="Details" ref={panel}>
        {item ? (
          <Details lineage={lineage} item={item} onSelect={select} />
        ) : (
          <Overview lineage={lineage} onSelect={select} />
        )}
        <p className="source" id="privacy">
          {lineage === sample &&
            'This is a small sample project from dbt Labs with additions of ours. '}
          Your files stay in this browser. You find them in the target folder
          after dbt build.
        </p>
      </section>
    </div>
  )
}

function around({ parents, children }: Lineage, id: string, steps: number) {
  return new Set([
    id,
    ...follow(parents, id, steps),
    ...follow(children, id, steps)
  ])
}
