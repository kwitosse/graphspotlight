import { existsSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'

export interface Package {
  name: string
  private?: boolean
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

function read(file: string): unknown {
  // Some Windows editors put an invisible mark in front of the first character.
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  try {
    return file.endsWith('.json') ? JSON.parse(text) : parse(text)
  } catch (error) {
    throw new Error(`Cannot parse ${file}`, { cause: error })
  }
}

function workspacePatterns(root: string): string[] {
  const pnpmFile = join(root, 'pnpm-workspace.yaml')
  const isPnpm = existsSync(pnpmFile)
  const file = isPnpm ? pnpmFile : join(root, 'package.json')
  const config = read(file) as Record<string, string[]>
  return config[isPnpm ? 'packages' : 'workspaces'] ?? []
}

export function readPackages(root: string, skipPrivate = false): Package[] {
  const patterns = workspacePatterns(root)
  const excluded = patterns.filter((pattern) => pattern.startsWith('!'))
  const files = globSync(
    patterns
      .filter((pattern) => !excluded.includes(pattern))
      .map((pattern) => `${pattern}/package.json`),
    {
      cwd: root,
      exclude: ['**/node_modules', ...excluded.map((p) => p.slice(1))]
    }
  )
  const fileOf = new Map<string, string>()
  return files.sort().flatMap((file) => {
    const item = read(join(root, file)) as Package
    if (!item.name || (skipPrivate && item.private)) return []
    const other = fileOf.get(item.name)
    if (other) {
      console.warn(`${file} skipped: ${other} is also named "${item.name}".`)
      return []
    }
    fileOf.set(item.name, file)
    return [item]
  })
}
