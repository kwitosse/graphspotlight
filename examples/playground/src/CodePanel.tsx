import { useMemo, useState } from 'react'
import {
  FRAMEWORKS,
  generateCode,
  installCommand,
  isInline,
  type Framework
} from './code'
import { downloadText, useCopy } from './hooks'
import type { Graph, Presentation } from './presentation'

export function CodePanel({
  graph,
  view,
  title
}: {
  graph: Graph
  view: Presentation
  title: string
}) {
  const [framework, setFramework] = useState<Framework>('react')
  const code = useMemo(
    () => generateCode(framework, graph, view, title),
    [framework, graph, view, title]
  )
  const { file } = FRAMEWORKS.find(({ id }) => id === framework)!
  return (
    <div className="code-panel">
      <fieldset className="tabs">
        <legend className="sr-only">Framework</legend>
        {FRAMEWORKS.map(({ id, label }) => (
          <label key={id}>
            <input
              type="radio"
              name="framework"
              checked={framework === id}
              onChange={() => setFramework(id)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <Snippet title="Install" code={installCommand(framework)} />
      {!isInline(graph) && (
        <p className="with-file">
          Your graph is large, so the code reads it from a file next to it.
          <button
            type="button"
            className="button"
            onClick={() =>
              downloadText('graph.json', JSON.stringify(graph, null, 1))
            }
          >
            Download graph.json
          </button>
        </p>
      )}
      <Snippet title={file} code={code} primary />
    </div>
  )
}

function Snippet({
  title,
  code,
  primary = false
}: {
  title: string
  code: string
  primary?: boolean
}) {
  const [state, copy] = useCopy()
  return (
    <section className="snippet">
      <header>
        <h2>{title}</h2>
        <button
          type="button"
          className={`button${primary ? ' primary' : ''}`}
          aria-label={`Copy ${title === 'Install' ? 'install command' : title}`}
          onClick={() => copy(code)}
        >
          {state === 'done'
            ? 'Copied'
            : state === 'failed'
              ? 'Select and copy'
              : 'Copy'}
        </button>
      </header>
      <pre tabIndex={0}>
        <code>{code}</code>
      </pre>
    </section>
  )
}
