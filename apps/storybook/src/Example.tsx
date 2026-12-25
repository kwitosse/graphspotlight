import { Fragment, type ReactNode } from 'react'
import { Chrome, CopyCode, Source } from './Chrome'
import cards from './showcase/cards?raw'
import look from './showcase/look?raw'

/** Files that several examples share. */
const shared = [
  {
    name: 'cards',
    note: 'Boxes with their text inside, for every example that uses them.',
    source: cards
  },
  {
    name: 'look',
    note: 'The colors all examples share. Replace them with your own theme.',
    source: look
  }
]

/**
 * The frame of every showcase story: one sentence, one graph, one thing to try.
 * The child renders its own toolbar, graph and status line inside the stage.
 */
export function Example({
  title,
  lead,
  hint,
  source,
  guide,
  children
}: {
  /** The same text as the story name. */
  title: string
  /** What the reader gets out of it, in one sentence. */
  lead: ReactNode
  /** The single action to try first. */
  hint?: ReactNode
  source: string
  guide?: string
  children: ReactNode
}) {
  return (
    <Chrome>
      <header className="example-heading">
        <h1>{title}</h1>
        <p>{lead}</p>
      </header>
      <section className="example-stage" aria-label="Example">
        {children}
      </section>
      <footer className="example-footer">
        {hint && (
          <p className="example-hint">
            <strong>Try it</strong> {hint}
          </p>
        )}
        {guide && (
          <a href={guide} target="_top">
            Read the guide
          </a>
        )}
      </footer>
      <Source source={source} label="Show code">
        {shared
          .filter(({ name }) => source.includes(`'./${name}'`))
          .map(({ name, note, source }) => (
            <Fragment key={name}>
              <h3>{name}.ts</h3>
              <p className="muted">{note}</p>
              <CopyCode source={source} />
              <pre tabIndex={0}>
                <code>{source}</code>
              </pre>
            </Fragment>
          ))}
      </Source>
    </Chrome>
  )
}

/** Two to four alternatives side by side. Use a select only for longer lists. */
export function Choice<Value extends string | number>({
  label,
  options,
  value,
  onChange
}: {
  label: string
  options: readonly { value: Value; label: string }[]
  value: Value
  onChange: (value: Value) => void
}) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={label}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
