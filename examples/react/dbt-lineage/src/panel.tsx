import { useState } from 'react'
import { kindNames, secondsText, stateNames } from './labels'
import { follow, KINDS, type Item, type Lineage } from './manifest'

const FEW = 8

function Rows({
  items,
  value,
  onSelect
}: {
  items: readonly Item[]
  value?(item: Item): string
  onSelect(id: string): void
}) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, FEW)
  return (
    <>
      <ul className="rows">
        {shown.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => onSelect(item.id)}>
              <i data-state={item.state} />
              <span>{item.title}</span>
              <small>{value?.(item) ?? kindNames[item.kind]}</small>
            </button>
          </li>
        ))}
      </ul>
      {shown.length < items.length && (
        <button type="button" className="button" onClick={() => setAll(true)}>
          Show all {items.length}
        </button>
      )}
    </>
  )
}

export function Overview({
  lineage,
  onSelect
}: {
  lineage: Lineage
  onSelect(id: string): void
}) {
  const items = [...lineage.items.values()]
  const failed = items.filter(({ state }) => state === 'failed')
  const slow = items
    .filter(({ seconds }) => seconds !== null)
    .sort((a, b) => b.seconds! - a.seconds!)
    .slice(0, 5)
  const used = items
    .map((item) => ({ item, count: lineage.children.get(item.id)!.length }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
  const uses = new Map(used.map(({ item, count }) => [item.id, count]))
  return (
    <>
      <h2>Your project</h2>
      <dl className="totals">
        {KINDS.map((kind) => {
          const count = items.filter((item) => item.kind === kind).length
          return (
            count > 0 && (
              <div key={kind}>
                <dt>{kindNames[kind]}</dt>
                <dd>{count}</dd>
              </div>
            )
          )
        })}
      </dl>
      {failed.length > 0 && (
        <section>
          <h3>Failed in the last run</h3>
          <Rows
            items={failed}
            value={({ problems }) =>
              problems.length > 0 ? 'Test failed' : 'Run failed'
            }
            onSelect={onSelect}
          />
        </section>
      )}
      {used.length > 0 && (
        <section>
          <h3>Read by the most others</h3>
          <Rows
            items={used.map(({ item }) => item)}
            value={({ id }) => String(uses.get(id))}
            onSelect={onSelect}
          />
        </section>
      )}
      {slow.length > 0 && (
        <section>
          <h3>Slowest in the last run</h3>
          <Rows
            items={slow}
            value={({ seconds }) => secondsText(seconds!)}
            onSelect={onSelect}
          />
        </section>
      )}
      {!lineage.hasResults && (
        <p className="hint">
          Open run_results.json together with manifest.json to see failed and
          slow models.
        </p>
      )}
    </>
  )
}

export function Details({
  lineage,
  item,
  onSelect
}: {
  lineage: Lineage
  item: Item
  onSelect(id: string): void
}) {
  const find = (ids: string[]) => ids.map((id) => lineage.items.get(id)!)
  const before = find(follow(lineage.parents, item.id))
  const after = find(follow(lineage.children, item.id))
  const broken = before.filter(({ state }) => state === 'failed')
  const facts: [string, string][] = [
    ['Last run', stateNames[item.state]],
    ['Run time', item.seconds === null ? '' : secondsText(item.seconds)],
    ['Stored as', item.materialized],
    ['Owner', item.owner],
    ['Tests', item.tests > 0 ? String(item.tests) : ''],
    ['File', item.path]
  ]
  return (
    <>
      <button
        type="button"
        className="button back"
        onClick={() => onSelect('')}
      >
        Back to the project
      </button>
      <h2>{item.title}</h2>
      <p className="kind">{kindNames[item.kind]}</p>
      {item.description && <p className="about">{item.description}</p>}
      <dl className="facts">
        {facts.map(
          ([name, value]) =>
            value && (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            )
        )}
      </dl>
      {item.problems.length > 0 && (
        <section>
          <h3>Tests with a problem</h3>
          <ul className="problems">
            {item.problems.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </section>
      )}
      {broken.length > 0 && (
        <section>
          <h3>Failed further up</h3>
          <Rows items={broken} onSelect={onSelect} />
        </section>
      )}
      <section>
        <h3>Depends on it: {after.length}</h3>
        {after.length > 0 ? (
          <Rows key={`${item.id}-after`} items={after} onSelect={onSelect} />
        ) : (
          <p className="hint">Nothing in this project reads from it.</p>
        )}
      </section>
      {before.length > 0 && (
        <section>
          <h3>Comes from: {before.length}</h3>
          <Rows key={`${item.id}-before`} items={before} onSelect={onSelect} />
        </section>
      )}
    </>
  )
}
