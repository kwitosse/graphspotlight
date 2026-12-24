import { useMemo, useState, type ReactNode } from 'react'
import { Icon } from './icon'
import {
  findingsOf,
  formatBytes,
  licensesOf,
  onlyThrough,
  wayTo,
  weigh,
  type Finding,
  type Links
} from './insights'
import type { Package, Tree } from './resolve'

export interface Focus {
  id: string
  packages: readonly string[]
}

const FINDINGS: Record<Finding['id'], { title: string; about: string }> = {
  deprecated: {
    title: 'Deprecated',
    about: 'The authors advise against using these versions.'
  },
  versions: {
    title: 'Several versions',
    about: 'Different packages ask for versions that do not fit together.'
  },
  scripts: {
    title: 'Run a script on install',
    about: 'npm runs code from these packages while it installs them.'
  },
  unknown: {
    title: 'Not on npm',
    about:
      'These come from Git or an address, are private or are no longer published.'
  }
}

export function Overview({
  tree,
  links,
  focus,
  onFocus,
  onSelect
}: {
  tree: Tree
  links: Links
  focus: Focus | null
  onFocus(focus: Focus | null): void
  onSelect(id: string): void
}) {
  const [showAll, setShowAll] = useState(false)
  const { manifest } = tree.packages[0]!
  const total = weigh(tree.isProject ? tree.packages.slice(1) : tree.packages)
  const unknown = tree.packages.filter(
    (entry) => entry.manifest && entry.manifest.size === null
  ).length
  const direct = useMemo(() => {
    const ids = new Set(links.from.get(tree.root)?.map(({ target }) => target))
    return tree.packages
      .filter(({ id }) => ids.has(id))
      .map((entry) => ({
        entry,
        weight: weigh(onlyThrough(tree, links, entry.id))
      }))
      .sort(
        (a, b) =>
          b.weight.bytes - a.weight.bytes ||
          b.weight.packages - a.weight.packages
      )
  }, [tree, links])
  const findings = useMemo(() => findingsOf(tree), [tree])
  const licenses = useMemo(() => licensesOf(tree), [tree])
  const largest = Math.max(1, direct[0]?.weight.bytes ?? 0)
  const toggle = (id: string, packages: readonly string[]) =>
    onFocus(focus?.id === id ? null : { id, packages })

  return (
    <>
      <h2>{tree.root}</h2>
      {manifest?.description && <p className="about">{manifest.description}</p>}
      <dl className="totals">
        <div>
          <dt>{total.packages === 1 ? 'Package' : 'Packages'}</dt>
          <dd>
            {total.packages}
            {tree.cut && '+'}
          </dd>
        </div>
        <div>
          <dt>On disk</dt>
          <dd>{formatBytes(total.bytes)}</dd>
        </div>
        <div>
          <dt>Longest chain</dt>
          <dd>{Math.max(...tree.packages.map(({ depth }) => depth))}</dd>
        </div>
      </dl>
      {unknown > 0 && (
        <p className="hint">
          {unknown} older {unknown === 1 ? 'package does' : 'packages do'} not
          report a size and {unknown === 1 ? 'is' : 'are'} not in the sum.
        </p>
      )}
      {tree.cut && (
        <p className="hint">
          This tree is larger than what fits here. The numbers cover the part
          that is shown.
        </p>
      )}

      {direct.length > 0 && (
        <section>
          <h3>What each dependency adds</h3>
          <p className="hint">
            Itself and everything that is only there because of it.
          </p>
          <ul className="weights">
            {direct
              .slice(0, showAll ? undefined : 6)
              .map(({ entry, weight }) => (
                <li key={entry.id}>
                  <button type="button" onClick={() => onSelect(entry.id)}>
                    <span>{entry.name}</span>{' '}
                    <span>
                      {weight.packages > 1 && `${weight.packages} packages, `}
                      {weight.bytes > 0 ? formatBytes(weight.bytes) : 'no size'}
                    </span>
                    <i
                      style={{ width: `${(weight.bytes / largest) * 100}%` }}
                    />
                  </button>
                </li>
              ))}
          </ul>
          {direct.length > 6 && (
            <button
              type="button"
              className="more"
              onClick={() => setShowAll(!showAll)}
            >
              {showAll ? 'Show fewer' : `Show all ${direct.length}`}
            </button>
          )}
        </section>
      )}

      <section>
        <h3>Worth a look</h3>
        {findings.length === 0 && (
          <p className="hint">
            No deprecated packages, duplicate versions or install scripts.
          </p>
        )}
        <ul className="findings">
          {findings.map(({ id, packages }) => (
            <li key={id}>
              <Row
                pressed={focus?.id === id}
                tone={id}
                count={packages.length}
                onClick={() =>
                  toggle(
                    id,
                    packages.map((entry) => entry.id)
                  )
                }
              >
                {FINDINGS[id].title}
              </Row>
              {focus?.id === id && (
                <div className="finding">
                  <p className="hint">{FINDINGS[id].about}</p>
                  <PackageLinks packages={packages} onSelect={onSelect} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Licenses</h3>
        <ul className="findings">
          {licenses.map(([license, ids]) => (
            <li key={license}>
              <Row
                pressed={focus?.id === `license ${license}`}
                count={ids.length}
                onClick={() => toggle(`license ${license}`, ids)}
              >
                {license}
              </Row>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

export function Details({
  tree,
  links,
  entry,
  onSelect,
  onOpen
}: {
  tree: Tree
  links: Links
  entry: Package
  onSelect(id: string | null): void
  onOpen(entry: Package): void
}) {
  const { manifest } = entry
  const way = useMemo(() => wayTo(tree, links, entry.id), [tree, links, entry])
  const added = useMemo(
    () => weigh(onlyThrough(tree, links, entry.id)),
    [tree, links, entry]
  )
  const byId = useMemo(
    () => new Map(tree.packages.map((item) => [item.id, item])),
    [tree]
  )
  const askedBy = links.to.get(entry.id) ?? []
  const asksFor = links.from.get(entry.id) ?? []
  const twins = tree.packages.filter(
    ({ name, id }) => name === entry.name && id !== entry.id
  )
  return (
    <>
      <button type="button" className="back" onClick={() => onSelect(null)}>
        <Icon name="back" /> Overview
      </button>
      <h2>{entry.id}</h2>
      {manifest?.description && <p className="about">{manifest.description}</p>}
      {!manifest && <p className="about">{FINDINGS.unknown.about}</p>}
      {manifest?.deprecated && (
        <p className="deprecated">
          <strong>Deprecated.</strong> {manifest.deprecated}
        </p>
      )}
      {manifest && (
        <p className="facts">
          {[
            manifest.license,
            manifest.size === null
              ? 'size unknown'
              : formatBytes(manifest.size),
            manifest.installScript && 'runs a script on install',
            manifest.optionalCount > 0 &&
              `${manifest.optionalCount} optional ${manifest.optionalCount === 1 ? 'dependency' : 'dependencies'} not shown`
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}

      <section>
        <h3>Why it is here</h3>
        <ol className="way">
          {[tree.root, ...way.map(({ target }) => target)].map((id) => (
            <li key={id}>
              {id === entry.id ? (
                <strong>{byId.get(id)!.name}</strong>
              ) : (
                <button type="button" onClick={() => onSelect(id)}>
                  {byId.get(id)!.name}
                </button>
              )}
            </li>
          ))}
        </ol>
        <p className="hint">
          {added.packages === 1
            ? 'Without it, nothing else would go away.'
            : `Without it, ${added.packages - 1} more ${added.packages === 2 ? 'package' : 'packages'} would go away.`}{' '}
          {added.bytes > 0 && `That saves ${formatBytes(added.bytes)}.`}
        </p>
      </section>

      {twins.length > 0 && (
        <section>
          <h3>Other versions in this tree</h3>
          <PackageLinks packages={twins} onSelect={onSelect} />
        </section>
      )}
      <Requirements
        title="Needed by"
        items={askedBy.map(({ source, range, peer }) => ({
          entry: byId.get(source)!,
          range,
          peer
        }))}
        onSelect={onSelect}
      />
      <Requirements
        title="Needs"
        items={asksFor.map(({ target, range, peer }) => ({
          entry: byId.get(target)!,
          range,
          peer
        }))}
        onSelect={onSelect}
      />

      {manifest && (
        <div className="actions">
          <button
            type="button"
            className="button"
            onClick={() => onOpen(entry)}
          >
            Explore this package
          </button>
          <a
            className="button quiet"
            href={`https://www.npmjs.com/package/${entry.name}/v/${encodeURIComponent(entry.version)}`}
            target="_blank"
            rel="noreferrer"
          >
            Open on npm
          </a>
        </div>
      )}
    </>
  )
}

function Row({
  pressed,
  tone,
  count,
  onClick,
  children
}: {
  pressed: boolean
  tone?: Finding['id']
  count: number
  onClick(): void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className="row"
      aria-pressed={pressed}
      onClick={onClick}
    >
      {tone && <i data-tone={tone} />}
      <span>{children}</span> <span>{count}</span>
    </button>
  )
}

function PackageLinks({
  packages,
  onSelect
}: {
  packages: readonly Package[]
  onSelect(id: string): void
}) {
  return (
    <ul className="links">
      {packages.map(({ id }) => (
        <li key={id}>
          <button type="button" onClick={() => onSelect(id)}>
            {id}
          </button>
        </li>
      ))}
    </ul>
  )
}

function Requirements({
  title,
  items,
  onSelect
}: {
  title: string
  items: { entry: Package; range: string; peer: boolean }[]
  onSelect(id: string): void
}) {
  if (items.length === 0) return null
  return (
    <section>
      <h3>
        {title} {items.length > 1 && <small>{items.length}</small>}
      </h3>
      <ul className="requirements">
        {items.map(({ entry, range, peer }) => (
          <li key={entry.id}>
            <button type="button" onClick={() => onSelect(entry.id)}>
              {entry.name}
            </button>
            <span>
              {range || '*'}
              {peer && ' (peer)'}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
