/** What a step did. Color and icon follow from it. */
export type Kind =
  'prompt' | 'message' | 'read' | 'search' | 'edit' | 'run' | 'agent' | 'other'

/** One line of a change: added, removed or unchanged. */
export type ChangeLine = readonly [sign: '+' | '-' | ' ', text: string]

/** One thing that happened. Times are milliseconds since the run started. */
export interface Step {
  id: string
  kind: Kind
  /** Index in `Run.agents`. */
  agent: number
  /** Steps that started together share this ID. */
  batch: string
  start: number
  end: number
  tool: string
  label: string
  /** What the agent wrote before it acted. */
  note: string
  input: string
  result: string
  failed: boolean
  files: readonly string[]
  change: readonly ChangeLine[]
}

export interface Agent {
  name: string
  /** The step that started this agent. The main agent has none. */
  startedBy: string | null
}

export interface Run {
  title: string
  /** The first agent is the main agent. */
  agents: readonly Agent[]
  /** Sorted by start. */
  steps: readonly Step[]
  /** Tokens the model wrote, if the file says so. */
  outputTokens: number
}

/** A file with every step that read or changed it. */
export interface TouchedFile {
  path: string
  reads: readonly Step[]
  changes: readonly Step[]
}

export function filesOf(run: Run): TouchedFile[] {
  const files = new Map<string, { reads: Step[]; changes: Step[] }>()
  for (const step of run.steps)
    for (const path of step.files) {
      const file = files.get(path) ?? { reads: [], changes: [] }
      files.set(path, file)
      ;(step.kind === 'edit' ? file.changes : file.reads).push(step)
    }
  return [...files]
    .map(([path, file]) => ({ path, ...file }))
    .sort(
      (a, b) =>
        b.changes.length - a.changes.length ||
        b.reads.length - a.reads.length ||
        a.path.localeCompare(b.path)
    )
}

export const isCall = ({ kind }: Step) =>
  kind !== 'prompt' && kind !== 'message'

export const baseName = (path: string) =>
  path.split(/[\\/]/).findLast(Boolean) ?? path

export function duration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`
  const seconds = ms / 1000
  if (seconds < 60)
    return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** `3:07`, or `1:02:03` from an hour on. */
export function clock(ms: number): string {
  const total = Math.floor(ms / 1000)
  const two = (value: number) => String(value).padStart(2, '0')
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  return `${hours ? `${hours}:${two(minutes)}` : minutes}:${two(total % 60)}`
}
