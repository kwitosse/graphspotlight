import {
  createOverviewGroupsInSlices,
  type OverviewGroups
} from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { createFolderLevels } from './folders'
import { CodeGraphView } from './graph-view'
import { closedAtFirst } from './open-large'
import {
  GraphFileError,
  parseGraph,
  readGraph,
  type CodeGraph
} from './read-graph'
import sample from './sample.json'

type Grouping = 'folders' | 'links'
interface Shown extends CodeGraph {
  name: string
  overview: OverviewGroups
}

const SAMPLE = 'packages/core of GraphSpotlight'
const count = (value: number) => value.toLocaleString('en-US')

export function App() {
  const [file, setFile] = useState<{ name: string; read: CodeGraph } | null>(
    null
  )
  const [grouping, setGrouping] = useState<Grouping>('folders')
  const [shown, setShown] = useState<Shown | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isOver, setIsOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const newest = useRef(0)

  async function open(name: string, load: () => Promise<CodeGraph>) {
    const turn = ++newest.current
    try {
      const read = await load()
      if (turn !== newest.current) return
      setFile({ name, read })
      setError(null)
    } catch (reason) {
      if (turn !== newest.current) return
      setError(
        reason instanceof GraphFileError
          ? reason.message
          : 'This file could not be read.'
      )
    }
  }

  useEffect(() => {
    void open(SAMPLE, async () => readGraph(sample))
  }, [])

  // Large graphs are grouped in slices, so that the page keeps reacting.
  useEffect(() => {
    if (!file) return
    const controller = new AbortController()
    const { graph } = file.read
    const levels = createFolderLevels(
      Array.from(graph.nodes, ({ data }) => data!.file)
    )
    createOverviewGroupsInSlices(createGraphStore(graph).snapshot(), {
      signal: controller.signal,
      groupBy:
        grouping === 'folders'
          ? levels.map((level) => (node) => level(node.data!.file))
          : [],
      maxGroupSize: 60
    }).then(
      ({ groups }) =>
        setShown({
          ...file.read,
          name: file.name,
          overview: {
            groups,
            defaultCollapsedGroupIds: closedAtFirst(groups)
          }
        }),
      () => {
        if (!controller.signal.aborted)
          setError('The groups of this graph could not be worked out.')
      }
    )
    return () => controller.abort()
  }, [file, grouping])

  const choose = (chosen: File | undefined) => {
    if (chosen)
      void open(chosen.name, async () => parseGraph(await chosen.text()))
  }
  const drag = (over: boolean) => (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    setIsOver(over)
  }

  return (
    <div
      className="app"
      data-over={isOver || undefined}
      onDragOver={drag(true)}
      onDragLeave={drag(false)}
      onDrop={(event) => {
        drag(false)(event)
        choose(event.dataTransfer.files[0])
      }}
    >
      <header className="top">
        <div className="title">
          <h1>graphify graph viewer</h1>
          <p>
            {shown
              ? `${shown.name}: ${count(shown.graph.nodes.length)} nodes, ${count(shown.graph.edges.length)} edges`
              : 'Reading the graph'}
          </p>
        </div>
        <fieldset className="tabs">
          <legend className="sr-only">Group by</legend>
          {(
            [
              ['folders', 'Folders'],
              ['links', 'Linked code']
            ] as const
          ).map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="grouping"
                checked={grouping === value}
                onChange={() => setGrouping(value)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          className="button primary"
          onClick={() => input.current?.click()}
        >
          Open graph.json
        </button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={({ target }) => {
            choose(target.files?.[0])
            target.value = ''
          }}
        />
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
          <button
            type="button"
            className="button quiet"
            onClick={() => setError(null)}
          >
            Close
          </button>
        </p>
      )}
      <main className="stage" aria-busy={shown === null}>
        {shown && <CodeGraphView key={keyOf(shown)} {...shown} />}
      </main>
      <footer className="note">
        <span>
          Click a group to open it. Your file stays in this browser.
          {shown && shown.skippedEdges > 0
            ? ` ${count(shown.skippedEdges)} edges name a missing node and are left out.`
            : ''}
        </span>
        <span>
          Drawn with <a href="https://graphspotlight.dev">GraphSpotlight</a>.
          Not affiliated with Graphify Labs.
        </span>
      </footer>
    </div>
  )
}

/** Another file or grouping starts with a new view. */
const keys = new WeakMap<OverviewGroups, number>()
let nextKey = 0
function keyOf({ overview }: Shown): number {
  if (!keys.has(overview)) keys.set(overview, nextKey++)
  return keys.get(overview)!
}
