/** Deeper folders are rare, and nobody opens that many groups in a row. */
const MAX_LEVELS = 8

/**
 * Readers for `createOverviewGroups`: the folders of a file from the outside
 * in, and at last the file. Folders that hold everything are left out.
 */
export function createFolderLevels(
  files: Iterable<string>
): ((file: string) => string)[] {
  const paths = [...new Set(files)]
    .filter((file) => file !== '')
    .map((file) => file.split('/'))
  let shared = 0
  while (
    paths.length > 0 &&
    paths.every(
      (path) => path.length > shared + 1 && path[shared] === paths[0]![shared]
    )
  )
    shared++
  const levels = Math.min(
    MAX_LEVELS,
    Math.max(1, ...paths.map((path) => path.length - shared))
  )
  return Array.from({ length: levels }, (_, level) => (file: string) => {
    if (file === '') return 'Outside the project'
    const path = file.split('/').slice(shared)
    // A file that sits higher up keeps its own name on the levels below.
    return level === levels - 1
      ? path.slice(Math.min(level, path.length - 1)).join('/')
      : (path[level] ?? path.at(-1)!)
  })
}
