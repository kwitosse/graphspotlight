import { execFile } from 'node:child_process'
import type { Changes, Scope } from './messages'

export type Git = (...args: string[]) => Promise<string>

/** Runs Git in a folder. It only reads, and it takes no lock. */
export const createGit =
  (command: string, folder: string): Git =>
  (...args) =>
    new Promise((done, fail) =>
      execFile(
        command,
        // A repository can name a program to run here. Leave it out.
        ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args],
        { cwd: folder, maxBuffer: 256 * 1024 * 1024, windowsHide: true },
        (error, output) => (error ? fail(error) : done(output))
      )
    )

const names = (output: string) => output.split('\0').filter(Boolean)
const orNull = (work: Promise<string>) =>
  work.then(
    (text) => text.trim(),
    () => null
  )

/** Files that Git knows or would add. Null when this is no repository. */
export async function listFiles(git: Git): Promise<string[] | null> {
  try {
    return [
      ...new Set(
        names(
          await git(
            'ls-files',
            '--cached',
            '--others',
            '--exclude-standard',
            '-z'
          )
        )
      )
    ]
  } catch {
    return null
  }
}

/** Null when this is no repository. Paths start at the folder of `git`. */
export async function readChanges(
  git: Git,
  scope: Scope
): Promise<Changes | null> {
  if ((await orNull(git('rev-parse', '--is-inside-work-tree'))) !== 'true')
    return null
  const base = await findBase(git)
  const fork = base && (await orNull(git('merge-base', 'HEAD', base)))
  const used = scope === 'branch' && fork ? 'branch' : 'working'
  const [tracked, added] = await Promise.all([
    // Without a first commit there is nothing to compare with.
    git(
      'diff',
      '--name-status',
      '--no-renames',
      '--no-ext-diff',
      '--relative',
      '-z',
      used === 'branch' ? fork! : 'HEAD',
      '--'
    ).catch(() => git('ls-files', '-z').then(asAdded)),
    git('ls-files', '--others', '--exclude-standard', '-z')
  ])
  const files = names(added)
  const deleted: string[] = []
  const parts = names(tracked)
  for (let at = 0; at + 1 < parts.length; at += 2)
    (parts[at] === 'D' ? deleted : files).push(parts[at + 1]!)
  return {
    scope: used,
    base: fork ? base : null,
    files: [...new Set(files)].sort(),
    // `git rm --cached` leaves the file in place.
    deleted: deleted.filter((path) => !files.includes(path)).sort()
  }
}

const asAdded = (output: string) =>
  names(output)
    .map((path) => `A\0${path}\0`)
    .join('')

async function findBase(git: Git): Promise<string | null> {
  const main = await orNull(
    git('rev-parse', '--abbrev-ref', '--verify', '--quiet', 'origin/HEAD')
  )
  const candidates = ['origin/main', 'origin/master', 'main', 'master']
  for (const name of main ? [main, ...candidates] : candidates)
    if (
      await orNull(git('rev-parse', '--verify', '--quiet', `${name}^{commit}`))
    )
      return name
  return null
}
