import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode
} from 'react'
import { palettes } from '../../../../examples/react/repo-map/src/colors'
import { groupFiles } from '../../../../examples/react/repo-map/src/groups'
import { Icon } from '../../../../examples/react/repo-map/src/icon'
import { linksOf } from '../../../../examples/react/repo-map/src/insights'
import type { RepoMap } from '../../../../examples/react/repo-map/src/map'
import {
  MapGraph,
  type StageHandle
} from '../../../../examples/react/repo-map/src/map-graph'
import {
  Details,
  FileList,
  Overview,
  Steps,
  type Focus
} from '../../../../examples/react/repo-map/src/panel'
import type { Changes, FromView, Project, Target, ToView } from '../messages'
import { drawnMap, reachOf, sameOr, type Reach } from './model'
import { useTheme } from './theme'

declare function acquireVsCodeApi(): { postMessage(message: FromView): void }
const editor = acquireVsCodeApi()
const send = (message: FromView) => editor.postMessage(message)

interface Shown {
  project: Project
  map: RepoMap
}

export function App() {
  const [shown, setShown] = useState<Shown | null>(null)
  const [reading, setReading] = useState<{ read: number; all: number }>()
  const [failed, setFailed] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [showsChanges, setShowsChanges] = useState(false)
  const [focus, setFocus] = useState<Focus | null>(null)
  const sizes = useRef(new Map<string, number>())
  const stage = useRef<StageHandle>(null)
  const side = useRef<HTMLElement>(null)
  const theme = useTheme()

  const aim = useCallback((target: Target) => {
    setFocus(null)
    setShowsChanges(target.show === 'changes')
    setSelected(Array.isArray(target.show) ? (target.show[0] ?? null) : null)
  }, [])

  const isWatchingChanges = useRef(false)
  isWatchingChanges.current = showsChanges
  useEffect(() => {
    const receive = ({ data }: MessageEvent<ToView>) => {
      if (data.type === 'reading') setReading(data)
      else if (data.type === 'failed') setFailed(data.text)
      else if (data.type === 'target') aim(data.target)
      else if (data.type === 'active') {
        // Switching files should not close the list of changes.
        if (!isWatchingChanges.current) {
          setFocus(null)
          setSelected(data.path)
        }
      } else {
        setFailed(null)
        setShown((old) => {
          const map = sameOr(
            old?.map ?? null,
            drawnMap(data.project, sizes.current)
          )
          return { project: sameOr(old?.project ?? null, data.project), map }
        })
        if (data.target) aim(data.target)
      }
    }
    window.addEventListener('message', receive)
    send({ type: 'ready' })
    return () => window.removeEventListener('message', receive)
  }, [aim])

  useEffect(() => {
    side.current?.scrollTo(0, 0)
  }, [selected, showsChanges])

  if (!shown)
    return (
      <div className="wait" role="status">
        {failed ? (
          <>
            <p>{failed}</p>
            <button
              type="button"
              className="button"
              onClick={() => send({ type: 'reload' })}
            >
              Try again
            </button>
          </>
        ) : (
          <>
            <p>Reading the project</p>
            <progress max={reading?.all} value={reading?.read} />
          </>
        )}
      </div>
    )

  return (
    <Project
      {...{ shown, selected, showsChanges, focus, stage, side, theme, failed }}
      setSelected={setSelected}
      setShowsChanges={setShowsChanges}
      setFocus={setFocus}
    />
  )
}

