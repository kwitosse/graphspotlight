import type { RepoMap } from '../../../examples/react/repo-map/src/map'

/** `working` is everything since the last commit, `branch` since main. */
export type Scope = 'working' | 'branch'

export interface Changes {
  scope: Scope
  /** The branch that `branch` compares with. Null when there is none. */
  base: string | null
  /** Changed files that still exist. */
  files: string[]
  deleted: string[]
}
export interface Project {
  /** Test files are on the list and in the imports, but not drawn. */
  map: RepoMap
  tests: string[]
  /** Null without Git, or in a folder that is not trusted. */
  changes: Changes | null
}

/** What the view should show first. */
export type Target = { show: 'project' | 'changes' } | { show: string[] }

export type ToView =
  | { type: 'reading'; name: string; read: number; all: number }
  | { type: 'project'; project: Project; target: Target | null }
  | { type: 'target'; target: Target }
  /** The file of the active editor. */
  | { type: 'active'; path: string }
  | { type: 'failed'; text: string }

export type FromView =
  | { type: 'ready' }
  | { type: 'open'; path: string }
  | { type: 'folder'; folder: string }
  | { type: 'scope'; scope: Scope }
  | { type: 'copy'; paths: string[] }
  | { type: 'image'; url: string }
  | { type: 'reload' }
