import { cp, mkdir, readdir } from 'node:fs/promises'
import path from 'node:path'

const privateDirectories = [
  'evidence',
  'task-plans',
  'private',
  'research',
  'raw-exports',
  'library-exports'
]

export const siteDocsBuildExclusions = [
  'api/reference/**',
  ...privateDirectories.map((directory) => `**/${directory}/**`)
]

export function isPrivateSitePath(relativePath) {
  return relativePath
    .split(/[\\/]/)
    .some((part) => privateDirectories.includes(part))
}

export function isSiteDocumentationSourcePath(relativePath) {
  const [root, child] = relativePath.split(/[\\/]/)
  return (
    root !== '.vitepress' &&
    root !== 'compare' &&
    !(root === 'api' && child === 'reference') &&
    !isPrivateSitePath(relativePath)
  )
}

export async function copyDocumentationSources(
  sourceDirectory,
  outputDirectory
) {
  async function copyDirectory(relative = '') {
    for (const entry of await readdir(path.join(sourceDirectory, relative), {
      withFileTypes: true
    })) {
      const entryRelative = path.join(relative, entry.name)
      if (!isSiteDocumentationSourcePath(entryRelative)) continue
      if (entry.isDirectory()) {
        await copyDirectory(entryRelative)
      } else if (
        entry.isFile() &&
        /\.(?:md|json|jsonl|csv|txt)$/.test(entry.name)
      ) {
        const destination = path.join(outputDirectory, entryRelative)
        await mkdir(path.dirname(destination), { recursive: true })
        await cp(path.join(sourceDirectory, entryRelative), destination)
      }
    }
  }

  await copyDirectory()
}
