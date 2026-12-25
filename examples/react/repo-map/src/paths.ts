/** Small path helpers for paths inside a repository, always with `/`. */
export const folderOf = (path: string) =>
  path.slice(0, Math.max(0, path.lastIndexOf('/')))
export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
/** With the folder when many files share the name, such as `core/index.ts`. */
export const clearNameOf = (path: string) =>
  /^(index|main|mod|lib|types|utils?|__init__)\./.test(nameOf(path))
    ? path.split('/').slice(-2).join('/')
    : nameOf(path)
export const isInside = (path: string, folder: string) =>
  folder === '' || path.startsWith(`${folder}/`)

/** Joins and resolves `.` and `..`. Null when the way leaves the repository. */
export function join(...parts: string[]): string | null {
  const steps: string[] = []
  for (const step of parts.join('/').split('/')) {
    if (step === '' || step === '.') continue
    if (step !== '..') steps.push(step)
    else if (steps.pop() === undefined) return null
  }
  return steps.join('/')
}

/** The folder itself and every folder above it, ending with ''. */
export function above(folder: string): string[] {
  const all = [folder]
  while (all.at(-1) !== '') all.push(folderOf(all.at(-1)!))
  return all
}
