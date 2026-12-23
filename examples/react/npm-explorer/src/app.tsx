import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useDarkMode } from './hooks'
import { Icon } from './icon'
import { findingsOf, linksOf } from './insights'
import { readPlace, writePlace, type Place } from './link'
import { PackageGraph, type StageHandle, type Tone } from './package-graph'
import { Details, Overview, type Focus } from './panel'
import { ProjectDialog } from './project-dialog'
import { MAX_CHARACTERS } from './project'
import { createRegistry, RegistryError, type Manifest } from './registry'
import {
  resolveProject,
  resolveTree,
  type Progress,
  type Tree
} from './resolve'
import { sampleDate, sampleTree } from './sample'
import { Search } from './search'

const registry = createRegistry()

interface Loading extends Progress {
  name: string
}
interface Failure {
  text: string
  retry: (() => void) | null
}
interface Shown {
  tree: Tree
  /** Only a tree from npm has a link. A project can hold private names. */
  from: 'sample' | 'npm' | 'project'
}
const sample: Shown = { tree: sampleTree, from: 'sample' }

export function App() {
  const [shown, setShown] = useState<Shown>(sample)
  const [loading, setLoading] = useState<Loading | null>(null)
  const [failed, setFailed] = useState<Failure | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [focus, setFocus] = useState<Focus | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [projectText, setProjectText] = useState<string | null>(null)
  const project = useRef<Shown | null>(null)
  const stage = useRef<StageHandle>(null)
  const panel = useRef<HTMLElement>(null)
  const running = useRef<AbortController | null>(null)
  const dark = useDarkMode()

  const { tree, from } = shown
  const root = tree.packages[0]!
  const links = useMemo(() => linksOf(tree), [tree])
  const tones = useMemo(() => tonesOf(tree), [tree])
  const shownTones = new Set(tones.values())
  const entry = tree.packages.find(({ id }) => id === selected)

  const load = useCallback(async (place: Place, remember: boolean) => {
    running.current?.abort()
    const controller = new AbortController()
    running.current = controller
    const { signal } = controller
    setFailed(null)
    setLoading({ name: place.name, found: 1, read: 0 })
    try {
      const next = await resolveTree(registry, place.name, place.version, {
        signal,
        onProgress: (progress) => {
          if (!signal.aborted) setLoading({ name: place.name, ...progress })
        }
      })
      if (signal.aborted) return
      const show = next.packages.some(({ id }) => id === place.show)
        ? place.show
        : null
      setShown({ tree: next, from: 'npm' })
      setSelected(show)
      setFocus(null)
      if (remember) {
        const { name, version } = next.packages[0]!
        history.pushState(null, '', writePlace({ name, version, show }))
      }
    } catch (error) {
      if (!signal.aborted)
        setFailed({
          text: explain(error, place),
          retry:
            error instanceof RegistryError && error.kind === 'missing'
              ? null
              : () => void load(place, remember)
        })
    }
    if (!signal.aborted) setLoading(null)
  }, [])

  const loadProject = useCallback(async (manifest: Manifest) => {
    running.current?.abort()
    const controller = new AbortController()
    running.current = controller
    const { signal } = controller
    setFailed(null)
    setLoading({ name: 'your packages', found: 1, read: 0 })
    try {
      const next = await resolveProject(registry, manifest, {
        signal,
        onProgress: (progress) => {
          if (!signal.aborted)
            setLoading({ name: 'your packages', ...progress })
        }
      })
      if (signal.aborted) return
      project.current = { tree: next, from: 'project' }
      setShown(project.current)
      setSelected(null)
      setFocus(null)
      // The address stays empty, because people copy it.
      history.pushState({ project: true }, '', location.pathname)
    } catch (error) {
      if (!signal.aborted)
        setFailed({
          text: explain(error),
          retry: () => void loadProject(manifest)
        })
    }
    if (!signal.aborted) setLoading(null)
  }, [])

  // Links, and the back and forward buttons.
  useEffect(() => {
    const open = () => {
      const place = readPlace(location.hash)
      if (place) return void load(place, false)
      running.current?.abort()
      setLoading(null)
      setFailed(null)
      const isProject = (history.state as { project?: boolean } | null)?.project
      setShown((isProject && project.current) || sample)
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

  const select = useCallback(
    (id: string | null) => {
      setSelected(id === root.id ? null : id)
      panel.current?.scrollTo({ top: 0 })
      if (from !== 'npm') return
      const show = id === root.id ? null : id
      history.replaceState(
        null,
        '',
        writePlace({ name: root.name, version: root.version, show })
      )
    },
    [root, from]
  )
  const open = (name: string, version: string) =>
    void load({ name, version, show: null }, true)

  async function share() {
    const url = new URL(
      writePlace({ name: root.name, version: root.version, show: selected }),
      location.href.replace(/index\.html(?=[?#]|$)/, '')
    ).href
    // Phones have a menu for this. Everywhere else the link is copied.
    if (matchMedia('(pointer: coarse)').matches && navigator.share)
      return void navigator
        .share({ title: `Dependencies of ${root.name}`, url })
        .catch(() => {})
    const done = await navigator.clipboard?.writeText(url).then(
      () => true,
      () => false
    )
    setCopied(done ? 'Link copied' : 'Copy the address')
    setTimeout(() => setCopied(null), 2000)
  }

  async function openFile(file: File | undefined) {
    if (!file) return
    // The dialog explains what is wrong with a file that is too large.
    const part = file.slice(0, MAX_CHARACTERS * 4)
    setProjectText(await part.text().catch(() => ''))
  }

  function saveImage() {
    const image = stage.current?.toImage()
    if (!image) return
    const link = document.createElement('a')
    link.href = image
    link.download = `${root.name.replace('/', '-')}-dependencies.png`
    link.click()
  }

  return (
    <div
      className="app"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault()
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        void openFile(event.dataTransfer.files[0])
      }}
    >
      <header className="top">
        <h1 className="sr-only">npm dependency explorer</h1>
        <Search
          registry={registry}
          value={from === 'project' ? '' : root.name}
          onOpen={open}
          onProject={setProjectText}
        />
        <button
          type="button"
          className="button own"
          aria-label="Your package.json"
          onClick={() => setProjectText('')}
        >
          <Icon name="file" />
          <span>Your package.json</span>
        </button>
        {from !== 'project' && (
          <button
            type="button"
            className="button primary"
            disabled={loading !== null}
            onClick={() => void share()}
          >
            <span aria-live="polite">{copied ?? 'Share'}</span>
          </button>
        )}
      </header>

      <main className="stage" aria-busy={loading !== null}>
        <PackageGraph
          key={from + tree.root}
          handle={stage}
          tree={tree}
          links={links}
          tones={tones}
          dark={dark}
          selected={selected}
          focus={focus?.packages ?? null}
          onSelect={select}
          onOpen={({ name, version }) => open(name, version)}
        />
        <div className="tools" role="group" aria-label="View">
          <button
            type="button"
            className="button quiet icon"
            aria-label="Show the whole graph"
            title="Show the whole graph"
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
        <ul className="legend" aria-label="Colors">
          {(['normal', 'versions', 'deprecated'] as const)
            // One color alone needs no explanation.
            .filter((tone) => shownTones.has(tone) && shownTones.size > 2)
            .map((tone) => (
              <li key={tone}>
                <i data-tone={tone} />
                {LEGEND[tone]}
              </li>
            ))}
          <li className="size">Larger circle, more disk space</li>
        </ul>
        {(loading || failed) && (
          <div className="status" role={failed ? 'alert' : 'status'}>
            {loading ? (
              <>
                <p>Reading {loading.name} from npm</p>
                <progress
                  aria-label="Packages read"
                  max={loading.found}
                  value={loading.read}
                />
                <p className="hint">
                  {loading.read} of {loading.found} packages found so far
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
        {entry ? (
          <Details
            tree={tree}
            links={links}
            entry={entry}
            onSelect={select}
            onOpen={({ name, version }) => open(name, version)}
          />
        ) : (
          <Overview
            key={tree.root}
            tree={tree}
            links={links}
            focus={focus}
            onFocus={setFocus}
            onSelect={select}
          />
        )}
        <p className="source">
          {from === 'sample'
            ? `A saved example from ${sampleDate}. Search for a package to read it from npm.`
            : 'Versions as npm would choose them today, without optional dependencies.'}{' '}
          {from === 'project' &&
            'Your file is only in this tab, so there is no link to share.'}{' '}
          Your browser asks registry.npmjs.org directly.
        </p>
      </section>
      {projectText !== null && (
        <ProjectDialog
          start={projectText}
          onShow={(manifest) => void loadProject(manifest)}
          onClose={() => setProjectText(null)}
        />
      )}
    </div>
  )
}

const LEGEND = {
  normal: 'Package',
  versions: 'Several versions',
  deprecated: 'Deprecated'
}

function tonesOf(tree: Tree): Map<string, Tone> {
  const tones = new Map<string, Tone>()
  const findings = findingsOf(tree)
  // Deprecated is the more important news, so it comes last.
  for (const tone of ['versions', 'deprecated'] as const)
    for (const { id } of findings.find((item) => item.id === tone)?.packages ??
      [])
      tones.set(id, tone)
  for (const { id } of tree.packages)
    if (!tones.has(id)) tones.set(id, 'normal')
  return tones.set(tree.root, 'root')
}

function explain(error: unknown, place?: Place): string {
  if (error instanceof RegistryError) {
    if (error.kind === 'missing' && place)
      return place.version === 'latest'
        ? `npm has no package called ${place.name}.`
        : `npm has no version ${place.version} of ${place.name}.`
    if (error.kind === 'busy')
      return 'npm does not answer right now. Try again in a moment.'
    return 'npm could not be reached. Check your connection.'
  }
  return 'This package could not be read.'
}
