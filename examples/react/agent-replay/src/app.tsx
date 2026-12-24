import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { useDarkMode } from './hooks'
import { Icon } from './icon'
import { readPlace, writePlace } from './link'
import { OpenDialog } from './open-dialog'
import { FileDetails, legend, Overview, StepDetails } from './panel'
import { createPlayer } from './player'
import { PlayerBar } from './player-bar'
import { clock, filesOf, type Run, type Step } from './run'
import { RunGraph, type StageHandle } from './run-graph'
import { isRecorded, sampleRun } from './sample'
import { readSession, SessionError } from './session'
import { createTimeline } from './timeline'

const MAX_BYTES = 200_000_000

export function App() {
  const [run, setRun] = useState<Run>(sampleRun)
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  /** The ID of a step or of a file in the graph. */
  const [selected, setSelected] = useState<string | null>(null)
  const stage = useRef<StageHandle>(null)
  const panel = useRef<HTMLElement>(null)
  const dark = useDarkMode()
  const isSample = run === sampleRun

  const player = useMemo(() => createPlayer(createTimeline(run)), [run])
  const { timeline } = player
  const shown = useSyncExternalStore(player.subscribe, () =>
    timeline.started(player.at())
  )

  // A step that ends is news too, because only then its result is known.
  const ended = useSyncExternalStore(player.subscribe, () =>
    timeline.ended(player.at())
  )
  const isOver = useMemo(() => {
    const at = player.at()
    return (step: Step) => timeline.end[run.steps.indexOf(step)]! <= at
    // `ended` stands for the time.
  }, [player, timeline, run, ended])

  const reveal = useCallback(
    (index: number) => {
      player.pause()
      // A little later than its end, so that the result is known.
      if (player.at() < timeline.end[index]!)
        player.seek(timeline.end[index]! + 1)
    },
    [player, timeline]
  )

  // A link opens at its step. Everything else plays at once.
  useEffect(() => {
    const open = () => {
      const place = isSample ? readPlace(location.hash, run.steps.length) : null
      if (place === null) return false
      reveal(place)
      setSelected(run.steps[place]!.id)
      return true
    }
    if (!open()) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches)
        player.seek(timeline.length)
      else player.play()
    }
    addEventListener('hashchange', open)
    return () => {
      removeEventListener('hashchange', open)
      player.pause()
    }
  }, [player, timeline, run, isSample, reveal])

  const select = useCallback(
    (id: string | null) => {
      setSelected(id)
      panel.current?.scrollTo({ top: 0 })
      const index = run.steps.findIndex((step) => step.id === id)
      if (id !== null) player.pause()
      if (index >= 0) reveal(index)
      if (isSample)
        history.replaceState(
          null,
          '',
          index >= 0 ? writePlace(index) : location.pathname + location.search
        )
    },
    [run, player, reveal, isSample]
  )
  const selectStep = (step: Step) => select(step.id)
  /** A file stands in the graph once for each task that touched it. */
  function selectFile(path: string) {
    const at = run.steps.findLastIndex(
      ({ files }, index) => index < shown && files.includes(path)
    )
    select(stage.current?.fileNear(path, at) ?? null)
  }

  async function openFiles(files: readonly File[]) {
    setProblem(null)
    if (files.reduce((sum, { size }) => sum + size, 0) > MAX_BYTES) {
      setProblem(
        'These files are too large for the browser. 200 MB is the limit.'
      )
      return setOpening(true)
    }
    try {
      const texts = await Promise.all(files.map((file) => file.text()))
      const next = readSession(texts)
      setSelected(null)
      setRun(next)
      setOpening(false)
      // An address with a step of the sample would mislead here.
      history.replaceState(null, '', location.pathname + location.search)
    } catch (error) {
      setProblem(
        error instanceof SessionError
          ? error.message
          : 'This file could not be read.'
      )
      setOpening(true)
    }
  }

  async function share() {
    const url = location.href.replace(/index\.html(?=[?#]|$)/, '')
    // Phones have a menu for this. Everywhere else the link is copied.
    if (matchMedia('(pointer: coarse)').matches && navigator.share)
      return void navigator
        .share({ title: 'Watch an AI agent work', url })
        .catch(() => {})
    const done = await navigator.clipboard?.writeText(url).then(
      () => true,
      () => false
    )
    setCopied(done ? 'Link copied' : 'Copy the address')
    setTimeout(() => setCopied(null), 2000)
  }

  function saveImage() {
    const image = stage.current?.toImage()
    if (!image) return
    const link = document.createElement('a')
    link.href = image
    link.download = 'agent-run.png'
    link.click()
  }

  const step = run.steps.find(({ id }) => id === selected)
  const path = !step && selected ? selected.replace(/^f\d+:/, '') : null
  const file = path
    ? filesOf(run).find((item) => item.path === path)
    : undefined
  const tones = new Set(
    run.steps.flatMap(({ kind, failed }) =>
      failed ? [kind, 'failed'] : [kind]
    )
  )
  const last = run.steps.reduce((most, { end }) => Math.max(most, end), 0)

  return (
    <div
      className="app"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault()
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        void openFiles([...event.dataTransfer.files])
      }}
    >
      <header className="top">
        <h1>Agent replay</h1>
        {!isSample && (
          <button
            type="button"
            className="button quiet"
            onClick={() => {
              setSelected(null)
              setRun(sampleRun)
            }}
          >
            Show the example
          </button>
        )}
        <button
          type="button"
          className="button own"
          onClick={() => {
            setProblem(null)
            setOpening(true)
          }}
        >
          <Icon name="file" />
          <span>Open your session</span>
        </button>
        {isSample && (
          <button
            type="button"
            className="button primary"
            onClick={() => void share()}
          >
            <span aria-live="polite">{copied ?? 'Share'}</span>
          </button>
        )}
      </header>

      <main className="stage">
        <RunGraph
          key={isSample ? 'sample' : `${run.title}${run.steps.length}`}
          handle={stage}
          run={run}
          player={player}
          shown={shown}
          dark={dark}
          selected={selected}
          onSelect={select}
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
            aria-label="Save image"
            title="Save image"
            onClick={saveImage}
          >
            <Icon name="image" />
          </button>
        </div>
        <ul className="legend" aria-label="Colors">
          {legend
            .filter(([tone]) => tones.has(tone))
            .map(([tone, name]) => (
              <li key={tone}>
                <i data-tone={tone} />
                {name}
              </li>
            ))}
        </ul>
      </main>
      <PlayerBar run={run} player={player} />

      <section className="side" aria-label="Details" ref={panel}>
        {step ? (
          <StepDetails
            key={step.id}
            run={run}
            step={step}
            onStep={selectStep}
            onFile={selectFile}
            onBack={() => select(null)}
          />
        ) : file ? (
          <FileDetails
            key={file.path}
            run={run}
            file={file}
            onStep={selectStep}
            onBack={() => select(null)}
          />
        ) : (
          <Overview
            run={run}
            shown={shown}
            isOver={isOver}
            about={
              isSample
                ? `${isRecorded ? 'A recorded run' : 'A staged example with real commands and results'}, ${clock(last)} long. Waiting plays faster.`
                : `Your session, ${clock(last)} long. Waiting plays faster. It stays in this browser.`
            }
            onStep={selectStep}
            onFile={selectFile}
          />
        )}
      </section>
      {opening && (
        <OpenDialog
          problem={problem}
          onFiles={(files) => void openFiles(files)}
          onClose={() => setOpening(false)}
        />
      )}
    </div>
  )
}
