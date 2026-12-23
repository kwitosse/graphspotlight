import valid from 'semver/functions/valid.js'
import { isPackageName } from './registry'

/** What the address after `#` says. */
export interface Place {
  name: string
  version: string
  /** The ID of the selected package. */
  show: string | null
}

export function readPlace(hash: string): Place | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const wanted = readRequest(params.get('package') ?? '')
  return wanted && { ...wanted, show: params.get('show') }
}

/** `@` and `/` stay readable, because people look at links before they click. */
export function writePlace({ name, version, show }: Place): string {
  const readable = (value: string) =>
    encodeURIComponent(value).replaceAll('%40', '@').replaceAll('%2F', '/')
  return (
    `#package=${readable(`${name}@${version}`)}` +
    (show ? `&show=${readable(show)}` : '')
  )
}

/** Reads `react`, `react@18`, an install command or a link to npmjs.com. */
export function readRequest(
  text: string
): { name: string; version: string } | null {
  const input = text
    .trim()
    .replace(/^(?:npm (?:i|install|add)|pnpm add|yarn add)\s+/, '')
    .replace(/^https?:\/\/(?:www\.)?npmjs\.com\/package\//, '')
    .replace(/\/v\/([^/]+)$/, '@$1')
    .replace(/[?#].*$/, '')
  const at = input.indexOf('@', 1)
  const name = at < 0 ? input : input.slice(0, at)
  const version = at < 0 ? 'latest' : input.slice(at + 1).trim() || 'latest'
  if (!isPackageName(name) || version.length > 100) return null
  return { name, version: valid(version) ?? version }
}
