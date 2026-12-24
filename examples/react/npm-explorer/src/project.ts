import { isPackageName, readManifest, type Manifest } from './registry'

/** A package.json that someone brings along. It never leaves the browser. */
export interface Project {
  manifest: Manifest
  dev: Record<string, string>
}

export const MAX_CHARACTERS = 1_000_000

/** Returns a text for people when the file cannot be used. */
export function readProject(text: string): Project | string {
  if (text.length > MAX_CHARACTERS) return 'This file is too large.'
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    return 'This is not valid JSON. Paste the whole package.json.'
  }
  const file = readManifest(data)
  if (typeof data === 'object' && data !== null && 'lockfileVersion' in data)
    return 'This is a lock file. Paste the package.json next to it.'
  const dev = readManifest({
    dependencies: (data as Record<string, unknown> | null)?.devDependencies
  }).dependencies
  if (![file.dependencies, file.peers, dev].some((it) => Object.keys(it)[0]))
    return 'This file lists no dependencies.'
  return {
    manifest: {
      ...file,
      name: isPackageName(file.name) ? file.name : 'Your project',
      // The project itself is not installed, so it has no size or scripts.
      size: 0,
      deprecated: null,
      installScript: false
    },
    dev
  }
}

/** The manifest to resolve, with or without the tools for development. */
export function manifestOf({ manifest, dev }: Project, withDev: boolean) {
  return withDev
    ? { ...manifest, dependencies: { ...dev, ...manifest.dependencies } }
    : manifest
}

export const countDirect = ({ dependencies, peers }: Manifest) =>
  new Set([...Object.keys(dependencies), ...Object.keys(peers)]).size
