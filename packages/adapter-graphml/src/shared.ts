import type {
  GraphMlIssue,
  GraphMlOptions,
  GraphMlScalar,
  GraphMlType
} from './types.js'
import { GraphError } from '@graphspotlight/core'
import { SaxError } from '@federicocarboni/saxe'
export const GRAPHML_NS = 'http://graphml.graphdrawing.org/xmlns'
/** Element namespaces read as GraphML. Export always writes the first one. */
export const GRAPHML_NAMESPACES: readonly string[] = [
  GRAPHML_NS,
  'http://graphml.graphdrawing.org/xmlns/graphml',
  ''
]
export const XMLNS_NS = 'http://www.w3.org/2000/xmlns/'
export const XSI_NS = 'http://www.w3.org/2001/XMLSchema-instance'
export const XML_NS = 'http://www.w3.org/XML/1998/namespace'
const limits = {
  maxBytes: [2097152, 8388608],
  maxElements: [100000, 250000],
  maxDepth: [8, 16],
  maxNodes: [10000, 20000],
  maxEdges: [20000, 50000],
  maxKeys: [128, 512],
  maxDataEntries: [100000, 250000],
  maxTextCharacters: [1048576, 4194304],
  maxValueCharacters: [32768, 131072],
  maxIdCharacters: [1024, 4096],
  // yEd writes up to 23 attributes on one label.
  maxAttributes: [32, 64],
  maxIssues: [100, 1000]
} as const
export type Options = Required<GraphMlOptions>
export class Failure extends Error {
  constructor(readonly issue: GraphMlIssue) {
    super(issue.message)
  }
}
export function fail(
  code: GraphMlIssue['code'],
  message: string,
  context: Partial<GraphMlIssue> = {}
): never {
  throw new Failure(
    Object.freeze({ code, message, severity: 'error', ...context })
  )
}
/** Name the item or key a failure belongs to, unless it already names one. */
export function within<T>(context: Partial<GraphMlIssue>, work: () => T): T {
  try {
    return work()
  } catch (error) {
    if (!(error instanceof Failure)) throw error
    throw new Failure(Object.freeze({ ...context, ...error.issue }))
  }
}
export function options(input: GraphMlOptions = {}): Options {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    fail('GRAPHML_OPTIONS', 'Options must be an object.')
  for (const name of Object.keys(input))
    if (!(name in limits))
      fail(
        'GRAPHML_OPTIONS',
        `Unknown option ${JSON.stringify(name)}. Allowed: ${Object.keys(limits).join(', ')}.`
      )
  const out = {} as Record<keyof Options, number>
  for (const name of Object.keys(limits) as (keyof Options)[]) {
    const n = input[name] === undefined ? limits[name][0] : input[name]
    if (!Number.isSafeInteger(n) || n < 1 || n > limits[name][1])
      fail(
        'GRAPHML_OPTIONS',
        `${name} must be a positive integer at most ${limits[name][1]}.`
      )
    out[name] = n
  }
  return Object.freeze(out)
}
/** XML 1.0 fifth edition character production, also used on decoded references. */
export function bytes(text: string): number {
  let size = 0
  for (const char of text) {
    const n = char.codePointAt(0)!
    if (!(
      n === 9 ||
      n === 10 ||
      n === 13 ||
      (n >= 32 && n <= 0xd7ff) ||
      (n >= 0xe000 && n <= 0xfffd) ||
      (n >= 0x10000 && n <= 0x10ffff)
    ))
      fail('XML_SYNTAX', 'Invalid XML 1.0 character.')
    size += n <= 127 ? 1 : n <= 2047 ? 2 : n <= 65535 ? 3 : 4
  }
  return size
}
/** W3C NameChar production; NMTOKEN permits NameChar in its first position too. */
function nameChar(n: number): boolean {
  return (
    n === 58 ||
    n === 95 ||
    n === 45 ||
    n === 46 ||
    n === 183 ||
    (n >= 48 && n <= 57) ||
    (n >= 65 && n <= 90) ||
    (n >= 97 && n <= 122) ||
    (n >= 0xc0 && n <= 0xd6) ||
    (n >= 0xd8 && n <= 0xf6) ||
    (n >= 0xf8 && n <= 0x2ff) ||
    (n >= 0x300 && n <= 0x37d) ||
    (n >= 0x37f && n <= 0x1fff) ||
    (n >= 0x200c && n <= 0x200d) ||
    (n >= 0x203f && n <= 0x2040) ||
    (n >= 0x2070 && n <= 0x218f) ||
    (n >= 0x2c00 && n <= 0x2fef) ||
    (n >= 0x3001 && n <= 0xd7ff) ||
    (n >= 0xf900 && n <= 0xfdcf) ||
    (n >= 0xfdf0 && n <= 0xfffd) ||
    (n >= 0x10000 && n <= 0xeffff)
  )
}
/** Whether an ID is a legal XML NMTOKEN, as the GraphML schema asks for. */
export function isNameToken(value: string): boolean {
  for (const char of value) if (!nameChar(char.codePointAt(0)!)) return false
  return true
}
/** NetworkX and others write any text as an ID, so spaces are kept, not rejected. */
export function identifier(value: unknown, opt: Options): string {
  if (
    typeof value !== 'string' ||
    !value.length ||
    value.length > opt.maxIdCharacters
  )
    fail('GRAPHML_ID', 'GraphML IDs must be bounded nonempty strings.')
  bytes(value)
  return value
}
/** The item a notice is about. Its ID may be assigned after the notice. */
export interface Owner {
  readonly id?: unknown
}
/** One entry per kind of skipped or changed content: first place and count. */
export class Notices {
  private readonly found = new Map<
    string,
    { issue: Partial<GraphMlIssue>; owner?: Owner; count: number }
  >()
  private truncated = false
  constructor(private readonly limit: number) {}

