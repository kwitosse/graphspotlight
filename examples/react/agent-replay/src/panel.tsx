import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { Icon, iconPaths } from './icon'
import {
  clock,
  duration,
  filesOf,
  isCall,
  type Run,
  type Step,
  type TouchedFile
} from './run'

const LIST = 60

export function Overview({
  run,
  about,
  shown,
  isOver,
  onStep,
  onFile
}: {
  run: Run
  about: ReactNode
  shown: number
  isOver(step: Step): boolean
  onStep(step: Step): void
  onFile(path: string): void
}) {
  const [allFiles, setAllFiles] = useState(false)
  const now = useMemo(() => run.steps.slice(0, shown), [run, shown])
  const files = useMemo(() => filesOf({ ...run, steps: now }), [run, now])
  const calls = now.filter(isCall).length
  const agents = new Set(now.map(({ agent }) => agent)).size
  const failed = now.filter((step) => step.failed && isOver(step)).length
  const current = now.at(-1)
  return (
    <>
      <h2>{run.title}</h2>
      <p className="hint">{about}</p>
      <dl className="totals">
        <Total name={calls === 1 ? 'action' : 'actions'} value={calls} />
        <Total
          name={files.length === 1 ? 'file' : 'files'}
          value={files.length}
        />
        {run.agents.length > 1 && (
          <Total name={agents === 1 ? 'agent' : 'agents'} value={agents} />
        )}
        {run.steps.some((step) => step.failed) && (
          <Total name="failed" value={failed} />
        )}
      </dl>
      {current && (
        <section>
          <h3>{shown === run.steps.length ? 'Last step' : 'Now'}</h3>
          <StepHeading run={run} step={current} running={!isOver(current)} />
          <p className="says">
            {current.note || current.input || current.label}
          </p>
          <button
            type="button"
            className="more"
            onClick={() => onStep(current)}
          >
            Show details
          </button>
        </section>
      )}
      {files.length > 0 && (
        <section>
          <h3>Files</h3>
          <ul>
            {files.slice(0, allFiles ? undefined : 8).map((file) => (
              <li key={file.path}>
                <button
                  type="button"
                  className="row"
                  onClick={() => onFile(file.path)}
                >
                  <i
                    className="mark"
                    data-tone={file.changes.length > 0 ? 'edit' : 'read'}
                  >
                    <Icon name="file" />
                  </i>
                  <span className="name">{file.path}</span>
                  <span className="count">{countTouches(file)}</span>
                </button>
              </li>
            ))}
          </ul>
          {files.length > 8 && (
            <button
              type="button"
              className="more"
              onClick={() => setAllFiles(!allFiles)}
            >
              {allFiles ? 'Show fewer' : `Show all ${files.length} files`}
            </button>
          )}
        </section>
      )}
      <section>
        <h3>Steps</h3>
        <StepList run={run} steps={run.steps} shown={shown} onStep={onStep} />
      </section>
    </>
  )
}

