import { lstat, readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import {
  chooseFiles,
  isIgnored,
  isSettings,
  isTest,
  languageOf,
  type Entry
} from '../../../examples/react/repo-map/src/choose-files'
import {
  createMap,
  type RepoMap
} from '../../../examples/react/repo-map/src/map'
import { isInside } from '../../../examples/react/repo-map/src/paths'

export interface Request {
  /** Paths from Git. Null reads the folder itself. */
  listed: string[] | null
  /** The part to show. Null lets the map choose. */
  folder: string | null
  maxFiles: number
}
export interface Read {
  map: RepoMap
  tests: string[]
}
const PARALLEL = 32
const MAX_TEST_BYTES = 400_000

/** Reads a folder again and again, and only opens files that changed. */
export function createReader(root: string) {
  const known = new Map<string, { stamp: string; text: string }>()

  return async function read(
    { listed, folder, maxFiles }: Request,
    onProgress: (read: number, all: number) => void = () => {},
    onLinking: () => void = () => {}
  ): Promise<Read | null> {
    const stamps = new Map<string, string>()
    const entries: Entry[] = []
    const paths = (listed ?? (await walk(root))).filter(isUseful).sort()
    await each(paths, async (at) => {
      // A link could lead out of the project, so links are left out.
      const info = await lstat(path.join(root, at)).catch(() => null)
      if (!info?.isFile()) return
      stamps.set(at, `${info.mtimeMs} ${info.size}`)
      entries.push({ path: at, size: info.size })
    })
    entries.sort((a, b) => (a.path < b.path ? -1 : 1))

    const choice = chooseFiles(entries, folder, maxFiles)
    if (choice.code.length === 0) return null
    const tests = entries.filter(
      ({ path: at, size }) =>
        isTest(at) &&
        languageOf(at) !== null &&
        size <= MAX_TEST_BYTES &&
        !isIgnored(at)
    )
    const wanted = [...choice.code, ...choice.settings, ...tests]
    const stale = wanted.filter(
      ({ path: at }) => known.get(at)?.stamp !== stamps.get(at)
    )
    let done = 0
    await each(stale, async ({ path: at }) => {
      const text = await readFile(path.join(root, at), 'utf8').catch(() => null)
      if (text === null) known.delete(at)
      else known.set(at, { stamp: stamps.get(at)!, text })
      if (++done % 100 === 0) onProgress(done, stale.length)
    })
    const current = new Set(wanted.map(({ path: at }) => at))
    for (const at of known.keys()) if (!current.has(at)) known.delete(at)

    onLinking()
    const map = createMap(
      { name: path.basename(root), commit: null, cut: false },
      { ...choice, code: [...choice.code, ...tests] },
      new Map([...known].map(([at, { text }]) => [at, text])),
      { throughIndex: true }
    )
    const inTests = new Set(tests.map(({ path: at }) => at))
    return {
      map: {
        ...map,
        missing: missing(map, choice, inTests),
        limit: maxFiles
      },
      tests: map.files.map(({ path: at }) => at).filter((at) => inTests.has(at))
    }
  }
}

function missing(
  map: RepoMap,
  { folder, folders }: ReturnType<typeof chooseFiles>,
  tests: ReadonlySet<string>
): number {
  const expected = folders.find((item) => item.folder === folder)?.files ?? 0
  const drawn = map.files.filter(({ path: at }) => !tests.has(at)).length
  return Math.max(0, expected - drawn)
}

const isUseful = (at: string) =>
  !isIgnored(at) && (languageOf(at) !== null || isSettings(at))

async function walk(root: string): Promise<string[]> {
  const found: string[] = []
  const open = async (folder: string): Promise<void> => {
    const items = await readdir(path.join(root, folder), {
      withFileTypes: true
    }).catch(() => [])
    for (const item of items) {
      const at = folder ? `${folder}/${item.name}` : item.name
      if (item.isFile()) found.push(at)
      else if (item.isDirectory() && !isIgnored(`${at}/`)) await open(at)
    }
  }
  await open('')
  return found
}

async function each<Item>(
  items: readonly Item[],
  work: (item: Item) => Promise<void>
): Promise<void> {
  const queue = items.values()
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (const item of queue) await work(item)
    })
  )
}

/** The largest folder around a file that still fits on one graph. */
export function folderFor(map: RepoMap, at: string, maxFiles: number) {
  return (
    map.folders
      .filter(({ folder, files }) => files <= maxFiles && isInside(at, folder))
      .sort((a, b) => b.files - a.files)[0]?.folder ?? null
  )
}