  add(
    code: GraphMlIssue['code'],
    message: string,
    owner?: Owner,
    keyId?: string
  ): void {
    const kind = `${message}\0${keyId ?? ''}`,
      known = this.found.get(kind)
    if (known) known.count++
    else if (this.found.size >= this.limit) this.truncated = true
    else
      this.found.set(kind, {
        issue: { code, message, ...(keyId === undefined ? {} : { keyId }) },
        owner,
        count: 1
      })
  }

  /** Append to the issues reported so far, within the shared budget. */
  report(issues: GraphMlIssue[]): boolean {
    for (const { issue, owner, count } of this.found.values()) {
      if (issues.length >= this.limit) return true
      issues.push(
        Object.freeze({
          code: issue.code!,
          message:
            count === 1
              ? issue.message!
              : `${issue.message} ${count} places, the first is named here.`,
          severity: 'info' as const,
          ...(owner?.id === undefined ? {} : { itemId: String(owner.id) }),
          ...(issue.keyId === undefined ? {} : { keyId: issue.keyId })
        })
      )
    }
    return this.truncated
  }
}
export function valueText(
  text: string,
  type: GraphMlType,
  opt: Options
): GraphMlScalar {
  if (text.length > opt.maxValueCharacters)
    fail('GRAPHML_LIMIT', 'Scalar text limit exceeded.')
  bytes(text)
  if (type === 'string') return text
  const value = text.trim()
  if (type === 'boolean') {
    // NetworkX writes Python's spelling.
    if (value === 'true' || value === '1' || value === 'True') return true
    if (value === 'false' || value === '0' || value === 'False') return false
    fail('GRAPHML_VALUE', 'Invalid boolean scalar.')
  }
  if (type === 'int' || type === 'long') {
    if (!/^[+-]?\d+$/.test(value))
      fail('GRAPHML_VALUE', 'Invalid integer scalar.')
    // Bound lexical work before BigInt conversion; leading zeros remain legal.
    const magnitude = value.replace(/^[+-]?0*/, '')
    if (magnitude.length > (type === 'int' ? 10 : 19))
      fail('GRAPHML_VALUE', 'Integer outside declared range.')
    const integer = BigInt(
      (value.startsWith('-') ? '-' : '') + (magnitude || '0')
    )
    const lower = type === 'int' ? -2147483648n : -9223372036854775808n,
      upper = type === 'int' ? 2147483647n : 9223372036854775807n
    if (integer < lower || integer > upper)
      fail('GRAPHML_VALUE', 'Integer outside declared range.')
    return type === 'long' ? integer.toString() : Number(integer)
  }
  if (type !== 'float' && type !== 'double')
    fail('GRAPHML_UNSUPPORTED', 'Unsupported scalar type.')
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value))
    fail('GRAPHML_VALUE', 'Invalid finite decimal/exponent scalar.')
  const number = type === 'float' ? Math.fround(Number(value)) : Number(value)
  if (!Number.isFinite(number))
    fail('GRAPHML_VALUE', 'Nonfinite scalar values are unsupported.')
  return number
}
/** Spellings of NaN and infinity in Java, Python and C. */
export const nonfinite = (text: string): boolean =>
  /^[+-]?(?:nan|inf|infinity)$/i.test(text.trim())
