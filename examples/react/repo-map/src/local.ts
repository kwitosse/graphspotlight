import { isIgnored, isSettings, languageOf, type Entry } from './choose-files'

export interface LocalFolder {
  name: string
  entries: Entry[]
  read(path: string): Promise<string | null>
}
interface FolderHandle {
  name: string
  values(): AsyncIterable<
    | { kind: 'file'; name: string; getFile(): Promise<File> }
    | ({ kind: 'directory' } & FolderHandle)
  >
}
type FolderWindow = Window & {
  showDirectoryPicker?(): Promise<FolderHandle>
}

export const canWalk = () => 'showDirectoryPicker' in window

/**
 * Asks for a folder and walks through it. Folders such as node_modules are
 * never opened. Null when the person closes the dialog.
 */
export async function pickFolder(): Promise<LocalFolder | null> {
  let root: FolderHandle
  try {
    root = await (window as FolderWindow).showDirectoryPicker!()
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError')
      return null
    throw error
  }
  const files = new Map<string, File>()
  async function walk(folder: FolderHandle, path: string) {
    for await (const item of folder.values()) {
      const at = path + item.name
      if (item.kind === 'directory') {
        if (!isIgnored(`${at}/`)) await walk(item, `${at}/`)
      } else if (isUseful(at)) files.set(at, await item.getFile())
    }
  }
  await walk(root, '')
  return toFolder(root.name, files)
}

/** For browsers that only hand over all files of a folder at once. */
export function readFileList(list: Iterable<File>): LocalFolder | null {
  const files = new Map<string, File>()
  let name = ''
  for (const file of list) {
    const [root = '', ...rest] = file.webkitRelativePath.split('/')
    name = root
    const path = rest.join('/')
    if (isUseful(path)) files.set(path, file)
  }
  return name ? toFolder(name, files) : null
}

const isUseful = (path: string) =>
  !isIgnored(path) && (languageOf(path) !== null || isSettings(path))

function toFolder(name: string, files: Map<string, File>): LocalFolder {
  return {
    name,
    entries: [...files]
      .map(([path, { size }]) => ({ path, size }))
      .sort((a, b) => (a.path < b.path ? -1 : 1)),
    read: async (path) =>
      (await files
        .get(path)
        ?.text()
        .catch(() => null)) ?? null
  }
}
