import { existsSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'

export interface Package {
  name: string
  private?: boolean
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

function workspacePatterns(root: string): string[] {
  const pnpmFile = join(root, 'pnpm-workspace.yaml')
  const isPnpm = existsSync(pnpmFile)
  const file = isPnpm ? pnpmFile : join(root, 'package.json')
  // JSON is valid YAML, so one parser reads both files.
  const config = parse(readFileSync(file, 'utf8')) as Record<string, string[]>
  return config[isPnpm ? 'packages' : 'workspaces'] ?? []
}

export function readPackages(root: string): Package[] {
  const patterns = workspacePatterns(root)
  const excluded = patterns.filter((pattern) => pattern.startsWith('!'))
  return globSync(
    patterns
      .filter((pattern) => !excluded.includes(pattern))
      .map((pattern) => `${pattern}/package.json`),
    {
      cwd: root,
      exclude: ['**/node_modules', ...excluded.map((p) => p.slice(1))]
    }
  ).map((file) => JSON.parse(readFileSync(join(root, file), 'utf8')) as Package)
}