/** The whole run as a list. It holds the same facts as the graph. */
function StepList({
  run,
  steps,
  shown = Infinity,
  onStep
}: {
  run: Run
  steps: readonly Step[]
  shown?: number
  onStep(step: Step): void
}) {
  // Long lists show a part around the current step.
  const [extra, setExtra] = useState(0)
  const current = Math.min(shown, steps.length) - 1
  const page = Math.floor(Math.max(0, current) / LIST) * LIST
  const from = Math.max(0, page - extra)
  const until = Math.min(steps.length, page + LIST + extra)
  const more = (count: number, name: string) =>
    count > 0 && (
      <button
        type="button"
        className="more"
        onClick={() => setExtra(extra + LIST)}
      >
        {count} {name} {count === 1 ? 'step' : 'steps'}
      </button>
    )
  return (
    <>
      {more(from, 'earlier')}
      <ol start={from + 1}>
        {steps.slice(from, until).map((step, index) => (
          <li key={step.id}>
            <button
              type="button"
              className="row"
              data-later={from + index >= shown || undefined}
              aria-current={
                shown !== Infinity && from + index === current
                  ? 'step'
                  : undefined
              }
              onClick={() => onStep(step)}
            >
              <Mark step={step} />
              <span className="name">
                <span className="sr-only">{verbs[step.kind]} </span>
                {step.label}
                {step.agent > 0 && (
                  <small> {run.agents[step.agent]!.name}</small>
                )}
              </span>
              <span className="count">
                {step.failed && <b>failed </b>}
                {clock(step.start)}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {more(steps.length - until, 'later')}
    </>
  )
}

export function StepDetails({
  run,
  step,
  onStep,
  onFile,
  onBack
}: {
  run: Run
  step: Step
  onStep(step: Step): void
  onFile(path: string): void
  onBack(): void
}) {
  const index = run.steps.indexOf(step)
  const own = run.agents.findIndex(({ startedBy }) => startedBy === step.id)
  const showsInput =
    step.input &&
    step.kind !== 'read' &&
    !(step.files.length && step.tool !== 'Bash')
  return (
    <>
      <div className="walk">
        <Back onBack={onBack} />
        <WalkButton
          name="back"
          label="Step before"
          step={run.steps[index - 1]}
          onStep={onStep}
        />
        <WalkButton
          name="next"
          label="Step after"
          step={run.steps[index + 1]}
          onStep={onStep}
        />
      </div>
      <h2 className="step-title">
        {step.kind === 'prompt' || step.kind === 'message'
          ? verbs[step.kind]
          : step.label}
      </h2>
      <StepHeading run={run} step={step} />
      {step.note && <p className="says">{step.note}</p>}
      {step.files.length > 0 && (
        <p className="links">
          {step.files.map((path) => (
            <button key={path} type="button" onClick={() => onFile(path)}>
              {path}
            </button>
          ))}
        </p>
      )}
      {step.kind === 'prompt' ? (
        <p className="says">{step.input}</p>
      ) : (
        showsInput && (
          <Block
            name={
              step.kind === 'agent'
                ? 'Task'
                : step.kind === 'run' || step.tool === 'Bash'
                  ? 'Command'
                  : 'Input'
            }
            text={step.input}
            prose={step.kind === 'agent'}
          />
        )
      )}
      {step.change.length > 0 && (
        <section>
          <h3>Change</h3>
          <pre className="change" role="group" tabIndex={0} aria-label="Change">
            {step.change.map(([sign, text], line) => (
              <Fragment key={line}>
                <span
                  data-sign={
                    sign === '+'
                      ? 'added'
                      : sign === '-'
                        ? 'removed'
                        : undefined
                  }
                >
                  {sign} {text}
                </span>
                {'\n'}
              </Fragment>
            ))}
          </pre>
        </section>
      )}
      {step.kind === 'message' ? (
        <p className="says">{step.result}</p>
      ) : (
        step.result &&
        (step.change.length === 0 || step.failed) && (
          <Block
            name={step.kind === 'agent' ? 'Report' : 'Result'}
            text={step.result}
            prose={step.kind === 'agent'}
          />
        )
      )}
      {own > 0 && (
        <section>
          <h3>Its steps</h3>
          <StepList
            run={run}
            steps={run.steps.filter(({ agent }) => agent === own)}
            onStep={onStep}
          />
        </section>
      )}
    </>
  )
}

export function FileDetails({
  run,
  file,
  onStep,
  onBack
}: {
  run: Run
  file: TouchedFile
  onStep(step: Step): void
  onBack(): void
}) {
  return (
    <>
      <Back onBack={onBack} />
      <h2>{file.path}</h2>
      <p className="hint">{countTouches(file)}</p>
      <section>
        <h3>Steps with this file</h3>
        <StepList
          run={run}
          steps={run.steps.filter(({ files }) => files.includes(file.path))}
          onStep={onStep}
        />
      </section>
    </>
  )
}

function StepHeading({
  run,
  step,
  running = false
}: {
  run: Run
  step: Step
  running?: boolean
}) {
  const time = step.end - step.start
  return (
    <p className="heading">
      <Mark step={running ? { ...step, failed: false } : step} />
      <span>
        {verbs[step.kind]}
        {isCall(step) && ` with ${step.tool || 'a tool'}`}
        {run.agents.length > 1 &&
          step.kind !== 'prompt' &&
          `, ${run.agents[step.agent]!.name}`}
        {running
          ? ', running'
          : isCall(step) && time > 0 && `, ${duration(time)}`}
        {step.failed && !running && <b> Failed</b>}
      </span>
    </p>
  )
}

const verbs: Record<Step['kind'], string> = {
  prompt: 'Task',
  message: 'Answer',
  read: 'Read',
  search: 'Search',
  edit: 'Change',
  run: 'Command',
  agent: 'Subagent',
  other: 'Tool'
}
export const legend = [
  ['read', 'Read'],
  ['search', 'Search'],
  ['edit', 'Change'],
  ['run', 'Command'],
  ['agent', 'Subagent'],
  ['failed', 'Failed']
] as const

export function Mark({ step }: { step: Pick<Step, 'kind' | 'failed'> }) {
  return (
    <i className="mark" data-tone={step.failed ? 'failed' : step.kind}>
      <Icon name={step.kind satisfies keyof typeof iconPaths} />
    </i>
  )
}

function Block({
  name,
  text,
  prose = false
}: {
  name: string
  text: string
  prose?: boolean
}) {
  return (
    <section>
      <h3>{name}</h3>
      {prose ? (
        <p className="says">{text}</p>
      ) : (
        <pre role="group" tabIndex={0} aria-label={name}>
          {text}
        </pre>
      )}
    </section>
  )
}

function Back({ onBack }: { onBack(): void }) {
  return (
    <button type="button" className="back" onClick={onBack}>
      <Icon name="back" />
      Overview
    </button>
  )
}
function WalkButton({
  name,
  label,
  step,
  onStep
}: {
  name: 'back' | 'next'
  label: string
  step: Step | undefined
  onStep(step: Step): void
}) {
  return (
    <button
      type="button"
      className="button quiet icon"
      aria-label={label}
      title={label}
      disabled={!step}
      onClick={() => step && onStep(step)}
    >
      <Icon name={name} />
    </button>
  )
}

function Total({ name, value }: { name: string; value: number }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value.toLocaleString('en')}</dd>
    </div>
  )
}

function countTouches({ reads, changes }: TouchedFile): string {
  return [
    changes.length > 0 && `changed ${times(changes.length)}`,
    reads.length > 0 && `read ${times(reads.length)}`
  ]
    .filter(Boolean)
    .join(', ')
}
const times = (count: number) => (count === 1 ? 'once' : `${count} times`)
