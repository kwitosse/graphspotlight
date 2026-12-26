import type { GraphRef, GraphTimelineRef } from '@graphspotlight/react'
import { useMemo, useRef, useState } from 'react'
import {
  Case,
  toVisibleGraph,
  type Filters,
  type Kind,
  type Trace,
  type ViewLink,
  type ViewNode
} from './case'
import { formatMoney } from './format'
import { GraphView, type Selection, type View } from './graph-view'
import { KindIcon, KINDS } from './kinds'
import { Panel } from './panel'
import { CASE_END, CASE_START, createSampleCase } from './sample'
import { createTour } from './tour'

export interface CaseState {
  /** Parties that are in the graph. */
  opened: ReadonlySet<string>
  view: View
  selection: Selection
  trace: Trace | null
  /** The group in the panel. */
  group: string | null
  filters: Filters
  /** Whether known parties stay where they are. */
  keepPlaces: boolean
}

const data = new Case(createSampleCase())
const tour = createTour(data)
const groups = data.groups().map(({ id, name, nodes }) => ({
  id,
  label: name,
  nodeIds: nodes
}))
/** Groups without warning signs start closed, as one node each. */
const quietGroups = data
  .groups()
  .filter(({ flagged }) => flagged === 0)
  .map(({ id }) => id)

const everything: ReadonlySet<string> = new Set(data.entities.keys())
const VIEWS = [
  { view: 'network', label: 'Network' },
  { view: 'flow', label: 'Money flow' },
  { view: 'groups', label: 'Groups' }
] as const
const IDENTITY: readonly Kind[] = ['device', 'phone', 'address']
const MOST = 3000

const fresh: CaseState = {
  opened: new Set(),
  view: 'network',
  selection: null,
  trace: null,
  group: null,
  filters: { kinds: new Set(), minAmount: 0 },
  keepPlaces: false
}
const WHOLE_CASE: readonly [number, number] = [CASE_START, CASE_END]

const startWith = (account: string): CaseState => ({
  ...fresh,
  opened: new Set([account, ...data.neighbors(account)]),
  selection: { type: 'node', id: account }
})

