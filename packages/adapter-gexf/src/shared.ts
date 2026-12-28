import type { GexfIssue, GexfOptions, GexfScalar, GexfType } from './types.js'
import { GraphError } from '@graphspotlight/core'
import { SaxError } from '@federicocarboni/saxe'
export const GEXF_NS = 'http://gexf.net/1.3'
/** Element namespaces read as GEXF, from 1.1 to 1.3. Export always writes GEXF_NS. */
export const isGexfNamespace = (uri: string): boolean =>
  !uri || /^http:\/\/(?:www\.)?gexf\.net\/1\.[123](?:draft)?$/.test(uri)
/** The visualization module that belongs to one of those namespaces. */
export const isVizNamespace = (uri: string): boolean =>
  uri.length > 4 && uri.endsWith('/viz') && isGexfNamespace(uri.slice(0, -4))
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
  maxAttributes: [16, 64],
  maxIssues: [100, 1000]
} as const
export type Options = Required<GexfOptions>
export class Failure extends Error {
  constructor(readonly issue: GexfIssue) {
    super(issue.message)
  }
}
export function fail(
  code: GexfIssue['code'],
  message: string,
  context: Partial<GexfIssue> = {}
): never {
  throw new Failure(
    Object.freeze({ code, message, severity: 'error', ...context })
  )
}
/** Name the item or key a failure belongs to, unless it already names one. */
export function within<T>(context: Partial<GexfIssue>, work: () => T): T {
  try {
    return work()
  } catch (error) {
    if (!(error instanceof Failure)) throw error
    throw new Failure(Object.freeze({ ...context, ...error.issue }))
  }
}
export function options(input: GexfOptions = {}): Options {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(input))
  )
    fail('GEXF_OPTIONS', 'Options must be an object.')
  for (const name of Reflect.ownKeys(input)) {
    if (typeof name !== 'string' || !Object.hasOwn(limits, name))
      fail(
        'GEXF_OPTIONS',
        `Unknown option ${JSON.stringify(String(name))}. Allowed: ${Object.keys(limits).join(', ')}.`
      )
    if (!Object.hasOwn(Object.getOwnPropertyDescriptor(input, name)!, 'value'))
      fail('GEXF_OPTIONS', 'Options require own data properties.')
  }
  const out = {} as Record<keyof Options, number>
  for (const name of Object.keys(limits) as (keyof Options)[]) {
    const own = Object.getOwnPropertyDescriptor(input, name)?.value
    const n = own === undefined ? limits[name][0] : own
    if (!Number.isSafeInteger(n) || n < 1 || n > limits[name][1])
      fail(
        'GEXF_OPTIONS',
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
export function identifier(value: unknown, opt: Options): string {
  if (typeof value !== 'string' || value.length > opt.maxIdCharacters)
    fail('GEXF_ID', 'IDs must be bounded strings.')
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
    { issue: Partial<GexfIssue>; owner?: Owner; count: number }
  >()
  private truncated = false
  constructor(private readonly limit: number) {}

  add(
    code: GexfIssue['code'],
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
  report(issues: GexfIssue[]): boolean {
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
  type: GexfType,
  opt: Options
): GexfScalar {
  if (text.length > opt.maxValueCharacters)
    fail('GEXF_LIMIT', 'Scalar text limit exceeded.')
  bytes(text)
  if (type === 'string') return text
  const value = text.trim()
  if (type === 'boolean') {
    if (value === 'true' || value === '1') return true
    if (value === 'false' || value === '0') return false
    fail('GEXF_VALUE', 'Invalid boolean scalar.')
  }
  if (type === 'integer' || type === 'long') {
    if (!/^[+-]?\d+$/.test(value)) fail('GEXF_VALUE', 'Invalid integer scalar.')
    const magnitude = value.replace(/^[+-]?0*/, '') || '0'
    const canonical =
      (value.startsWith('-') && magnitude !== '0' ? '-' : '') + magnitude
    if (type === 'integer') return canonical
    if (magnitude.length > 19) fail('GEXF_VALUE', 'Long outside int64 range.')
    const integer = BigInt(canonical)
    if (integer < -9223372036854775808n || integer > 9223372036854775807n)
      fail('GEXF_VALUE', 'Long outside int64 range.')
    return canonical
  }
  if (type !== 'float' && type !== 'double')
    fail('GEXF_UNSUPPORTED', 'Unsupported scalar type.')
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value))
    fail('GEXF_VALUE', 'Invalid finite decimal/exponent scalar.')
  const number = type === 'float' ? Math.fround(Number(value)) : Number(value)
  if (!Number.isFinite(number))
    fail('GEXF_VALUE', 'Nonfinite scalar values are unsupported.')
  return number
}
/** Spellings of NaN and infinity in Java, Python and C. */
export const nonfinite = (text: string): boolean =>
  /^[+-]?(?:nan|inf|infinity)$/i.test(text.trim())
export function scalar(
  value: unknown,
  type: GexfType,
  opt: Options
): GexfScalar {
  if ((type === 'long' || type === 'integer') && typeof value !== 'string')
    fail(
      'GEXF_VALUE',
      'GEXF integer/long values require exact decimal strings.'
    )
  if (
    (type === 'string' && typeof value !== 'string') ||
    (type === 'boolean' && typeof value !== 'boolean') ||
    (['float', 'double'].includes(type) && typeof value !== 'number')
  )
    fail('GEXF_VALUE', 'Value does not match its declared scalar type.')
  return valueText(
    typeof value === 'number' && Object.is(value, -0) ? '-0' : String(value),
    type,
    opt
  )
}
export const numberText = (value: GexfScalar): string =>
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
export function failure(error: unknown, issues: GexfIssue[], max: number) {
  const extra: GexfIssue[] =
    error instanceof GraphError
      ? error.issues.slice(0, max).map((issue) =>
          Object.freeze({
            code: issue.code.includes('DUPLICATE')
              ? 'GEXF_ID'
              : issue.code === 'UNKNOWN_NODE_ID' ||
                  issue.code === 'MISSING_EDGE_SOURCE' ||
                  issue.code === 'MISSING_EDGE_TARGET'
                ? 'GEXF_REFERENCE'
                : 'GEXF_STRUCTURE',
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
                      ? ('GEXF_LIMIT' as const)
                      : error.name === 'ProhibitedDoctypeDecl'
                        ? ('GEXF_UNSUPPORTED' as const)
                        : ('XML_SYNTAX' as const)
                    : ('GEXF_STRUCTURE' as const),
                message:
                  error instanceof Error
                    ? error.message
                    : 'Invalid XML or GEXF.',
                severity: 'error' as const
              })
        ]
  // Reserve at least one slot for the terminal error, even when informational
  // schema hints already filled the retained issue budget.
  const prefix = issues.slice(0, Math.max(0, max - extra.length)),
    retained = [...prefix, ...extra].slice(0, max)
  let textTruncated = false
  const all = retained.map((issue) => {
    const message = issue.message.slice(0, 1024),
      itemId = issue.itemId?.slice(0, 4096),
      keyId = issue.keyId?.slice(0, 4096)
    if (
      message !== issue.message ||
      itemId !== issue.itemId ||
      keyId !== issue.keyId
    )
      textTruncated = true
    return Object.freeze({
      ...issue,
      message,
      ...(itemId === undefined ? {} : { itemId }),
      ...(keyId === undefined ? {} : { keyId })
    })
  })
  return Object.freeze({
    ok: false as const,
    issues: Object.freeze(all),
    issuesTruncated:
      textTruncated ||
      issues.length +
        (error instanceof GraphError ? error.issues.length : extra.length) >
        max
  })
}
