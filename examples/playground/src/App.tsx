import type { GraphRef } from '@graphspotlight/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { withAnalysis } from './analysis'
import { CodePanel } from './CodePanel'
import { DataPanel } from './DataPanel'
import { Details } from './Details'
import { GraphStage, type Selection, type StageHandle } from './GraphStage'
import { download, useDarkMode, useMedia, useSettled } from './hooks'
import { Icon } from './Icon'
import { LookPanel } from './LookPanel'
import {
  detectFormat,
  LIMITS,
  loadReader,
  parse,
  type Fields,
  type Parsed
} from './parse'
import { present, toGraph } from './presentation'
import type { Sample } from './samples'
import { hasOwn, listFields, resolveSettings, type Settings } from './settings'
import { isShareHash, readShareHash, type Draft } from './share'
import { ShareDialog } from './ShareDialog'
import { storeDraft } from './storage'

type Origin = 'sample' | 'link' | 'own'
type Panel = 'data' | 'look' | 'code'
const PANELS: { id: Panel; label: string }[] = [
  { id: 'data', label: 'Data' },
  { id: 'look', label: 'Look' },
  { id: 'code', label: 'Code' }
]

const hasError = ({ issues, isPending }: Parsed) =>
  isPending || issues.some(({ level }) => level === 'error')