function Project({
  shown: { project, map },
  selected: wanted,
  showsChanges,
  focus,
  stage,
  side,
  theme,
  failed,
  setSelected,
  setShowsChanges,
  setFocus
}: {
  shown: Shown
  selected: string | null
  showsChanges: boolean
  focus: Focus | null
  stage: React.RefObject<StageHandle>
  side: React.RefObject<HTMLElement>
  theme: { dark: boolean; background: string }
  failed: string | null
  setSelected(path: string | null): void
  setShowsChanges(shows: boolean): void
  setFocus(focus: Focus | null): void
}) {
  const { changes } = project
  const colors = theme.dark ? palettes.dark : palettes.light
  const groupColors = Object.fromEntries(
    colors.groups.map((color, index) => [`--group-${index}`, color])
  ) as CSSProperties
  const tests = useMemo(() => new Set(project.tests), [project])
  const links = useMemo(() => linksOf(map), [map])
  /** With tests, because a test shows a change to everything it imports. */
  const allLinks = useMemo(() => linksOf(project.map), [project])
  const groups = useMemo(() => groupFiles(map.files, map.folder), [map])

  const known = useMemo(
    () => new Set(project.map.files.map(({ path }) => path)),
    [project]
  )
  const selected = wanted !== null && known.has(wanted) ? wanted : null
  const file = project.map.files.find(({ path }) => path === selected)
  const changed = useMemo(
    () => changes?.files.filter((path) => known.has(path)) ?? [],
    [changes, known]
  )
  const own = useMemo(
    () => reachOf(allLinks, tests, changed),
    [allLinks, tests, changed]
  )
  const last = useRef<Reach | null>(null)
  const reach = useMemo(() => {
    const next = file
      ? reachOf(allLinks, tests, [file.path])
      : showsChanges
        ? own
        : null
    // The same answer after a save should not play the steps again.
    last.current = next && sameOr(last.current, next)
    return last.current
  }, [allLinks, tests, file, showsChanges, own])

  const open = (path: string) => send({ type: 'open', path })
  const pick = (path: string | null) => {
    setFocus(null)
    setSelected(path)
    if (path !== null) open(path)
  }

  return (
    <div className="app" style={groupColors}>
      <main className="stage">
        <MapGraph
          handle={stage}
          map={map}
          links={links}
          groups={groups}
          impact={reach?.impact ?? null}
          dark={theme.dark}
          background={theme.background}
          selected={file && !tests.has(file.path) ? file.path : null}
          focus={focus?.files ?? null}
          onSelect={(path) => {
            setFocus(null)
            setSelected(path)
          }}
          onOpen={open}
        />
        <div className="tools">
          <button
            type="button"
            className="button quiet icon"
            aria-label="Show everything"
            title="Show everything"
            onClick={() => stage.current?.fit()}
          >
            <Icon name="fit" />
          </button>
          <button
            type="button"
            className="button quiet icon"
            aria-label="Save as image"
            title="Save as image"
            onClick={() => {
              const url = stage.current?.toImage()
              if (url) send({ type: 'image', url })
            }}
          >
            <Icon name="image" />
          </button>
        </div>
      </main>

      <section className="side" aria-label="Details" ref={side}>
        {failed && (
          <p className="hint" role="status">
            Not up to date: {failed}
          </p>
        )}
        {file && reach ? (
          <Details
            map={map}
            links={allLinks}
            file={file}
            impact={reach.impact}
            onSelect={(path) =>
              path === null ? setSelected(null) : pick(path)
            }
          >
            <Tests paths={reach.tests} onSelect={pick} />
          </Details>
        ) : showsChanges ? (
          <ChangesPanel
            changes={changes}
            changed={changed}
            reach={own}
            map={map}
            onBack={() => setShowsChanges(false)}
            onSelect={pick}
          />
        ) : (
          <Overview
            key={map.folder}
            map={map}
            links={links}
            groups={groups}
            focus={focus}
            onFocus={setFocus}
            onFolder={(folder) => {
              setFocus(null)
              send({ type: 'folder', folder })
            }}
            onSelect={pick}
          >
            {changes && (
              <section>
                <h3>Your changes</h3>
                <p className="hint">{summary(changes, changed, own)}</p>
                {(changed.length > 0 ||
                  (changes.base && changes.scope === 'working')) && (
                  <button
                    type="button"
                    className="button primary changes"
                    onClick={() => {
                      if (changed.length === 0)
                        send({ type: 'scope', scope: 'branch' })
                      setShowsChanges(true)
                    }}
                  >
                    {changed.length > 0
                      ? 'Show what they could reach'
                      : `Show changes since ${changes.base}`}
                  </button>
                )}
              </section>
            )}
          </Overview>
        )}
        <p className="source">
          Everything stays on this computer. Imports are read from the text of
          each file. Ones that are put together while the code runs are missing.
        </p>
      </section>
    </div>
  )
}

