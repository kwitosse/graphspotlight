import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { buildMap, SlowMapError } from './build-map'
import { chooseFiles, MAX_FILES, type Entry } from './choose-files'
import { palettes } from './colors'
import { createGitHub, GitHubError } from './github'
import { groupFiles } from './groups'
import { useDarkMode } from './hooks'
import { Icon } from './icon'
import { impactOf, linksOf } from './insights'
import { readPlace, writePlace, type Place } from './link'
import { canWalk, pickFolder, readFileList, type LocalFolder } from './local'
import type { RepoMap } from './map'
import { MapGraph, type StageHandle } from './map-graph'
import { Details, Overview, type Focus } from './panel'
import { folderOf } from './paths'
import { sampleDate, sampleMap } from './sample'
import { Search } from './search'
import { ShareDialog } from './share-dialog'

const github = createGitHub()
const PARALLEL = 24

interface Shown {
  map: RepoMap
  /** Only a map from GitHub has a link. */
  from: 'sample' | 'github' | 'computer'
  ref: string
}
interface Loading {
  name: string
  read: number
  all: number
}
interface Failure {
  text: string
  retry: (() => void) | null
}
const sample: Shown = { map: sampleMap, from: 'sample', ref: 'HEAD' }

export function App() {
  const [shown, setShown] = useState<Shown>(sample)
  const [loading, setLoading] = useState<Loading | null>(null)
  const [failed, setFailed] = useState<Failure | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [focus, setFocus] = useState<Focus | null>(null)
  const [isSharing, setIsSharing] = useState(false)
  const stage = useRef<StageHandle>(null)
  const panel = useRef<HTMLElement>(null)
  const list = useRef<HTMLInputElement>(null)
  const running = useRef<AbortController | null>(null)
  const local = useRef<{ folder: LocalFolder; shown: Shown } | null>(null)
  /** Files that were read before, so that another folder opens quickly. */
  const texts = useRef({ key: '', files: new Map<string, string>() })
  const dark = useDarkMode()

  const { map, from, ref } = shown
  const links = useMemo(() => linksOf(map), [map])
  const groups = useMemo(() => groupFiles(map.files, map.folder), [map])
  const file = map.files.find(({ path }) => path === selected)
  const impact = useMemo(
    () => (file ? impactOf(links, file.path) : null),
    [links, file]
  )

  /** Reads files and builds the map. Shared by GitHub and local folders. */
  const build = useCallback(
    async (
      about: { name: string; commit: string | null; cut: boolean },
      entries: Entry[],
      folder: string | null,
      read: (path: string) => Promise<string | null>,
      signal: AbortSignal
    ): Promise<RepoMap> => {
      const choice = chooseFiles(entries, folder)
      if (choice.code.length === 0) throw new Error('empty')
      const key = `${about.name}@${about.commit}`
      if (texts.current.key !== key || about.commit === null)
        texts.current = { key, files: new Map() }
      const known = texts.current.files
      const wanted = [...choice.code, ...choice.settings]
        .map(({ path }) => path)
        .filter((path) => !known.has(path))
      let done = 0
      let drawn = 0
      const progress = () => {
        const now = performance.now()
        if (done > 0 && done < wanted.length && now - drawn < 80) return
        drawn = now
        if (!signal.aborted)
          setLoading({ name: about.name, read: done, all: wanted.length })
      }
      progress()
      const queue = wanted.values()
      await Promise.all(
        Array.from({ length: PARALLEL }, async () => {
          for (const path of queue) {
            const text = await read(path)
            if (text !== null) known.set(path, text)
            done++
            progress()
          }
        })
      )
      signal.throwIfAborted()
      // A few unreadable files are fine. If most are missing, something is
      // wrong and the map would mislead.
      const got = choice.code.filter(({ path }) => known.has(path)).length
      if (got < choice.code.length / 2) throw new GitHubError('busy')
      return buildMap([about, choice, known], signal)
    },
    []
  )

  const run = useCallback(
    async (
      name: string,
      work: (signal: AbortSignal) => Promise<void>,
      retry: () => void
    ) => {
      running.current?.abort()
      const controller = new AbortController()
      running.current = controller
      setFailed(null)
      setLoading({ name, read: 0, all: 0 })
      try {
        await work(controller.signal)
      } catch (error) {
        if (!controller.signal.aborted)
          setFailed({
            text: explain(error, name),
            retry:
              error instanceof GitHubError && error.kind !== 'missing'
                ? retry
                : null
          })
      }
      if (!controller.signal.aborted) setLoading(null)
    },
    []
  )

  const load = useCallback(
    (place: Place, remember: boolean) => {
      void run(
        place.repo,
        async (signal) => {
          const { commit, entries, cut } = await github.list(
            place.repo,
            place.ref,
            signal
          )
          const folder =
            place.folder ??
            // A link to one file has to show that file.
            (place.show && chooseFiles(entries, null).folder
              ? folderWith(entries, place.show)
              : null)
          const next = await build(
            { name: place.repo, commit, cut },
            entries,
            folder,
            (path) => github.read(place.repo, commit, path, signal),
            signal
          )
          const show = next.files.some(({ path }) => path === place.show)
            ? place.show
            : null
          setShown({ map: next, from: 'github', ref: place.ref })
          setSelected(show)
          setFocus(null)
          if (remember)
            history.pushState(null, '', writePlace({ ...place, show }))
        },
        () => load(place, remember)
      )
    },
    [run, build]
  )

  const openLocal = useCallback(
    (folder: LocalFolder, part: string | null) => {
      void run(
        folder.name,
        async (signal) => {
          const next = await build(
            { name: folder.name, commit: null, cut: false },
            folder.entries,
            part,
            (path) => folder.read(path),
            signal
          )
          const result: Shown = { map: next, from: 'computer', ref: 'HEAD' }
          const isNew = local.current?.folder !== folder
          local.current = { folder, shown: result }
          setShown(result)
          setSelected(null)
          setFocus(null)
          // The address stays empty, because people copy it.
          if (isNew) history.pushState({ local: true }, '', location.pathname)
        },
        () => openLocal(folder, part)
      )
    },
    [run, build]
  )

  // Links, and the back and forward buttons.
  useEffect(() => {
    const open = () => {
      const place = readPlace(location.hash)
      if (place) return load(place, false)
      running.current?.abort()
      setLoading(null)
      setFailed(null)
      const isLocal = (history.state as { local?: boolean } | null)?.local
      setShown((isLocal && local.current?.shown) || sample)
      setSelected(null)
      setFocus(null)
    }
    if (location.hash) open()
    addEventListener('popstate', open)
    return () => {
      removeEventListener('popstate', open)
      running.current?.abort()
    }
  }, [load])

  const placeOf = (show: string | null): Place => ({
    repo: map.name,
    ref,
    // Everything is only worth a word when the map would choose a folder.
    folder: map.folder || (map.files.length >= MAX_FILES ? '' : null),
    show
  })
  const select = (path: string | null) => {
    setSelected(path)
    if (path !== null) setFocus(null)
    panel.current?.scrollTo({ top: 0 })
    if (from === 'github')
      history.replaceState(null, '', writePlace(placeOf(path)))
  }

  async function chooseFolder() {
    if (!canWalk()) return list.current?.click()
    try {
      const folder = await pickFolder()
      if (folder) openLocal(folder, null)
    } catch {
      setFailed({ text: 'This folder could not be read.', retry: null })
    }
  }

  function saveImage() {
    const image = stage.current?.toImage()
    if (!image) return
    const link = document.createElement('a')
    link.href = image
    link.download = `${map.name.replace('/', '-')}-map.png`
    link.click()
  }

  const style = Object.fromEntries(
    (dark ? palettes.dark : palettes.light).groups.map((color, index) => [
      `--group-${index}`,
      color
    ])
  )
  return (
    <div className="app" style={style}>
      <header className="top">
        <h1 className="sr-only">Repository map</h1>
        <Search
          value={from === 'computer' ? '' : map.name}
          onOpen={(place) => load(place, true)}
        />
        <button
          type="button"
          className="button own"
          aria-label="Open a folder"
          onClick={() => void chooseFolder()}
        >
          <Icon name="folder" />
          <span>Open a folder</span>
        </button>
        <input
          ref={list}
          type="file"
          hidden
          // React has no type for this attribute.
          {...{ webkitdirectory: '' }}
          onChange={({ target }) => {
            const folder = readFileList(target.files ?? [])
            target.value = ''
            if (folder) openLocal(folder, null)
          }}
        />
        {from !== 'computer' && (
          <button
            type="button"
            className="button primary"
            disabled={loading !== null}
            onClick={() => setIsSharing(true)}
          >
            Share
          </button>
        )}
      </header>

      <main className="stage" aria-busy={loading !== null}>
        <MapGraph
          key={`${from} ${map.name} ${map.commit} ${map.folder}`}
          handle={stage}
          map={map}
          links={links}
          groups={groups}
          impact={impact}
          dark={dark}
          selected={file ? file.path : null}
          focus={focus?.files ?? null}
          onSelect={select}
        />
        <div className="tools" role="group" aria-label="View">
          <button
            type="button"
            className="button quiet icon"
            aria-label="Show the whole map"
            title="Show the whole map"
            onClick={() => stage.current?.fit()}
          >
            <Icon name="fit" />
          </button>
          <button
            type="button"
            className="button quiet icon"
            aria-label="Download as PNG"
            title="Download as PNG"
            onClick={saveImage}
          >
            <Icon name="image" />
          </button>
        </div>
        {(loading || failed) && (
          <div className="status" role={failed ? 'alert' : 'status'}>
            {loading ? (
              <>
                <p>Reading {loading.name}</p>
                <progress
                  aria-label="Files read"
                  max={loading.all || 1}
                  value={loading.read}
                />
                <p className="hint">
                  {loading.all === 0
                    ? 'Looking for the files'
                    : `${loading.read} of ${loading.all} files`}
                </p>
              </>
            ) : (
              <>
                <p>{failed!.text}</p>
                <div>
                  {failed!.retry && (
                    <button
                      type="button"
                      className="button"
                      onClick={failed!.retry}
                    >
                      Try again
                    </button>
                  )}
                  <button
                    type="button"
                    className="button quiet"
                    onClick={() => setFailed(null)}
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </main>

      <section className="side" aria-label="Details" ref={panel}>
        {file && impact ? (
          <Details
            map={map}
            links={links}
            file={file}
            impact={impact}
            onSelect={select}
          />
        ) : (
          <Overview
            key={`${map.name} ${map.commit} ${map.folder}`}
            map={map}
            links={links}
            groups={groups}
            focus={focus}
            onFocus={setFocus}
            onFolder={(folder) =>
              from === 'computer'
                ? openLocal(local.current!.folder, folder)
                : load({ repo: map.name, ref, folder, show: null }, true)
            }
            onSelect={select}
          />
        )}
        <p className="source">
          {from === 'computer'
            ? 'Your files stay in this browser. Nothing is uploaded, so there is no link to share.'
            : from === 'sample'
              ? `The packages of this library on ${sampleDate}. Type a repository to read it from GitHub.`
              : 'Your browser reads the files from GitHub directly.'}{' '}
          Imports are read from the text of each file. Ones that are put
          together while the code runs are missing.
        </p>
      </section>
      {isSharing && (
        <ShareDialog
          name={map.name}
          address={
            new URL(
              writePlace(placeOf(selected)),
              location.href.replace(/index\.html(?=[?#]|$)/, '')
            ).href
          }
          onClose={() => setIsSharing(false)}
        />
      )}
    </div>
  )
}

/** The largest folder around a file that still fits on the map. */
function folderWith(entries: Entry[], path: string): string | null {
  let best: string | null = null
  for (let at = folderOf(path); at !== ''; at = folderOf(at)) {
    const { folder, folders } = chooseFiles(entries, at)
    const files = folders.find((item) => item.folder === at)?.files ?? 0
    if (folder !== at) continue
    if (files > MAX_FILES) break
    best = at
  }
  return best
}

function explain(error: unknown, name: string): string {
  if (error instanceof GitHubError) {
    if (error.kind === 'missing')
      return `GitHub shows no public repository or branch for ${name}.`
    if (error.kind === 'limit') {
      const time = error.until?.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      })
      return `GitHub allows only a few requests an hour without an account. ${time ? `Try again after ${time}.` : 'Try again later.'}`
    }
    if (error.kind === 'busy')
      return 'GitHub does not answer right now. Try again in a moment.'
    return 'GitHub could not be reached. Check your connection.'
  }
  if (error instanceof Error && error.message === 'empty')
    return `${name} has no code in a language this map can read.`
  if (error instanceof SlowMapError)
    return `Finding the imports of ${name} takes too long. One of its files may be generated or damaged.`
  return `${name} could not be read.`
}
