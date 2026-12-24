import { folderOf, isInside } from './paths'

export interface Entry {
  path: string
  /** Bytes. */
  size: number
}
export interface FolderChoice {
  folder: string
  files: number
}
export interface Choice {
  /** The part of the repository that is shown. '' is all of it. */
  folder: string
  code: Entry[]
  /** Files that say how imports are written, such as tsconfig.json. */
  settings: Entry[]
  tests: number
  tooLarge: number
  folders: FolderChoice[]
}

/** Beyond this, reading takes long and the map gets hard to read. */
export const MAX_FILES = 1000
export const MAX_BYTES = 400_000

const LANGUAGES: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TypeScript',
  mts: 'TypeScript',
  cts: 'TypeScript',
  js: 'JavaScript',
  jsx: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  vue: 'Vue',
  svelte: 'Svelte',
  astro: 'Astro',
  py: 'Python',
  go: 'Go',
  rs: 'Rust',
  java: 'Java',
  kt: 'Kotlin',
  php: 'PHP',
  rb: 'Ruby',
  c: 'C',
  h: 'C',
  cc: 'C++',
  cpp: 'C++',
  cxx: 'C++',
  hh: 'C++',
  hpp: 'C++'
}
export const languageOf = (path: string): string | null =>
  LANGUAGES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? null

const IGNORED =
  /(^|\/)(node_modules|bower_components|vendor|third[_-]party|dist|build|out|target|coverage|venv|site-packages|__pycache__|__generated__|\.[^/]+)(\/|$)/
const GENERATED =
  /[.-]min\.js$|\.(d|gen|generated)\.[cm]?ts$|\.pb\.go$|_pb2\.py$/
const TEST =
  /(^|\/)(tests?|__tests__|__mocks__|specs?|e2e|testdata|fixtures?)\/|[._-](test|spec|stories|bench)\.[^/]+$|(^|\/)(test_[^/]+|conftest)\.py$|_test\.(go|py)$|(Test|Tests|IT)\.(java|kt)$/
const SIDE = /(^|\/)(examples?|docs?|demos?|samples?|benchmarks?|scripts)(\/|$)/
const SETTINGS =
  /(^|\/)(package\.json|go\.mod|Cargo\.toml|[jt]sconfig[^/]*\.json)$/

export const isIgnored = (path: string) => IGNORED.test(path)
export const isSettings = (path: string) => SETTINGS.test(path)
export const isTest = (path: string) => TEST.test(path)

/** Picks the files to read, and a folder when the repository is too large. */
export function chooseFiles(
  entries: readonly Entry[],
  wanted: string | null,
  maxFiles = MAX_FILES
): Choice {
  const visible = entries.filter(({ path }) => !isIgnored(path))
  const all = visible.filter(
    ({ path }) => languageOf(path) !== null && !GENERATED.test(path)
  )
  const useful = all.filter(({ path }) => !TEST.test(path))
  const counts = new Map<string, number>()
  for (const { path } of useful)
    for (let at = folderOf(path); ; at = folderOf(at)) {
      counts.set(at, (counts.get(at) ?? 0) + 1)
      if (at === '') break
    }
  const folder =
    wanted !== null && counts.has(wanted)
      ? wanted
      : startFolder(counts, maxFiles)
  const inside = useful.filter(({ path }) => isInside(path, folder))
  const fitting = inside.filter(({ size }) => size <= MAX_BYTES)
  return {
    folder,
    // Someone can ask for a folder that is still too large.
    code: fitting.slice(0, maxFiles),
    settings: visible.filter(
      ({ path, size }) => SETTINGS.test(path) && size <= MAX_BYTES
    ),
    tests: all.filter(({ path }) => isInside(path, folder) && TEST.test(path))
      .length,
    tooLarge: inside.length - fitting.length,
    folders: choices(counts, folder)
  }
}

/** The largest folder that fits. */
function startFolder(
  counts: ReadonlyMap<string, number>,
  maxFiles: number
): string {
  if ((counts.get('') ?? 0) <= maxFiles) return ''
  let best = ''
  let most = 0
  for (const [folder, files] of counts) {
    if (files > maxFiles) continue
    // Examples and docs are rarely what people come for.
    const worth = SIDE.test(folder) ? files / 10 : files
    if (worth > most || (worth === most && folder.length < best.length))
      [best, most] = [folder, worth]
  }
  return best
}

/** Folders worth a map of their own, in the order of the file tree. */
function choices(
  counts: ReadonlyMap<string, number>,
  current: string
): FolderChoice[] {
  const useful = [...counts]
    .filter(
      ([folder, files]) =>
        // A folder that only holds one other folder shows the same map.
        folder === '' ||
        (files >= 5 &&
          ![...counts].some(
            ([other, same]) => same === files && folderOf(other) === folder
          ))
    )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40)
  if (!useful.some(([folder]) => folder === current))
    useful.push([current, counts.get(current) ?? 0])
  return useful
    .map(([folder, files]) => ({ folder, files }))
    .sort((a, b) => a.folder.localeCompare(b.folder, 'en'))
}
