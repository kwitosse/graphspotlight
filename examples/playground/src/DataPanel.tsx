import { GraphCompanion, type GraphRef } from '@graphspotlight/react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject
} from 'react'
import { Icon } from './Icon'
import type { ColumnChoice, Fields, Issue, Parsed } from './parse'
import { samples, type Sample } from './samples'

const FORMATS = {
  list: 'Text',
  table: 'Table',
  json: 'JSON',
  mermaid: 'Mermaid',
  dot: 'Graphviz',
  xml: 'GraphML or GEXF'
}

const HINTS = {
  list: 'Write A -> B: label for each connection, and A: team=Web for details.',
  table:
    'Copy from a spreadsheet or paste CSV. A second table after a blank line can describe the nodes.',
  json: 'Also reads data from D3, React Flow, Cytoscape and vis-network.',
  mermaid: 'Reads flowcharts, also inside Markdown.',
  dot: 'Reads DOT files with their colors, shapes and clusters.',
  xml: 'Reads files from Gephi, yEd and NetworkX.'
}

export function DataPanel({
  text,
  parsed,
  columns,
  focusLines,
  view,
  onText,
  onColumns,
  onSample,
  onFiles,
  onLine
}: {
  text: string
  parsed: Parsed
  columns: ColumnChoice
  /** Lines of the item that is selected in the graph. */
  focusLines: { lines: readonly number[]; scroll: boolean }
  view: GraphRef<Fields, Fields> | null
  onText(text: string): void
  onColumns(columns: ColumnChoice): void
  onSample(sample: Sample): void
  onFiles(files: Iterable<File>): void
  onLine(line: number): void
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  const table = parsed.columns
  const [showList, setShowList] = useState(false)
  const details = parsed.issues.filter(({ isDetail }) => isDetail)

  return (
    <div className="data-panel">
      <div className="starts">
        <span id="starts-label">Examples</span>
        <div role="group" aria-labelledby="starts-label">
          {samples.map((sample) => (
            <button
              key={sample.id}
              type="button"
              aria-pressed={sample.text === text}
              onClick={() => onSample(sample)}
            >
              {sample.format}
            </button>
          ))}
        </div>
        <label className="button quiet open-file">
          <Icon name="file" size={16} />
          Open file
          <input
            type="file"
            multiple
            accept=".csv,.tsv,.txt,.json,.mmd,.mermaid,.md,.dot,.gv,.graphml,.gexf,.xml,text/*,application/json"
            onChange={(event) => {
              onFiles([...(event.target.files ?? [])])
              event.target.value = ''
            }}
          />
        </label>
      </div>

      <Editor
        area={area}
        text={text}
        focusLines={focusLines}
        errorLines={parsed.issues.flatMap(({ line, isDetail }) =>
          line && !isDetail ? [line] : []
        )}
        onText={onText}
        onLine={onLine}
      />

      <div className="reading" aria-live="polite">
        <p>
          <strong>{FORMATS[parsed.format]}</strong> {HINTS[parsed.format]}
        </p>
        {parsed.nodes.length > 0 && parsed.edges.length === 0 && (
          <p>No connections yet. The graph shows only single nodes.</p>
        )}
        <Issues
          issues={parsed.issues.filter(({ isDetail }) => !isDetail)}
          onLine={(line) => goToLine(area.current, line)}
        />
        {details.length > 0 && (
          <details>
            <summary>
              {details.length === 1
                ? 'One part looks different here'
                : `${details.length} parts look different here`}
            </summary>
            <Issues
              issues={details}
              onLine={(line) => goToLine(area.current, line)}
            />
          </details>
        )}
      </div>

      {table && (
        <fieldset className="columns">
          <legend>Columns</legend>
          {(['source', 'target', 'label'] as const).map((name) => (
            <label key={name}>
              {{ source: 'From', target: 'To', label: 'Label' }[name]}
              <select
                value={table[name]}
                onChange={(event) =>
                  onColumns({
                    ...columns,
                    source: table.source,
                    target: table.target,
                    [name]: event.target.value
                  })
                }
              >
                {name === 'label' && <option value="">None</option>}
                {table.names.map((column) => (
                  <option key={column}>{column}</option>
                ))}
              </select>
            </label>
          ))}
        </fieldset>
      )}

      <details
        className="companion"
        onToggle={(event) => setShowList(event.currentTarget.open)}
      >
        <summary>Search nodes and edges</summary>
        {showList && (
          <GraphCompanion
            view={view}
            label="Nodes and edges"
            selectionMode="single"
          />
        )}
      </details>
    </div>
  )
}

function Issues({
  issues,
  onLine
}: {
  issues: readonly Issue[]
  onLine(line: number): void
}) {
  if (issues.length === 0) return null
  return (
    <ul className="issues">
      {issues.map(({ level, message, line }, index) => (
        <li key={index} data-level={level}>
          {line !== undefined && (
            <button type="button" onClick={() => onLine(line)}>
              Line {line}
            </button>
          )}{' '}
          {message}
        </li>
      ))}
    </ul>
  )
}

function Editor({
  area,
  text,
  focusLines,
  errorLines,
  onText,
  onLine
}: {
  area: RefObject<HTMLTextAreaElement>
  text: string
  focusLines: { lines: readonly number[]; scroll: boolean }
  errorLines: readonly number[]
  onText(text: string): void
  onLine(line: number): void
}) {
  const back = useRef<HTMLDivElement>(null)
  const numbers = useMemo(
    () =>
      text
        .split('\n')
        .map((_, index) => index + 1)
        .join('\n'),
    [text]
  )
  const sync = () => {
    if (!area.current || !back.current) return
    back.current.style.setProperty('--scroll', `${-area.current.scrollTop}px`)
  }
  const report = () => {
    const field = area.current!
    if (field.selectionStart === field.selectionEnd)
      onLine(field.value.slice(0, field.selectionStart).split('\n').length)
  }

  useEffect(() => {
    const line = focusLines.lines[0]
    if (!focusLines.scroll || !line || !area.current) return
    const height = lineHeight(area.current)
    const top = (line - 1) * height
    const { scrollTop, clientHeight } = area.current
    if (top < scrollTop + height || top > scrollTop + clientHeight - 2 * height)
      area.current.scrollTop = Math.max(0, top - clientHeight / 3)
  }, [focusLines])

  return (
    <div className="editor">
      <div className="editor-back" ref={back} aria-hidden="true">
        <div className="editor-lines">
          {[...new Set(errorLines)].map((line) => (
            <i
              key={`e${line}`}
              data-kind="error"
              style={{ '--line': line - 1 } as CSSProperties}
            />
          ))}
          {focusLines.lines.map((line) => (
            <i
              key={line}
              data-kind="focus"
              style={{ '--line': line - 1 } as CSSProperties}
            />
          ))}
          <pre>{numbers}</pre>
        </div>
      </div>
      <textarea
        ref={area}
        aria-label="Your data"
        value={text}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        wrap="off"
        placeholder={'Web -> Orders\nOrders -> Database'}
        onChange={(event) => onText(event.target.value)}
        onScroll={sync}
        onClick={report}
        onKeyUp={(event) => {
          if (event.key.startsWith('Arrow')) report()
        }}
      />
    </div>
  )
}

const lineHeight = (area: HTMLTextAreaElement) =>
  parseFloat(getComputedStyle(area).lineHeight)

function goToLine(area: HTMLTextAreaElement | null, line: number): void {
  if (!area) return
  const start = area.value
    .split('\n')
    .slice(0, line - 1)
    .join('\n').length
  const at = line > 1 ? start + 1 : 0
  area.focus()
  area.setSelectionRange(at, at)
  area.scrollTop = Math.max(0, (line - 4) * lineHeight(area))
}