export function App({
  start,
  origin: startOrigin
}: {
  start: Draft
  origin: Origin
}) {
  const [draft, setDraft] = useState<Draft>(() => plain(start))
  // Counts complete replacements, which need no wait for the end of typing.
  const [version, setVersion] = useState(0)
  const [origin, setOrigin] = useState(startOrigin)
  const [replaced, setReplaced] = useState<Draft | null>(null)
  const [notice, setNotice] = useState('')
  const [panel, setPanel] = useState<Panel>('data')
  const [isWide, setIsWide] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [dropping, setDropping] = useState(false)
  const [picked, setPicked] = useState<{
    selection: Selection
    fromText: boolean
  }>({
    selection: null,
    fromText: false
  })
  const [highlightValue, setHighlightValue] = useState<string | null>(null)
  const [view, setView] = useState<GraphRef<Fields, Fields> | null>(null)
  const stage = useRef<StageHandle>(null)
  const dark = useDarkMode()
  const portrait = useMedia('(max-width: 800px) and (orientation: portrait)')

  const text = useSettled(draft.text, 250, version)
  // Counts the readers that arrived, so that the text is read again.
  const [readers, setReaders] = useState(0)
  const parsed = useMemo(
    () => parse(text, draft.columns),
    [text, draft.columns, readers]
  )
  useEffect(() => {
    if (!parsed.isPending) return
    let isCurrent = true
    loadReader(detectFormat(text)).then(
      () => isCurrent && setReaders((count) => count + 1),
      () =>
        isCurrent &&
        setNotice(
          'The reader for this format could not be loaded. Check your connection and reload the page.'
        )
    )
    return () => {
      isCurrent = false
    }
  }, [parsed, text])
  // While a line is half typed, the last readable graph stays.
  const lastGood = useRef(parsed)
  if (!hasError(parsed)) lastGood.current = parsed
  const source = lastGood.current
  const { colorBy, sizeBy } = draft.settings
  const shown = useMemo(
    () => withAnalysis(source, { colorBy, sizeBy }),
    [source, colorBy, sizeBy]
  )

  const fields = useMemo(() => listFields(shown.nodes), [shown])
  const settings = useMemo(
    () => resolveSettings(draft.settings, shown, fields, portrait),
    [draft.settings, shown, fields, portrait]
  )
  const presentation = useMemo(
    () => present(shown, fields, settings, dark),
    [shown, fields, settings, dark]
  )
  const graph = useMemo(
    () => toGraph(shown, settings),
    [
      shown,
      settings.edgeLabels,
      settings.shape,
      settings.colorBy,
      settings.sizeBy
    ]
  )
  const selection = isPresent(shown, picked.selection) ? picked.selection : null
  const colors = presentation.colors

  useEffect(() => {
    storeDraft(origin === 'own' ? draft : null)
  }, [draft, origin])
  useEffect(() => setHighlightValue(null), [colors?.field, shown])

  // A link that is opened while the playground is already in this tab.
  useEffect(() => {
    const open = async () => {
      if (!isShareHash(location.hash)) return
      const shared = await readShareHash(location.hash)
      if (shared) replace(shared, 'link')
      else setNotice('This link is incomplete. Ask for it again.')
    }
    addEventListener('hashchange', open)
    if (startOrigin !== 'link' && isShareHash(location.hash)) void open()
    return () => removeEventListener('hashchange', open)
  })

  function edit(change: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...change }))
    if (origin !== 'own') setOrigin('own')
    // The address would still hold the old version.
    if (isShareHash(location.hash))
      history.replaceState(null, '', location.pathname + location.search)
  }

  function replace(next: Draft, nextOrigin: Origin) {
    setReplaced(origin === 'own' && draft.text.trim() ? draft : null)
    setDraft(plain(next))
    setVersion((count) => count + 1)
    setOrigin(nextOrigin)
    setPicked({ selection: null, fromText: false })
    setNotice('')
    if (nextOrigin !== 'link' && isShareHash(location.hash))
      history.replaceState(null, '', location.pathname + location.search)
  }

  async function openFiles(files: Iterable<File>) {
    const list = [...files]
    if (list.length === 0) return
    if (list.reduce((sum, { size }) => sum + size, 0) > LIMITS.characters * 4)
      return setNotice(
        'This file is too large for the playground. The limit is one million characters.'
      )
    try {
      const texts = await Promise.all(list.map((file) => file.text()))
      // Two CSV files are the connections and the nodes, split by a blank line.
      replace(
        {
          title: list[0]!.name.replace(/\.[^.]+$/, '').slice(0, 80),
          text:
            texts
              .map((part) => part.replace(/^\uFEFF/, '').trimEnd())
              .join('\n\n') + '\n',
          columns: {},
          settings: {}
        },
        'own'
      )
      setPanel('data')
    } catch {
      setNotice('This file could not be read.')
    }
  }

  const selectFromGraph = useCallback(
    (next: Selection) => setPicked({ selection: next, fromText: false }),
    []
  )
  const focusLines = useMemo(() => {
    const lines =
      selection?.type === 'node'
        ? (shown.nodeLines.get(selection.id) ?? [])
        : selection?.type === 'edge'
          ? [shown.edgeLines.get(selection.id) ?? 0].filter(Boolean)
          : []
    return { lines, scroll: !picked.fromText }
  }, [selection, shown, picked.fromText])

  return (
    <div
      className="app"
      data-wide={isWide || undefined}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDropping(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDropping(false)
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDropping(false)
        void openFiles(event.dataTransfer.files)
      }}
    >
      <header className="top">
        <h1 className="sr-only">Playground</h1>
        <input
          className="title"
          aria-label="Title of the graph"
          placeholder="Name your graph"
          maxLength={80}
          value={draft.title}
          onChange={(event) => edit({ title: event.target.value })}
        />
        <button
          type="button"
          className="button primary"
          disabled={!draft.text.trim()}
          onClick={() => setSharing(true)}
        >
          Share
        </button>
      </header>

      <main className="stage">
        <GraphStage
          handle={stage}
          graph={graph}
          source={source}
          edges={source.edges}
          view={presentation}
          dark={dark}
          title={draft.title}
          selection={selection}
          highlightValue={highlightValue}
          onSelect={selectFromGraph}
          onReady={setView}
        />
        <p className="count">
          {count(shown.nodes.length, 'node')},{' '}
          {count(shown.edges.length, 'edge')}
        </p>
        <div className="tools" role="group" aria-label="View">
          <Tool
            label="Show the whole graph"
            icon="fit"
            onClick={() => stage.current?.fit()}
          />
          <Tool
            label="Arrange again"
            icon="arrange"
            onClick={() => stage.current?.arrange()}
          />
          <Tool
            label="Download as PNG"
            icon="image"
            onClick={() => {
              const image = stage.current?.toImage()
              if (image) download(`${draft.title || 'graph'}.png`, image)
            }}
          />
          <Tool
            label={isWide ? 'Show the panel' : 'Hide the panel'}
            icon={isWide ? 'expand' : 'collapse'}
            onClick={() => setIsWide(!isWide)}
          />
        </div>
        {colors && !selection && (
          <ul className="legend" aria-label={`Colors by ${colors.field}`}>
            {Object.entries(colors.values).map(([value, color]) => (
              <li key={value}>
                <button
                  type="button"
                  aria-pressed={highlightValue === value}
                  onClick={() =>
                    setHighlightValue(highlightValue === value ? null : value)
                  }
                >
                  <i style={{ background: color }} />
                  {value}
                </button>
              </li>
            ))}
            {colors.other && (
              <li className="other">
                <i style={{ background: colors.other }} />
                Other
              </li>
            )}
          </ul>
        )}
        {selection && (
          <Details
            parsed={shown}
            selection={selection}
            onSelect={selectFromGraph}
          />
        )}
      </main>

      <section className="side" aria-label="Settings" hidden={isWide}>
        <div className="tabs side-tabs" role="tablist">
          {PANELS.map(({ id, label }) => (
            <button
              key={id}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={panel === id}
              aria-controls="panel"
              tabIndex={panel === id ? 0 : -1}
              onClick={() => setPanel(id)}
              onKeyDown={(event) => {
                const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
                if (!step) return
                const at = PANELS.findIndex((entry) => entry.id === id)
                const next =
                  PANELS[(at + step + PANELS.length) % PANELS.length]!.id
                setPanel(next)
                document.getElementById(`tab-${next}`)?.focus()
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {(notice || replaced || origin === 'link') && (
          <p className="notice" role="status">
            {notice ||
              (replaced
                ? 'Your previous graph was replaced.'
                : 'This graph came from a link. Your changes stay in this browser.')}
            {!notice && replaced && (
              <button
                type="button"
                onClick={() => {
                  setDraft(replaced)
                  setVersion((count) => count + 1)
                  setOrigin('own')
                  setReplaced(null)
                }}
              >
                Undo
              </button>
            )}
          </p>
        )}
        <div id="panel" role="tabpanel" aria-labelledby={`tab-${panel}`}>
          {panel === 'data' && (
            <DataPanel
              text={draft.text}
              parsed={parsed}
              columns={draft.columns}
              focusLines={focusLines}
              view={view}
              onText={(next) => {
                // New text can have other columns, so detect them again when
                // the whole content was replaced. The name of a sample does
                // not fit it either.
                edit({
                  text: next,
                  ...(isPaste(draft.text, next)
                    ? {
                        columns: {},
                        ...(origin === 'sample' ? { title: '' } : {})
                      }
                    : {})
                })
                setNotice('')
                setReplaced(null)
                if (picked.selection)
                  setPicked({ selection: null, fromText: true })
              }}
              onColumns={(columns) => edit({ columns })}
              onSample={(sample: Sample) => replace(sample, 'sample')}
              onFiles={(files) => void openFiles(files)}
              onLine={(line) =>
                setPicked({ selection: atLine(shown, line), fromText: true })
              }
            />
          )}
          {panel === 'look' && (
            <LookPanel
              settings={settings}
              fields={fields}
              hasOwnShapes={hasOwn(shown, 'shape')}
              hasOwnColors={hasOwn(shown, 'fill')}
              isChanged={Object.keys(draft.settings).length > 0}
              onChange={(change: Settings) =>
                edit({ settings: { ...draft.settings, ...change } })
              }
              onReset={() => edit({ settings: {} })}
            />
          )}
          {panel === 'code' && (
            <CodePanel graph={graph} view={presentation} title={draft.title} />
          )}
        </div>
        <p className="privacy">Your data stays in this browser.</p>
      </section>
      {dropping && <div className="drop">Drop to open the file</div>}
      {sharing && (
        <ShareDialog draft={draft} onClose={() => setSharing(false)} />
      )}
    </div>
  )
}

function Tool({
  label,
  icon,
  onClick
}: {
  label: string
  icon: Parameters<typeof Icon>[0]['name']
  onClick(): void
}) {
  return (
    <button
      type="button"
      className="button quiet icon"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  )
}

/** Only the fields of a draft, without those of a sample. */
const plain = ({ title, text, columns, settings }: Draft): Draft => ({
  title,
  text,
  columns,
  settings
})

const count = (value: number, noun: string) =>
  `${value.toLocaleString('en')} ${noun}${value === 1 ? '' : 's'}`

const isPaste = (before: string, after: string) =>
  before.split('\n', 1)[0] !== after.split('\n', 1)[0] &&
  Math.abs(before.length - after.length) > 1

function isPresent({ nodes, edges }: Parsed, selection: Selection): boolean {
  if (!selection) return false
  return (selection.type === 'node' ? nodes : edges).some(
    ({ id }) => id === selection.id
  )
}

function atLine({ edgeLines, nodeLines }: Parsed, line: number): Selection {
  for (const [id, at] of edgeLines) if (at === line) return { type: 'edge', id }
  for (const [id, lines] of nodeLines)
    if (lines.includes(line)) return { type: 'node', id }
  return null
}