function ChangesPanel({
  changes,
  changed,
  reach,
  map,
  onBack,
  onSelect
}: {
  changes: Changes | null
  changed: readonly string[]
  reach: Reach
  map: RepoMap
  onBack(): void
  onSelect(path: string): void
}) {
  const others = changes
    ? changes.files.length - changed.length + changes.deleted.length
    : 0
  const all = [...reach.impact.values()].filter((steps) => steps > 0).length
  return (
    <>
      <button type="button" className="back" onClick={onBack}>
        <Icon name="back" /> Overview
      </button>
      <h2>Your changes</h2>
      {!changes ? (
        <p className="hint">
          There is no Git repository here, or this folder is not trusted yet.
        </p>
      ) : (
        <>
          {changes.base && (
            <fieldset className="tabs">
              <legend className="sr-only">Compare with</legend>
              {(['working', 'branch'] as const).map((scope) => (
                <label key={scope}>
                  <input
                    type="radio"
                    name="scope"
                    checked={changes.scope === scope}
                    onChange={() => send({ type: 'scope', scope })}
                  />
                  {scope === 'working'
                    ? 'Since the last commit'
                    : `Since ${changes.base}`}
                </label>
              ))}
            </fieldset>
          )}
          {changed.length > 0 && (
            <p className="impact">
              <strong>{all}</strong> other {all === 1 ? 'file' : 'files'} of{' '}
              {map.files.length} could notice.
            </p>
          )}
          {all > 0 && <Steps impact={reach.impact} />}
          <Tests paths={reach.tests} onSelect={onSelect} />
          <List title="Changed" paths={changed} onSelect={onSelect}>
            {changed.length === 0 && (
              <p className="hint">No changed code on this graph.</p>
            )}
            {others > 0 && (
              <p className="hint">
                {others} more {others === 1 ? 'file is' : 'files are'} deleted,
                not code, or outside this graph.
              </p>
            )}
          </List>
        </>
      )}
    </>
  )
}

function Tests({
  paths,
  onSelect
}: {
  paths: readonly string[]
  onSelect(path: string): void
}) {
  if (paths.length === 0) return null
  return (
    <List title="Tests that import it" paths={paths} onSelect={onSelect}>
      <button
        type="button"
        className="button"
        onClick={() => send({ type: 'copy', paths: [...paths] })}
      >
        Copy test paths
      </button>
    </List>
  )
}

function List({
  title,
  paths,
  onSelect,
  children
}: {
  title: string
  paths: readonly string[]
  onSelect(path: string): void
  children?: ReactNode
}) {
  return (
    <section>
      <h3>
        {title} {paths.length > 1 && <small>{paths.length}</small>}
      </h3>
      <FileList paths={paths} onSelect={onSelect} />
      {children}
    </section>
  )
}

function summary(
  { scope, base }: Changes,
  changed: readonly string[],
  { impact, tests }: Reach
): string {
  if (changed.length === 0)
    return `No changed code since ${scope === 'branch' ? base : 'the last commit'}.`
  const files = [...impact.values()].filter((steps) => steps > 0).length
  const count = (value: number, name: string) =>
    `${value} ${name}${value === 1 ? '' : 's'}`
  return `${count(changed.length, 'changed file')} could reach ${count(files, 'other file')} and ${count(tests.length, 'test')}.`
}
