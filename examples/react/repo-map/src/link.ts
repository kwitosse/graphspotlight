/** What the address after `#` says. */
export interface Place {
  /** `owner/name` */
  repo: string
  /** A branch, tag or commit. `HEAD` is the newest state. */
  ref: string
  /** Null lets the map choose. */
  folder: string | null
  /** The path of the selected file. */
  show: string | null
}

const REPO = /^[\w.-]{1,100}\/[\w.-]{1,100}$/

export function readPlace(hash: string): Place | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const repo = params.get('repo') ?? ''
  if (!isRepo(repo)) return null
  return {
    repo,
    ref: params.get('ref') || 'HEAD',
    folder: params.get('folder'),
    show: params.get('show')
  }
}

/** `/` stays readable, because people look at links before they click. */
export function writePlace({ repo, ref, folder, show }: Place): string {
  const part = (name: string, value: string | null) =>
    value === null
      ? ''
      : `&${name}=${encodeURIComponent(value).replaceAll('%2F', '/')}`
  return (
    `#repo=${repo}` +
    part('ref', ref === 'HEAD' ? null : ref) +
    part('folder', folder) +
    part('show', show)
  )
}

/** Reads `owner/name`, a link to a repository or folder, or a clone address. */
export function readRequest(text: string): Place | null {
  const input = text
    .trim()
    .replace(/^git clone\s+/, '')
    .replace(/^git@github\.com:/, '')
    .replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
  const [owner = '', name = '', kind, ref, ...rest] = input.split('/')
  const repo = `${owner}/${name.replace(/\.git$/, '')}`
  if (!isRepo(repo) || (kind !== undefined && !['tree', 'blob'].includes(kind)))
    return null
  const path = rest.map(decode).join('/')
  return {
    repo,
    ref: ref ? decode(ref) : 'HEAD',
    folder: kind === 'tree' && path ? path : null,
    show: kind === 'blob' && path ? path : null
  }
}

function isRepo(repo: string): boolean {
  return REPO.test(repo) && !repo.split('/').some((part) => /^\.+$/.test(part))
}
function decode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** Markdown for a README. */
export function badgeFor(name: string, address: string, image: string): string {
  return `[![Map of ${name}](${image})](${address})`
}
