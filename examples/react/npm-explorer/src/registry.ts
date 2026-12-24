/** What the explorer needs from a published version. */
export interface Manifest {
  name: string
  version: string
  description: string
  license: string
  /** Bytes after unpacking. Old packages do not report it. */
  size: number | null
  /** The author's message, or null when the version is not deprecated. */
  deprecated: string | null
  /** npm runs code from this package while it installs it. */
  installScript: boolean
  dependencies: Record<string, string>
  /** Peers that npm installs too, so without the ones marked as optional. */
  peers: Record<string, string>
  optionalCount: number
}
export interface PublishedVersion {
  version: string
  deprecated: boolean
}
export interface Suggestion {
  name: string
  description: string
}

export class RegistryError extends Error {
  constructor(
    readonly kind: 'missing' | 'offline' | 'busy',
    readonly subject: string
  ) {
    super(`${kind}: ${subject}`)
  }
}

export interface Registry {
  /** A version or a tag such as `latest`. */
  manifest(name: string, version: string): Promise<Manifest>
  versions(name: string): Promise<PublishedVersion[]>
  search(text: string, signal: AbortSignal): Promise<Suggestion[]>
}

const ORIGIN = 'https://registry.npmjs.org'
const PARALLEL = 12

/**
 * Reads the public npm registry. It allows requests from every website, so no
 * server of our own is needed. Answers are kept until the page is closed.
 */
export function createRegistry(
  request: typeof fetch = (input, init) => fetch(input, init),
  wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
): Registry {
  const answers = new Map<string, Promise<unknown>>()
  let running = 0
  const queue: (() => void)[] = []

  async function load(path: string, subject: string, accept: string) {
    if (running >= PARALLEL)
      await new Promise<void>((resolve) => queue.push(resolve))
    else running++
    try {
      for (let attempt = 0; ; attempt++) {
        let response: Response | null = null
        try {
          response = await request(`${ORIGIN}/${path}`, {
            headers: { accept },
            credentials: 'omit',
            referrerPolicy: 'no-referrer'
          })
          if (response.ok) return (await response.json()) as unknown
        } catch {
          // Without a connection there is no response at all.
          response = null
        }
        if (response && response.status < 500 && response.status !== 429)
          throw new RegistryError('missing', subject)
        if (attempt === 2)
          throw new RegistryError(response ? 'busy' : 'offline', subject)
        await wait(400 * 3 ** attempt)
      }
    } finally {
      // The next request takes over this place.
      const next = queue.shift()
      if (next) next()
      else running--
    }
  }

  function cached<T>(key: string, read: () => Promise<T>): Promise<T> {
    let answer = answers.get(key) as Promise<T> | undefined
    if (!answer) {
      answer = read()
      answers.set(key, answer)
      // A failed request may work the next time.
      answer.catch(() => answers.delete(key))
    }
    return answer
  }

  return {
    manifest: (name, version) =>
      cached(`${name}@${version}`, async () => {
        const manifest = readManifest(
          await load(
            `${pathOf(name)}/${encodeURIComponent(version)}`,
            `${name}@${version}`,
            'application/json'
          )
        )
        answers.set(`${name}@${manifest.version}`, Promise.resolve(manifest))
        return manifest
      }),
    versions: (name) =>
      cached(name, async () =>
        readVersions(
          await load(
            pathOf(name),
            name,
            // The short form for installers.
            'application/vnd.npm.install-v1+json'
          )
        )
      ),
    async search(text, signal) {
      const query = new URLSearchParams({ text, size: '6' })
      const response = await request(`${ORIGIN}/-/v1/search?${query}`, {
        signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer'
      })
      if (!response.ok) return []
      const { objects } = record(await response.json())
      return (Array.isArray(objects) ? objects : []).flatMap((entry) => {
        const found = record(record(entry).package)
        return typeof found.name === 'string'
          ? [{ name: found.name, description: asText(found.description) }]
          : []
      })
    }
  }
}

/** `@scope/name` is one part of the address. */
const pathOf = (name: string) => encodeURIComponent(name).replace('%40', '@')

const NAME = /^(?:@[a-z0-9~-][\w.~-]*\/)?[a-z0-9~-][\w.~-]*$/i
export const isPackageName = (name: string) =>
  name.length <= 214 && NAME.test(name)

/** Everything in a manifest was written by strangers, so nothing is assumed. */
export function readManifest(input: unknown): Manifest {
  const data = record(input)
  const optional = record(data.optionalDependencies)
  const peerMeta = record(data.peerDependenciesMeta)
  const scripts = record(data.scripts)
  const { unpackedSize } = record(data.dist)
  return {
    name: asText(data.name),
    version: asText(data.version),
    description: asText(data.description),
    license: readLicense(data),
    size: typeof unpackedSize === 'number' ? unpackedSize : null,
    deprecated:
      typeof data.deprecated === 'string' && data.deprecated
        ? data.deprecated
        : data.deprecated === true
          ? 'No reason given.'
          : null,
    installScript:
      data.gypfile === true ||
      ['preinstall', 'install', 'postinstall'].some((name) => scripts[name]),
    // The registry lists optional dependencies in both places.
    dependencies: ranges(data.dependencies, (name) => name in optional),
    peers: ranges(
      data.peerDependencies,
      (name) => record(peerMeta[name]).optional === true
    ),
    optionalCount: Object.keys(optional).length
  }
}

function readVersions(input: unknown): PublishedVersion[] {
  return Object.entries(record(record(input).versions)).map(
    ([version, data]) => ({
      version,
      deprecated: Boolean(record(data).deprecated)
    })
  )
}

function readLicense({ license, licenses }: Record<string, unknown>): string {
  if (typeof license === 'string') return license
  const old = Array.isArray(licenses) ? licenses : [license]
  return (
    old
      .map((entry) =>
        typeof entry === 'string' ? entry : asText(record(entry).type)
      )
      .filter(Boolean)
      .join(' OR ') || 'Unknown'
  )
}

function ranges(input: unknown, skip: (name: string) => boolean) {
  return Object.fromEntries(
    Object.entries(record(input)).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === 'string' && !skip(entry[0])
    )
  )
}
const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {}
const asText = (value: unknown) => (typeof value === 'string' ? value : '')
