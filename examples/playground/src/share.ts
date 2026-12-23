import { LIMITS, type ColumnChoice } from './parse'
import { readSettings, type Settings } from './settings'

export interface Draft {
  title: string
  text: string
  columns: ColumnChoice
  settings: Settings
}

/** Longer links are cut by some chat and mail apps. */
export const LONG_LINK = 8_000
export const MAX_LINK = 64_000

const KEY = 'graph='

/**
 * Packs the whole draft into the part of the address after `#`. Browsers do
 * not send that part to the server.
 */
export async function createShareHash(draft: Draft): Promise<string> {
  const json = JSON.stringify({
    t: draft.title,
    d: draft.text,
    c: draft.columns,
    s: draft.settings
  })
  const bytes = new TextEncoder().encode(json)
  if (typeof CompressionStream === 'undefined')
    return `#${KEY}0.${toBase64(bytes)}`
  const packed = await collect(
    new Blob([bytes])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw')),
    Infinity
  )
  return `#${KEY}1.${toBase64(packed)}`
}

export const isShareHash = (hash: string) => hash.startsWith(`#${KEY}`)

/** Returns null for a damaged link. The content is untrusted. */
export async function readShareHash(hash: string): Promise<Draft | null> {
  const match = /^#graph=([01])\.([\w-]+)$/.exec(hash)
  if (!match) return null
  try {
    let bytes = fromBase64(match[2]!)
    if (match[1] === '1')
      bytes = await collect(
        new Blob([bytes])
          .stream()
          .pipeThrough(new DecompressionStream('deflate-raw')),
        // A short link can unpack to a huge text, so stop early.
        LIMITS.characters * 4
      )
    const value = JSON.parse(new TextDecoder().decode(bytes)) as Record<
      string,
      unknown
    >
    if (typeof value?.d !== 'string' || value.d.length > LIMITS.characters)
      return null
    return {
      title: readTitle(value.t),
      text: value.d,
      columns: readColumns(value.c),
      settings: readSettings(value.s)
    }
  } catch {
    return null
  }
}

/** Reads a draft that this tab saved. */
export function readDraft(json: string | null): Draft | null {
  try {
    const value = JSON.parse(json ?? 'null') as Record<string, unknown> | null
    if (typeof value?.text !== 'string') return null
    return {
      title: readTitle(value.title),
      text: value.text,
      columns: readColumns(value.columns),
      settings: readSettings(value.settings)
    }
  } catch {
    return null
  }
}

const readTitle = (value: unknown) =>
  typeof value === 'string' ? value.slice(0, 80) : ''

function readColumns(value: unknown): ColumnChoice {
  if (typeof value !== 'object' || value === null) return {}
  const input = value as Record<string, unknown>
  const out: ColumnChoice = {}
  for (const name of ['source', 'target', 'label'] as const)
    if (typeof input[name] === 'string') out[name] = input[name]
  return out
}

async function collect(
  stream: ReadableStream<Uint8Array>,
  limit: number
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > limit) {
      await reader.cancel()
      throw new RangeError('The shared text is too long.')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(length)
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let at = 0; at < bytes.length; at += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
  const out = new Uint8Array(binary.length)
  for (let at = 0; at < binary.length; at++) out[at] = binary.charCodeAt(at)
  return out
}
