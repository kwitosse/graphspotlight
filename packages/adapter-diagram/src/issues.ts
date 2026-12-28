import type {
  DiagramFailure,
  DiagramIssue,
  DiagramIssueCode,
  MermaidOptions
} from './types.js'

export type Settings = Required<MermaidOptions>

export interface Place {
  readonly line?: number
  readonly column?: number
}

/** Stops reading. The message goes to the caller, so it names the cause. */
export class DiagramError extends Error {
  constructor(
    readonly code: DiagramIssueCode,
    message: string,
    readonly place: Place = {}
  ) {
    super(message)
  }
}

export class Issues {
  private readonly list: DiagramIssue[] = []
  private readonly known = new Map<string, number>()
  private truncated = false

  constructor(private readonly limit: number) {}

  /** Repeated messages become one issue with a count. */
  info(
    code: DiagramIssueCode,
    message: string,
    line?: number,
    times = 1
  ): void {
    if (!times) return
    const at = this.known.get(message)
    if (at !== undefined) {
      const issue = this.list[at]!
      this.list[at] = { ...issue, count: (issue.count ?? 1) + times }
      return
    }
    if (this.list.length >= this.limit) {
      this.truncated = true
      return
    }
    this.known.set(message, this.list.length)
    this.list.push({
      code,
      message,
      severity: 'info',
      ...(line === undefined ? {} : { line }),
      ...(times > 1 ? { count: times } : {})
    })
  }

  result(): {
    issues: readonly DiagramIssue[]
    issuesTruncated: boolean
  } {
    return {
      issues: Object.freeze(this.list.map((issue) => Object.freeze(issue))),
      issuesTruncated: this.truncated
    }
  }
}

export function failure(errors: readonly DiagramError[]): DiagramFailure {
  return Object.freeze({
    ok: false,
    issues: Object.freeze(
      errors.map(({ code, message, place }) =>
        Object.freeze({ code, message, severity: 'error' as const, ...place })
      )
    ),
    issuesTruncated: false
  })
}

/** Deepest nesting of subgraphs. */
export const MAX_DEPTH = 200

const defaults: Settings = {
  maxCharacters: 10_000_000,
  maxNodes: 100_000,
  maxEdges: 200_000,
  maxIssues: 100,
  skipInvalidStatements: false
}

/** Checks the options and the length of the text before any reading. */
export function prepare(text: string, input: MermaidOptions = {}): Settings {
  if (typeof text !== 'string')
    throw new DiagramError('DIAGRAM_OPTIONS', 'The diagram must be a string.')
  if (input === null || typeof input !== 'object' || Array.isArray(input))
    throw new DiagramError('DIAGRAM_OPTIONS', 'Options must be an object.')
  const settings = { ...defaults }
  for (const [name, value] of Object.entries(input)) {
    if (!Object.hasOwn(defaults, name))
      throw new DiagramError(
        'DIAGRAM_OPTIONS',
        `Unknown option ${JSON.stringify(name)}. Allowed: ${Object.keys(defaults).join(', ')}.`
      )
    if (value === undefined) continue
    if (
      name === 'skipInvalidStatements'
        ? typeof value !== 'boolean'
        : !Number.isSafeInteger(value) || (value as number) < 1
    )
      throw new DiagramError(
        'DIAGRAM_OPTIONS',
        name === 'skipInvalidStatements'
          ? `${name} must be true or false.`
          : `${name} must be a positive integer.`
      )
    Object.assign(settings, { [name]: value })
  }
  if (text.length > settings.maxCharacters)
    throw new DiagramError(
      'DIAGRAM_LIMIT',
      `The text is longer than ${settings.maxCharacters} characters.`
    )
  return settings
}

/** Finds lines and columns for offsets in a text. */
export class Lines {
  private readonly starts: number[] = [0]

  constructor(text: string) {
    for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1))
      this.starts.push(at + 1)
  }

  at(offset: number): { line: number; column: number } {
    let low = 0
    let high = this.starts.length - 1
    while (low < high) {
      const middle = (low + high + 1) >> 1
      if (this.starts[middle]! <= offset) low = middle
      else high = middle - 1
    }
    return { line: low + 1, column: offset - this.starts[low]! + 1 }
  }
}
