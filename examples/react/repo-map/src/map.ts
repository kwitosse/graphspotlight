import type { Choice, FolderChoice } from './choose-files'
import { languageOf } from './choose-files'
import { findImports, type ImportOptions } from './imports'

export interface MapFile {
  path: string
  lines: number
  /** Lines that set the size of the circle, when it should not follow edits. */
  sizedBy?: number
  language: string
}
export interface Import {
  id: string
  source: string
  target: string
  /** Only for the type checker. It is gone when the code runs. */
  typeOnly: boolean
  /** Index files that the import is written to, when they only pass it on. */
  via?: string[]
}
export interface RepoMap {
  /** `owner/name`, or the name of a folder on this computer. */
  name: string
  commit: string | null
  folder: string
  folders: FolderChoice[]
  files: MapFile[]
  imports: Import[]
  tests: number
  /** Files that are too large, too many or could not be read. */
  missing: number
  /** Files that fit on one map, when that is not the usual number. */
  limit?: number
  cut: boolean
}

export function createMap(
  about: { name: string; commit: string | null; cut: boolean },
  choice: Choice,
  texts: ReadonlyMap<string, string>,
  options?: ImportOptions
): RepoMap {
  const code = new Map(
    choice.code.flatMap(({ path }) => {
      const text = texts.get(path)
      return text === undefined ? [] : [[path, text] as const]
    })
  )
  const settings = new Map(
    choice.settings.flatMap(({ path }) => {
      const text = texts.get(path)
      return text === undefined ? [] : [[path, text] as const]
    })
  )
  const expected =
    choice.folders.find(({ folder }) => folder === choice.folder)?.files ?? 0
  return {
    ...about,
    folder: choice.folder,
    folders: choice.folders,
    files: [...code].map(([path, text]) => ({
      path,
      lines: countLines(text),
      language: languageOf(path)!
    })),
    imports: findImports(code, settings, options),
    tests: choice.tests,
    missing: Math.max(0, expected - code.size)
  }
}

function countLines(text: string): number {
  let lines = text === '' || text.endsWith('\n') ? 0 : 1
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1))
    lines++
  return lines
}
