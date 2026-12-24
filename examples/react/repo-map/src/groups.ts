import type { MapFile } from './map'
import { folderOf, isInside } from './paths'

export interface Group {
  folder: string
  files: string[]
  /** Index of the color. Null for small folders that share a gray. */
  color: number | null
}
const COLORS = 8

/**
 * Splits the files into a few folders of similar weight. A folder that holds
 * most of the files is opened, so the colors say something.
 */
export function groupFiles(files: readonly MapFile[], start: string): Group[] {
  let groups = [{ folder: start, files: files.map(({ path }) => path) }]
  for (;;) {
    const open = [...groups]
      .sort((a, b) => b.files.length - a.files.length)
      .find(({ folder, files: inside }) => {
        const isLarge = inside.length > files.length * 0.3 || groups.length < 4
        return isLarge && inside.some((path) => folderOf(path) !== folder)
      })
    if (!open || groups.length >= COLORS) break
    const parts = Map.groupBy(open.files, (path) => {
      const rest = open.folder ? path.slice(open.folder.length + 1) : path
      const step = rest.includes('/') ? rest.slice(0, rest.indexOf('/')) : ''
      return [open.folder, step].filter(Boolean).join('/')
    })
    groups = [
      ...groups.filter((group) => group !== open),
      ...[...parts].map(([folder, inside]) => ({ folder, files: inside }))
    ]
  }
  const largest = new Set(
    [...groups].sort((a, b) => b.files.length - a.files.length).slice(0, COLORS)
  )
  let color = 0
  return groups
    .sort((a, b) => a.folder.localeCompare(b.folder, 'en'))
    .map((group) => ({
      ...group,
      color: largest.has(group) ? color++ : null
    }))
}

export const groupOf = (groups: readonly Group[], path: string) =>
  groups
    .filter(({ folder }) => isInside(path, folder))
    .sort((a, b) => b.folder.length - a.folder.length)[0]
