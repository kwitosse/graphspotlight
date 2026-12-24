import type { Entry } from './choose-files'

export class GitHubError extends Error {
  constructor(
    readonly kind: 'missing' | 'limit' | 'offline' | 'busy',
    /** When GitHub answers again. */
    readonly until: Date | null = null
  ) {
    super(kind)
  }
}
export interface Listing {
  commit: string
  entries: Entry[]
  /** GitHub does not list everything in very large repositories. */
  cut: boolean
}
export interface GitHub {
  list(repo: string, ref: string, signal: AbortSignal): Promise<Listing>
  /** Null when a single file cannot be read. */
  read(
    repo: string,
    commit: string,
    path: string,
    signal: AbortSignal
  ): Promise<string | null>
}

const API = 'https://api.github.com'
const RAW = 'https://raw.githubusercontent.com'
const encode = (path: string) =>
  path.split('/').map(encodeURIComponent).join('/')

/**
 * Reads public repositories without an account. GitHub allows 60 API requests
 * an hour that way, so the map uses two per repository. The files themselves
 * come from another address that does not count.
 */
export function createGitHub(
  request: typeof fetch = (input, init) => fetch(input, init),
  wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
): GitHub {
  const listings = new Map<string, Listing>()

  async function ask(path: string, accept: string, signal: AbortSignal) {
    let response: Response
    try {
      response = await request(`${API}/repos/${path}`, {
        headers: { accept },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw new GitHubError('offline')
    }
    if (response.ok) return response
    // 422 is the answer for a branch that does not exist, 409 for no commits.
    if ([404, 409, 422, 451].includes(response.status))
      throw new GitHubError('missing')
    if (response.status === 403 || response.status === 429) {
      const reset = Number(response.headers.get('x-ratelimit-reset'))
      throw new GitHubError('limit', reset > 0 ? new Date(reset * 1000) : null)
    }
    throw new GitHubError('busy')
  }

  return {
    async list(repo, ref, signal) {
      const key = `${repo}@${ref}`
      const known = listings.get(key)
      if (known) return known
      const commit = (
        await (
          await ask(
            `${repo}/commits/${encodeURIComponent(ref)}`,
            'application/vnd.github.sha',
            signal
          )
        ).text()
      ).trim()
      const tree = (await (
        await ask(
          `${repo}/git/trees/${commit}?recursive=1`,
          'application/vnd.github+json',
          signal
        )
      ).json()) as {
        truncated?: boolean
        tree?: { path?: string; type?: string; size?: number }[]
      }
      const listing: Listing = {
        commit,
        cut: tree.truncated === true,
        entries: (tree.tree ?? []).flatMap(({ path, type, size }) =>
          type === 'blob' && path ? [{ path, size: size ?? 0 }] : []
        )
      }
      listings.set(key, listing)
      return listing
    },

    async read(repo, commit, path, signal) {
      for (let attempt = 0; attempt < 4; attempt++) {
        signal.throwIfAborted()
        try {
          const response = await request(
            `${RAW}/${repo}/${commit}/${encode(path)}`,
            { credentials: 'omit', referrerPolicy: 'no-referrer', signal }
          )
          if (response.ok) return await response.text()
          if (response.status !== 429 && response.status < 500) return null
        } catch (error) {
          if (signal.aborted) throw error
        }
        await wait(400 * 3 ** attempt)
      }
      return null
    }
  }
}
