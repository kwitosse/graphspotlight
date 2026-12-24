import type { GraphTimelineRef } from '@graphspotlight/react'
import { useEffect, useRef, useState } from 'react'
import {
  loadHistory,
  monthAt,
  packageNames,
  type History,
  type PackageName
} from './history'
import { HistoryGraph } from './history-graph'
import { useDarkMode } from './hooks'
import { Overview, PackageDetails } from './panel'

/** Reads an address such as #webpack@2018-03. */
function readPlace(): { name: PackageName; month: string | null } {
  const [name, month] = location.hash.slice(1).split('@')
  return {
    name: packageNames.find((known) => known === name) ?? 'webpack',
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '') ? month! : null
  }
}

export function App() {
  const [place, setPlace] = useState(readPlace)
  const [history, setHistory] = useState<History | null>(null)
  const [failed, setFailed] = useState(false)
  const [time, setTime] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const timeline = useRef<GraphTimelineRef>(null)
  const panel = useRef<HTMLElement>(null)
  const dark = useDarkMode()

  useEffect(() => {
    const read = () => setPlace(readPlace())
    addEventListener('hashchange', read)
    return () => removeEventListener('hashchange', read)
  }, [])

  const startAt = place.month === null ? null : Date.parse(place.month)
  useEffect(() => {
    let current = true
    setHistory(null)
    setFailed(false)
    setSelected(null)
    loadHistory(place.name).then(
      (next) => {
        if (!current) return
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches
        const [first, last] = [next.months[0]!, next.months.at(-1)!]
        setTime(
          startAt === null
            ? still
              ? last
              : first
            : Math.min(last, Math.max(first, startAt))
        )
        setHistory(next)
      },
      () => current && setFailed(true)
    )
    return () => {
      current = false
    }
  }, [place, startAt])

  function select(name: string | null) {
    setSelected(name)
    if (name !== null) timeline.current?.pause()
    showPanelStart()
  }

  /** On phones the whole page scrolls instead of the panel. */
  function showPanelStart() {
    panel.current?.scrollTo({ top: 0 })
    if (panel.current && panel.current.getBoundingClientRect().top < 0)
      panel.current.scrollIntoView()
  }

  async function share() {
    if (!history) return
    timeline.current?.pause()
    const month = new Date(history.months[monthAt(history, time)]!)
      .toISOString()
      .slice(0, 7)
    const url = `${location.href.replace(/(index\.html)?(#.*)?$/, '')}#${history.name}@${month}`
    // Phones have a menu for this. Everywhere else the link is copied.
    if (matchMedia('(pointer: coarse)').matches && navigator.share)
      return void navigator
        .share({ title: `What npm install ${history.name} installed`, url })
        .catch(() => {})
    const done = await navigator.clipboard?.writeText(url).then(
      () => true,
      () => false
    )
    if (!done) window.history.replaceState(null, '', url)
    setCopied(done ? 'Link copied' : 'Copy the address')
    setTimeout(() => setCopied(null), 2000)
  }

  const props = history && {
    history,
    time,
    onTime: (next: number) => {
      timeline.current?.setTime(next)
      showPanelStart()
    },
    onSelect: select
  }
  return (
    <div className="app">
      <header className="top">
        <h1>npm time machine</h1>
        <label className="choose">
          <span>npm install</span>
          <select
            value={place.name}
            onChange={(event) => {
              location.hash = event.target.value
            }}
          >
            {packageNames.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="button primary"
          onClick={() => void share()}
        >
          <span aria-live="polite">{copied ?? 'Share'}</span>
        </button>
      </header>
      <main className="stage" aria-busy={!history && !failed}>
        {history && (
          <HistoryGraph
            key={`${history.name}${startAt}`}
            history={history}
            time={time}
            dark={dark}
            selected={selected}
            startAt={startAt}
            timeline={timeline}
            onTimeChange={setTime}
            onSelect={select}
          />
        )}
        {failed && (
          <p className="status" role="alert">
            The data could not be loaded. Reload the page to try again.
          </p>
        )}
        <ul className="legend" aria-label="Colors">
          <li>
            <i data-tone="root" /> {place.name}
          </li>
          <li>
            <i data-tone="recent" /> new within a year
          </li>
          <li>
            <i data-tone="package" /> there for longer
          </li>
        </ul>
      </main>
      <section className="side" aria-label="Details" ref={panel}>
        {props &&
          (selected === null ? (
            <Overview {...props} />
          ) : (
            <PackageDetails {...props} name={selected} />
          ))}
      </section>
    </div>
  )
}
