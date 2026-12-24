import type { ReactNode } from 'react'
import {
  contributions,
  monthAt,
  spanAt,
  turningPoints,
  wayTo,
  type History
} from './history'
import { formatMonth, formatSpan } from './history-graph'

interface Props {
  history: History
  time: number
  onTime(time: number): void
  onSelect(name: string | null): void
}

const packages = (count: number) =>
  `${count} ${count === 1 ? 'package' : 'packages'}`

export function Overview({ history, time, onTime, onSelect }: Props) {
  const month = monthAt(history, time)
  const parts = contributions(history, time).slice(0, 6)
  const most = Math.max(1, ...parts.map(({ count }) => count))
  return (
    <>
      <p className="when">
        {formatMonth(time)} · {history.name} {history.versions[month]}
      </p>
      <h2 className="total">
        <strong>{history.counts[month]}</strong>{' '}
        {history.counts[month] === 1 ? 'package' : 'packages'} installed
      </h2>
      <Chart history={history} month={month} />

      <h3>Biggest changes</h3>
      <ul className="rows">
        {turningPoints(history).map(({ index, change }) => (
          <li key={index}>
            <button
              type="button"
              onClick={() => onTime(history.months[index]!)}
            >
              <span>
                {formatMonth(history.months[index]!)}
                <small>
                  {history.name} {history.versions[index]}
                </small>
              </span>
              <b>
                {change > 0 ? '+' : '−'}
                {Math.abs(change)}
              </b>
            </button>
          </li>
        ))}
      </ul>

      {parts.length > 0 && (
        <>
          <h3>What brings the most</h3>
          <ul className="rows">
            {parts.map(({ name, count }) => (
              <li key={name}>
                <button type="button" onClick={() => onSelect(name)}>
                  <span>{name}</span>
                  <b>{count}</b>
                  <i style={{ width: `${(count / most) * 100}%` }} />
                </button>
              </li>
            ))}
          </ul>
          <p className="note">
            Packages that would go away together with this dependency.
          </p>
        </>
      )}
      <p className="note">
        Worked out from the public npm registry: for each month, the highest
        versions that were published by then. A package counts once, also in
        several versions. Optional dependencies are left out.
      </p>
    </>
  )
}

export function PackageDetails({
  history,
  time,
  name,
  onTime,
  onSelect
}: Props & { name: string }) {
  const node = history.graph.nodes.find(({ id }) => id === name)!
  const way = wayTo(history, name, time)
  const neighbors = (from: 'source' | 'target', to: 'source' | 'target') =>
    (history.graph.edges ?? [])
      .filter((edge) => edge[from] === name && spanAt(edge.data!, time))
      .map((edge) => String(edge[to]))
      .sort((a, b) => a.localeCompare(b))
  return (
    <>
      <button
        type="button"
        className="button quiet back"
        onClick={() => onSelect(null)}
      >
        ← Overview
      </button>
      <h2>{name}</h2>
      <p>
        {spanAt(node.data!, time)
          ? `Installed in ${formatMonth(time)}.`
          : `Not installed in ${formatMonth(time)}.`}
      </p>
      <h3>Installed</h3>
      <ul className="rows">
        {node.data!.spans.map((span) => (
          <li key={Number(span.from)}>
            <button type="button" onClick={() => onTime(Number(span.from))}>
              <span>{formatSpan(span)}</span>
            </button>
          </li>
        ))}
      </ul>
      {way.length > 1 && (
        <List title="Why it is there" names={way} onSelect={onSelect} />
      )}
      <List
        title="Needed by"
        names={neighbors('target', 'source')}
        onSelect={onSelect}
      />
      <List
        title="Needs"
        names={neighbors('source', 'target')}
        onSelect={onSelect}
      />
      <p className="note">
        <a
          href={`https://www.npmjs.com/package/${name}`}
          target="_blank"
          rel="noreferrer"
        >
          {name} on npm
        </a>
      </p>
    </>
  )
}

function List({
  title,
  names,
  onSelect
}: {
  title: string
  names: readonly string[]
  onSelect(name: string): void
}): ReactNode {
  if (names.length === 0) return null
  return (
    <>
      <h3>{title}</h3>
      <ul className="rows">
        {names.map((name) => (
          <li key={name}>
            <button type="button" onClick={() => onSelect(name)}>
              <span>{name}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Installed packages over the whole history. */
function Chart({ history, month }: { history: History; month: number }) {
  const { counts, months } = history
  const most = Math.max(...counts)
  const last = Math.max(1, counts.length - 1)
  const x = (index: number) => (index / last) * 100
  const y = (count: number) => 100 - (count / most) * 100
  const line = counts
    .map((count, index) => `${x(index).toFixed(2)} ${y(count).toFixed(2)}`)
    .join('L')
  return (
    <figure
      className="chart"
      role="img"
      aria-label={`From ${packages(counts[0]!)} in ${formatMonth(months[0]!)} to ${packages(counts.at(-1)!)} in ${formatMonth(months.at(-1)!)}, with ${most} at most`}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <path className="area" d={`M0 100L${line}L100 100Z`} />
        <path className="line" d={`M${line}`} />
      </svg>
      <i style={{ left: `${x(month)}%`, top: `${y(counts[month]!)}%` }} />
      <figcaption>
        <span>{formatMonth(months[0]!)}</span>
        <span>at most {most}</span>
        <span>{formatMonth(months.at(-1)!)}</span>
      </figcaption>
    </figure>
  )
}
