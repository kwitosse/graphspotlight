import { Collector, toValue } from './collector'
import type { Fields, Parsed } from './types'

const ARROW = /<-->|<->|-->|->|=>|→|<--|<-|(?<=\s)(?:---?|—)(?=\s)/
const BOTH_WAYS = new Set(['<->', '<-->', '--', '---', '—'])

/** Whether a line connects two names. */
export const hasArrow = (line: string) => ARROW.test(maskQuotes(line))

/**
 * Reads lines such as `A -> B: label`, `A -- B` and `A: Label, team=web`.
 * Without any arrow, every line is a pair of names, as in many data sets.
 */
export function parseList(text: string): Parsed {
  const out = new Collector('list')
  const lines = text.split(/\r\n?|\n/)
  const isPairs = !lines.some((line) => !isComment(line) && hasArrow(line))
  const pairs = isPairs && looksLikePairs(lines)

  lines.forEach((raw, index) => {
    const line = index + 1
    const content = raw.trim()
    if (!content || isComment(raw)) return
    if (pairs) {
      const [source, target, weight] = content.split(/\s+/)
      return out.edge(source!, target!, {
        directed: false,
        line,
        ...(weight ? { data: { weight: toValue(weight) } } : {})
      })
    }

    const parts = splitArrows(content)
    if (parts.names.length === 1) {
      const { name, rest } = splitDetails(content)
      if (!name) return out.note('This line has no name.', line)
      const { label, data } = readDetails(rest)
      out.node(name, line, label, data)
      return
    }
    // The label belongs to the end of the line and names all its connections.
    const last = splitDetails(parts.names.at(-1)!)
    parts.names[parts.names.length - 1] = last.name
    const { label, data } = readDetails(last.rest)
    const names = parts.names.map(unquote)
    if (names.some((name) => !name))
      return out.note('A name is missing next to the arrow.', line)
    parts.arrows.forEach((arrow, at) => {
      const back = arrow.startsWith('<') && !BOTH_WAYS.has(arrow)
      out.edge(names[at + (back ? 1 : 0)]!, names[at + (back ? 0 : 1)]!, {
        directed: !BOTH_WAYS.has(arrow),
        line,
        data,
        ...(label ? { label } : {})
      })
    })
  })
  return out.finish()
}

export function isComment(line: string): boolean {
  return /^\s*(?:#|\/\/|%%)/.test(line)
}

function looksLikePairs(lines: string[]): boolean {
  const rows = lines.filter((line) => line.trim() && !isComment(line))
  return (
    rows.length > 1 &&
    rows.every((row) => /^\s*[^\s:=]+\s+[^\s:=]+(?:\s+-?[\d.]+)?\s*$/.test(row))
  )
}

/** Hides quoted text from the patterns but keeps every position. */
function maskQuotes(text: string): string {
  return text.replace(/"[^"]*"/g, (quoted) => 'x'.repeat(quoted.length))
}

function splitArrows(text: string): { names: string[]; arrows: string[] } {
  // An arrow in the label after ": " is text, not a connection.
  const masked = maskQuotes(text)
  const names: string[] = []
  const arrows: string[] = []
  let start = 0
  for (const match of masked.matchAll(new RegExp(ARROW, 'g'))) {
    if (/:\s/.test(masked.slice(start, match.index))) break
    names.push(text.slice(start, match.index).trim())
    arrows.push(match[0])
    start = match.index + match[0].length
  }
  names.push(text.slice(start).trim())
  return { names, arrows }
}

function splitDetails(text: string): { name: string; rest: string } {
  const at = maskQuotes(text).search(/:(?:\s|$)/)
  return at < 0
    ? { name: unquote(text), rest: '' }
    : { name: unquote(text.slice(0, at)), rest: text.slice(at + 1).trim() }
}

/** Reads `Label, key=value, other=value`. */
function readDetails(text: string): { label?: string; data: Fields } {
  const data: Fields = {}
  const label: string[] = []
  let start = 0
  const masked = maskQuotes(text) + ','
  for (let at = 0; at < masked.length; at++) {
    if (masked[at] !== ',') continue
    const part = text.slice(start, at).trim()
    start = at + 1
    // Split first: one pattern for both sides takes minutes on a long gap.
    const equals = part.indexOf('=')
    const key = part.slice(0, Math.max(0, equals)).trim()
    const value = part.slice(equals + 1).trim()
    if (value && /^[\p{L}_][\p{L}\p{N}_ -]*$/u.test(key)) {
      setField(
        data,
        key,
        value.startsWith('"') ? unquote(value) : toValue(value)
      )
    } else if (part) label.push(unquote(part))
  }
  return { data, ...(label.length ? { label: label.join(', ') } : {}) }
}

export function setField(data: Fields, key: string, value: Fields[string]) {
  // An own property, also for a column that is called __proto__.
  Object.defineProperty(data, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true
  })
}

function unquote(text: string): string {
  const trimmed = text.trim()
  return trimmed.length > 1 && trimmed.startsWith('"') && trimmed.endsWith('"')
    ? trimmed.slice(1, -1).trim()
    : trimmed
}