export function scalar(
  value: unknown,
  type: GraphMlType,
  opt: Options
): GraphMlScalar {
  if (type === 'long' && typeof value !== 'string')
    fail('GRAPHML_VALUE', 'GraphML long values require exact decimal strings.')
  if (
    (type === 'string' && typeof value !== 'string') ||
    (type === 'boolean' && typeof value !== 'boolean') ||
    (['int', 'float', 'double'].includes(type) && typeof value !== 'number')
  )
    fail('GRAPHML_VALUE', 'Value does not match its declared scalar type.')
  return valueText(
    typeof value === 'number' && Object.is(value, -0) ? '-0' : String(value),
    type,
    opt
  )
}
export const numberText = (value: GraphMlScalar): string =>
  typeof value === 'number' && Object.is(value, -0) ? '-0' : String(value)
export function escaped(value: string): string {
  return value.replace(
    /[&<>"\r\n\t]/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        '\r': '&#13;',
        '\n': '&#10;',
        '\t': '&#9;'
      })[char]!
  )
}
export function failure(error: unknown, issues: GraphMlIssue[], max: number) {
  const extra: GraphMlIssue[] =
    error instanceof GraphError
      ? error.issues.slice(0, max).map((issue) =>
          Object.freeze({
            code: issue.code.includes('DUPLICATE')
              ? 'GRAPHML_ID'
              : issue.code === 'UNKNOWN_NODE_ID' ||
                  issue.code === 'MISSING_EDGE_SOURCE' ||
                  issue.code === 'MISSING_EDGE_TARGET'
                ? 'GRAPHML_REFERENCE'
                : 'GRAPHML_STRUCTURE',
            message: issue.message,
            severity: 'error',
            ...(issue.itemId === undefined
              ? {}
              : { itemId: String(issue.itemId) })
          })
        )
      : [
          error instanceof Failure
            ? error.issue
            : Object.freeze({
                code:
                  error instanceof SaxError
                    ? error.name === 'LimitExceeded'
                      ? ('GRAPHML_LIMIT' as const)
                      : error.name === 'ProhibitedDoctypeDecl'
                        ? ('GRAPHML_UNSUPPORTED' as const)
                        : ('XML_SYNTAX' as const)
                    : ('GRAPHML_STRUCTURE' as const),
                message:
                  error instanceof Error
                    ? error.message
                    : 'Invalid XML or GraphML.',
                severity: 'error' as const
              })
        ]
  // Reserve at least one slot for the terminal error, even when informational
  // schema hints already filled the retained issue budget.
  const prefix = issues.slice(0, Math.max(0, max - extra.length)),
    all = [...prefix, ...extra].slice(0, max)
  return Object.freeze({
    ok: false as const,
    issues: Object.freeze(all),
    issuesTruncated:
      issues.length +
        (error instanceof GraphError ? error.issues.length : extra.length) >
      max
  })
}
