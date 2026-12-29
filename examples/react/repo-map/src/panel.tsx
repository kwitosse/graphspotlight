import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { MAX_FILES } from './choose-files'
import type { Group } from './groups'
import { Icon } from './icon'
import {
  cyclesOf,
  formatCount,
  neverImported,
  wayAround,
  widestReach,
  type Links
} from './insights'
import type { MapFile, RepoMap } from './map'
import { clearNameOf, folderOf, nameOf } from './paths'

export interface Focus {
  id: string
  files: readonly string[]
}

export function Overview({
  children,
  map,
  links,
  groups,
  focus,
  onFocus,
  onFolder,
  onSelect
}: {
  /** Shown above the findings. */
  children?: ReactNode
  map: RepoMap
  links: Links
  groups: readonly Group[]
  focus: Focus | null
  onFocus(focus: Focus | null): void
  onFolder(folder: string): void
  onSelect(path: string): void
}) {
  const [query, setQuery] = useState('')
  const lines = map.files.reduce((sum, file) => sum + file.lines, 0)
  const reach = useMemo(() => widestReach(map, links, 6), [map, links])
  const cycles = useMemo(() => cyclesOf(map), [map])
  const unused = useMemo(() => neverImported(map, links), [map, links])
  const toggle = (id: string, files: readonly string[]) =>
    onFocus(focus?.id === id ? null : { id, files })
  const words = query.trim().toLowerCase()
  const found = words
    ? map.files.filter(({ path }) => path.toLowerCase().includes(words))
    : []

  return (
    <>
      <h2>{map.name}</h2>
      {map.folders.length > 1 && (
        <label className="part">
          <span className="sr-only">Part of the repository</span>
          <select
            value={map.folder}
            onChange={(event) => onFolder(event.target.value)}
          >
            {map.folders.map(({ folder, files }) => (
              <option key={folder} value={folder}>
                {folder || 'Everything'} ({files})
              </option>
            ))}
          </select>
        </label>
      )}
      <dl className="totals">
        <div>
          <dt>{map.files.length === 1 ? 'File' : 'Files'}</dt>
          <dd>{formatCount(map.files.length)}</dd>
        </div>
        <div>
          <dt>Lines</dt>
          <dd>{formatCount(lines)}</dd>
        </div>
        <div>
          <dt>Imports</dt>
          <dd>{formatCount(map.imports.length)}</dd>
        </div>
      </dl>
      <LeftOut map={map} />

      <section>
        <input
          type="search"
          className="find"
          aria-label="Find a file"
          placeholder="Find a file"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {words && (
          <>
            <p className="hint" role="status">
              {found.length === 0
                ? 'No file has this in its path.'
                : `${found.length} ${found.length === 1 ? 'file' : 'files'}`}
            </p>
            <FileList
              paths={found.map(({ path }) => path)}
              onSelect={onSelect}
            />
          </>
        )}
      </section>

      {!words && (
        <>
          {children}
          {reach.length > 0 && (
            <section>
              <h3>Changes here reach the most</h3>
              <ul className="weights">
                {reach.map(({ file, all }) => (
                  <li key={file.path}>
                    <button
                      type="button"
                      title={file.path}
                      onClick={() => onSelect(file.path)}
                    >
                      <span>{clearNameOf(file.path)}</span>{' '}
                      <span>
                        {all} of {map.files.length - 1} files
                      </span>
                      <i
                        style={{
                          width: `${(all / Math.max(1, map.files.length - 1)) * 100}%`
                        }}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3>Worth a look</h3>
            <ul>
              {cycles.map((files, index) => {
                const id = `cycle ${index}`
                return (
                  <li key={files[0]}>
                    <Row
                      pressed={focus?.id === id}
                      count={files.length}
                      onClick={() => toggle(id, files)}
                    >
                      Import cycle around {clearNameOf(files[0]!)}
                    </Row>
                    {focus?.id === id && (
                      <div className="finding">
                        <p className="hint">
                          These files need each other, directly or through
                          others. The shortest way around:
                        </p>
                        <Way
                          paths={wayAround(links, files)}
                          onSelect={onSelect}
                        />
                      </div>
                    )}
                  </li>
                )
              })}
              {unused.length > 0 && (
                <li>
                  <Row
                    pressed={focus?.id === 'unused'}
                    count={unused.length}
                    onClick={() => toggle('unused', unused)}
                  >
                    Not imported by any file here
                  </Row>
                  {focus?.id === 'unused' && (
                    <div className="finding">
                      <p className="hint">
                        Where the program starts, files that tests or tools use,
                        and files that nobody needs any more.
                      </p>
                      <FileList paths={unused} onSelect={onSelect} />
                    </div>
                  )}
                </li>
              )}
            </ul>
            {cycles.length === 0 && (
              <p className="hint">No import cycles found.</p>
            )}
          </section>

          {groups.length > 1 && (
            <section>
              <h3>Folders</h3>
              <ul>
                {groups.map(({ folder, files, color }) => (
                  <li key={folder}>
                    <Row
                      pressed={focus?.id === `folder ${folder}`}
                      color={color}
                      count={files.length}
                      onClick={() => toggle(`folder ${folder}`, files)}
                    >
                      {shortFolder(folder, map.folder)}
                    </Row>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  )
}

export function Details({
  children,
  map,
  links,
  file,
  impact,
  onSelect
}: {
  /** Shown below what a change could reach. */
  children?: ReactNode
  map: RepoMap
  links: Links
  file: MapFile
  impact: ReadonlyMap<string, number>
  onSelect(path: string | null): void
}) {
  const uses = links.from.get(file.path) ?? []
  const usedBy = links.to.get(file.path) ?? []
  const all = impact.size - 1
  return (
    <>
      <button type="button" className="back" onClick={() => onSelect(null)}>
        <Icon name="back" /> Overview
      </button>
      <h2>{nameOf(file.path)}</h2>
      <p className="about">{folderOf(file.path) || map.name}</p>
      <p className="facts">
        {file.language}, {file.lines.toLocaleString('en-US')}{' '}
        {file.lines === 1 ? 'line' : 'lines'}
      </p>

      <section>
        <h3>If you change this file</h3>
        {all === 0 ? (
          <p className="hint">No other file here imports it.</p>
        ) : (
          <>
            <p className="impact">
              <strong>{all}</strong> {all === 1 ? 'file' : 'files'} could
              notice, {share(all, map.files.length - 1)} of the map.
            </p>
            <Steps impact={impact} />
          </>
        )}
      </section>
      {children}

      <Imports
        title="Used by"
        items={usedBy.map(({ source, typeOnly }) => ({
          path: source,
          typeOnly
        }))}
        onSelect={onSelect}
      />
      <Imports
        title="Uses"
        items={uses.map(({ target, typeOnly }) => ({ path: target, typeOnly }))}
        onSelect={onSelect}
      />

      {map.commit && (
        <div className="actions">
          <a
            className="button"
            href={`https://github.com/${map.name}/blob/${map.commit}/${file.path
              .split('/')
              .map(encodeURIComponent)
              .join('/')}`}
            target="_blank"
            rel="noreferrer"
          >
            Open on GitHub
          </a>
        </div>
      )}
    </>
  )
}

/** How many files are how far away. */
export function Steps({ impact }: { impact: ReadonlyMap<string, number> }) {
  const steps = [
    ...Map.groupBy(
      [...impact].filter(([, distance]) => distance > 0),
      ([, distance]) => distance
    )
  ]
  const most = Math.max(1, ...steps.map(([, files]) => files.length))
  return (
    <ol className="steps">
      {steps.map(([distance, files]) => (
        <li key={distance}>
          <span>{distance === 1 ? 'Directly' : `${distance} steps away`}</span>
          <i style={{ width: `${(files.length / most) * 100}%` }} />
          <span>{files.length}</span>
        </li>
      ))}
    </ol>
  )
}

function LeftOut({ map }: { map: RepoMap }) {
  const isFull = map.files.length >= (map.limit ?? MAX_FILES) && map.missing > 0
  const parts = [
    map.tests > 0 && `${map.tests} test ${map.tests === 1 ? 'file' : 'files'}`,
    !isFull &&
      map.missing > 0 &&
      `${map.missing} ${map.missing === 1 ? 'file that is' : 'files that are'} too large or could not be read`
  ].filter(Boolean)
  return (
    <>
      {parts.length > 0 && (
        <p className="hint">Without {parts.join(' and ')}.</p>
      )}
      {isFull && (
        <p className="hint">
          {map.missing === 1
            ? '1 more file does not fit. Choose a folder to see it.'
            : `${map.missing} more files do not fit. Choose a folder to see them.`}
        </p>
      )}
      {map.cut && (
        <p className="hint">
          GitHub lists only a part of this very large repository.
        </p>
      )}
    </>
  )
}

function Row({
  pressed,
  color,
  count,
  onClick,
  children
}: {
  pressed: boolean
  color?: number | null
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
      {color !== undefined && (
        <i
          className="dot"
          style={
            color === null
              ? undefined
              : ({ '--dot': `var(--group-${color})` } as CSSProperties)
          }
        />
      )}
      <span>{children}</span> <span>{count}</span>
    </button>
  )
}

function Imports({
  title,
  items,
  onSelect
}: {
  title: string
  items: { path: string; typeOnly: boolean }[]
  onSelect(path: string): void
}) {
  if (items.length === 0) return null
  return (
    <section>
      <h3>
        {title} {items.length > 1 && <small>{items.length}</small>}
      </h3>
      <FileList
        paths={items.map(({ path }) => path)}
        note={
          new Set(
            items.filter(({ typeOnly }) => typeOnly).map(({ path }) => path)
          )
        }
        onSelect={onSelect}
      />
    </section>
  )
}

export function FileList({
  paths,
  note,
  onSelect
}: {
  paths: readonly string[]
  /** Files that are only needed for types. */
  note?: ReadonlySet<string>
  onSelect(path: string): void
}) {
  const [showAll, setShowAll] = useState(false)
  const limit = 12
  const names = Map.groupBy(paths, nameOf)
  return (
    <>
      <ul className="files">
        {paths.slice(0, showAll ? undefined : limit).map((path) => (
          <li key={path}>
            <button type="button" title={path} onClick={() => onSelect(path)}>
              {names.get(nameOf(path))!.length > 1 || nameOf(path).length < 9
                ? path.split('/').slice(-3).join('/')
                : nameOf(path)}
            </button>
            {note?.has(path) && <span>types only</span>}
          </li>
        ))}
      </ul>
      {paths.length > limit && (
        <button
          type="button"
          className="more"
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? 'Show fewer' : `Show all ${paths.length}`}
        </button>
      )}
    </>
  )
}

function Way({
  paths,
  onSelect
}: {
  paths: readonly string[]
  onSelect(path: string): void
}) {
  return (
    <ol className="way">
      {paths.map((path, index) => (
        <li key={index}>
          <button type="button" title={path} onClick={() => onSelect(path)}>
            {clearNameOf(path)}
          </button>
        </li>
      ))}
    </ol>
  )
}

function shortFolder(folder: string, start: string): string {
  if (folder === start) return 'Files next to the folders'
  return start ? folder.slice(start.length + 1) : folder
}
function share(part: number, all: number): string {
  const percent = (part / Math.max(1, all)) * 100
  return percent < 1 ? 'less than 1%' : `${Math.round(percent)}%`
}