export function App() {
  const [state, setState] = useState(() => startWith(data.alerts[0]!.account))
  const [closedGroups, setClosedGroups] =
    useState<readonly string[]>(quietGroups)
  const [step, setStep] = useState<number | null>(null)
  const [span, setSpan] = useState(WHOLE_CASE)
  const [file, setFile] = useState<ReadonlySet<string>>(new Set())
  const timeline = useRef<GraphTimelineRef>(null)
  const graphRef = useRef<GraphRef<ViewNode, ViewLink>>(null)
  const { opened, view, selection, trace, group, filters } = state
  const change = (next: Partial<CaseState>) =>
    setState((current) => ({ ...current, keepPlaces: true, ...next }))

  const graph = useMemo(() => {
    const kinds =
      view === 'flow' && !trace
        ? new Set([...filters.kinds, ...IDENTITY])
        : filters.kinds
    return toVisibleGraph(
      data,
      opened,
      { ...filters, kinds },
      trace,
      view === 'flow'
    )
  }, [opened, filters, trace, view])

  const focus = useMemo(() => {
    if (trace) return trace.nodes
    if (group) return data.groups().find(({ id }) => id === group)!.nodes
    if (selection?.type === 'node')
      return [selection.id, ...data.neighbors(selection.id)]
    if (selection?.type === 'link') {
      const link = data.links.get(selection.id)
      return link ? [link.source, link.target] : null
    }
    return null
  }, [trace, group, selection])

  function openNeighbors(id: string) {
    if (!data.entities.has(id)) return
    change({
      opened: new Set([...opened, id, ...data.neighbors(id)]),
      selection: { type: 'node', id },
      trace: null,
      group: null
    })
  }
  function select(next: Selection) {
    // A closed group is a node too, with the id of the group.
    if (next && data.groups().some(({ id }) => id === next.id))
      return change({ selection: null, trace: null, group: next.id })
    if (next?.type === 'node' && !data.entities.has(next.id)) return
    if (next?.type === 'link' && !data.links.has(next.id)) return
    // Looking at one party of a trace keeps the trace.
    const keeps = trace && next && isIn(trace, next)
    change({
      selection: next,
      group: null,
      trace: keeps ? trace : null,
      ...(trace && !keeps && view === 'flow' ? { view: 'network' } : {})
    })
  }
  /** Used by the panel, where a party may not be in the graph yet. */
  function show(id: string) {
    change({
      opened: new Set([...opened, id]),
      selection: { type: 'node', id },
      group: null,
      trace: trace?.nodes.includes(id) ? trace : null,
      view: view === 'flow' && !trace?.nodes.includes(id) ? 'network' : view
    })
    graphRef.current?.centerOnNode(id, { durationMs: 300 })
  }
  function follow(id: string, direction: 'out' | 'in') {
    const next = data.trace(id, direction)
    change({
      trace: next,
      group: null,
      selection: { type: 'node', id },
      view: 'flow',
      opened: new Set([...opened, ...next.nodes])
    })
  }
  function setView(next: View) {
    if (next === 'groups')
      // The groups are found in the whole case, so all of it is shown.
      change({ view: next, opened: everything, trace: null, selection: null })
    else change({ view: next, group: null })
  }
  function openStep(index: number) {
    const { state: next, play } = tour[index]!
    setStep(index)
    setClosedGroups(quietGroups)
    setState({ ...fresh, ...next })
    timeline.current?.pause()
    if (!play) timeline.current?.setSpan(WHOLE_CASE)
    else if (matchMedia('(prefers-reduced-motion: reduce)').matches)
      timeline.current?.setSpan(WHOLE_CASE)
    else {
      timeline.current?.setSpan([CASE_START, CASE_START])
      timeline.current?.play()
    }
  }
  function restart(account: string) {
    setStep(null)
    timeline.current?.pause()
    timeline.current?.setSpan(WHOLE_CASE)
    setState(startWith(account))
  }
  function toggleKind(kind: Kind) {
    const kinds = new Set(filters.kinds)
    if (!kinds.delete(kind)) kinds.add(kind)
    change({ filters: { ...filters, kinds } })
  }
  function saveImage() {
    const image = graphRef.current?.exportImage({
      scope: 'graph',
      pixelRatio: 2,
      padding: 32
    })
    if (image) download(image.dataUrl, 'case.png')
  }

  const counts = new Map<Kind, number>()
  for (const id of opened) {
    const { kind } = data.entities.get(id)!
    counts.set(kind, (counts.get(kind) ?? 0) + 1)
  }
  const current = step === null ? null : tour[step]!

  return (
    <div className="app">
      <header className="top">
        <h1>Fraud investigation</h1>
        <p className="sample">Invented sample data</p>
        <button
          type="button"
          className="button primary"
          onClick={() => openStep(0)}
        >
          Walk me through the case
        </button>
      </header>

      <section className="sidebar" aria-label="Alerts and filters">
        <h2>Alerts</h2>
        <ul className="alerts">
          {data.alerts.map(({ account, title, text }) => (
            <li key={account}>
              <button
                type="button"
                aria-pressed={
                  selection?.type === 'node' && selection.id === account
                }
                onClick={() => restart(account)}
              >
                <strong>{title}</strong>
                <span>{data.name(account)}</span>
                <small>{text}</small>
              </button>
            </li>
          ))}
        </ul>
        <fieldset>
          <legend>Show</legend>
          {(Object.keys(KINDS) as Kind[]).map((kind) => (
            <label key={kind}>
              <input
                type="checkbox"
                checked={!filters.kinds.has(kind)}
                onChange={() => toggleKind(kind)}
              />
              <KindIcon kind={kind} />
              <span>{KINDS[kind].many}</span>
              <small>{counts.get(kind) ?? 0}</small>
            </label>
          ))}
        </fieldset>
        <label className="amount">
          <span>
            Payments from <b>{formatMoney(filters.minAmount)}</b>
          </span>
          <input
            type="range"
            className="range"
            min={0}
            max={MOST}
            step={50}
            value={filters.minAmount}
            aria-valuetext={formatMoney(filters.minAmount)}
            style={
              {
                '--fill': `${(filters.minAmount / MOST) * 100}%`
              } as React.CSSProperties
            }
            onChange={(event) =>
              change({
                filters: { ...filters, minAmount: Number(event.target.value) }
              })
            }
          />
        </label>
      </section>

      <main className="stage">
        <div className="toolbar">
          <div className="tabs" role="radiogroup" aria-label="View">
            {VIEWS.map((item) => (
              <label key={item.view}>
                <input
                  type="radio"
                  name="view"
                  checked={view === item.view}
                  onChange={() => setView(item.view)}
                />
                {item.label}
              </label>
            ))}
          </div>
          <button
            type="button"
            className="button quiet"
            disabled={opened.size === everything.size}
            onClick={() =>
              change({ opened: everything, trace: null, keepPlaces: false })
            }
          >
            Open whole case
          </button>
          <button type="button" className="button quiet" onClick={saveImage}>
            Save image
          </button>
        </div>
        {current && (
          <section className="tour" aria-label="Walkthrough">
            <div aria-live="polite">
              <h2>{current.title}</h2>
              <p>{current.text}</p>
            </div>
            <p className="steps">
              <span>
                {step! + 1} of {tour.length}
              </span>
              <button
                type="button"
                className="button"
                disabled={step === 0}
                onClick={() => openStep(step! - 1)}
              >
                Back
              </button>
              <button
                type="button"
                className="button"
                onClick={() =>
                  step! + 1 < tour.length ? openStep(step! + 1) : setStep(null)
                }
              >
                {step! + 1 < tour.length ? 'Next' : 'Done'}
              </button>
              <button
                type="button"
                className="button quiet"
                onClick={() => setStep(null)}
              >
                Close
              </button>
            </p>
          </section>
        )}
        <div className="canvas">
          <GraphView
            graph={graph}
            view={view}
            selection={selection}
            trace={trace}
            groups={groups}
            closedGroups={closedGroups}
            focus={focus}
            keepPlaces={state.keepPlaces}
            span={span}
            timeline={timeline}
            graphRef={graphRef}
            onSpanChange={setSpan}
            onSelect={select}
            onExpand={openNeighbors}
            onClosedGroups={setClosedGroups}
          />
        </div>
      </main>

      <Panel
        data={data}
        state={state}
        file={file}
        onShow={show}
        onShowLink={(id) => select({ type: 'link', id })}
        onOverview={() =>
          change({
            selection: null,
            trace: null,
            group: null,
            view: view === 'flow' ? 'network' : view
          })
        }
        onExpand={openNeighbors}
        onFollow={follow}
        onGroup={(id) =>
          change({
            view: 'groups',
            opened: everything,
            group: id,
            selection: null,
            trace: null
          })
        }
        onFile={setFile}
        onDownload={(text) =>
          download(
            `data:text/csv;charset=utf-8,${encodeURIComponent(text)}`,
            'case.csv'
          )
        }
      />
    </div>
  )
}

const isIn = (trace: Trace, { type, id }: NonNullable<Selection>) =>
  type === 'node' ? trace.nodes.includes(id) : trace.amounts.has(id)

function download(url: string, name: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
}
