import rcompare from 'semver/functions/rcompare.js'
import satisfies from 'semver/functions/satisfies.js'
import valid from 'semver/functions/valid.js'
import validRange from 'semver/ranges/valid.js'
import {
  isPackageName,
  RegistryError,
  type Manifest,
  type Registry
} from './registry'

export interface Package {
  /** `name@version`, unique in a tree. */
  id: string
  name: string
  version: string
  /** Steps from the package you searched for. */
  depth: number
  /** Null for a package that is not in the public registry. */
  manifest: Manifest | null
}
export interface Requirement {
  id: string
  source: string
  target: string
  range: string
  peer: boolean
}
export interface Tree {
  root: string
  packages: Package[]
  requirements: Requirement[]
  /** The limit was reached, so packages are missing. */
  cut: boolean
  /** The root is someone's own package.json, not a package on npm. */
  isProject?: true
}
export interface Progress {
  found: number
  read: number
}

interface Options {
  signal?: AbortSignal
  onProgress?: (progress: Progress) => void
  limit?: number
}

export const MAX_PACKAGES = 800

/**
 * Finds every package that npm would install, level by level. Like npm, a
 * version that is already there is used again when it fits.
 */
export async function resolveTree(
  registry: Registry,
  name: string,
  version: string,
  options: Options = {}
): Promise<Tree> {
  const top = await registry.manifest(name, await pick(registry, name, version))
  return collect(registry, top, `${top.name}@${top.version}`, options)
}

/** The same for a package.json that is not on npm. */
export const resolveProject = async (
  registry: Registry,
  manifest: Manifest,
  options: Options = {}
): Promise<Tree> => ({
  ...(await collect(
    registry,
    manifest,
    `${manifest.name} (package.json)`,
    options
  )),
  isProject: true
})

async function collect(
  registry: Registry,
  top: Manifest,
  root: string,
  { signal, onProgress, limit = MAX_PACKAGES }: Options
): Promise<Tree> {
  const packages = new Map<string, Package>([
    [
      root,
      {
        id: root,
        name: top.name,
        version: top.version,
        depth: 0,
        manifest: top
      }
    ]
  ])
  const requirements: Requirement[] = []
  // A project does not provide itself, even if npm has a package of that name.
  const chosen = new Map<string, string[]>(
    root === `${top.name}@${top.version}` ? [[top.name, [top.version]]] : []
  )
  let cut = false
  let read = 1

  let level = [packages.get(root)!]
  for (let depth = 1; level.length > 0; depth++) {
    const wanted = level
      .flatMap(({ id, manifest }) => [
        ...needs(id, manifest?.dependencies, false),
        // A package can list the same name twice.
        ...needs(id, manifest?.peers, true).filter(
          ({ name }) => !(name in manifest!.dependencies)
        )
      ])
      // Direct requirements choose before peers do.
      .sort((a, b) => Number(a.peer) - Number(b.peer))
    const reuse = ({ name, range }: Need) =>
      chosen
        .get(name)
        ?.filter((version) => satisfies(version, range))
        .sort(rcompare)[0]

    // Ask for all versions at once, then choose in a fixed order. The result
    // does not depend on which answer arrives first.
    const picks = await Promise.all(
      wanted.map((need) =>
        reuse(need) || need.outside
          ? null
          : pick(registry, need.name, need.range).catch(orMissing)
      )
    )
    signal?.throwIfAborted()

    const next: Package[] = []
    wanted.forEach((need, index) => {
      const version = need.outside ? need.range : (reuse(need) ?? picks[index])
      const id = `${need.name}@${version ?? need.range}`
      if (!packages.has(id)) {
        if (packages.size >= limit) return void (cut = true)
        const found = {
          id,
          name: need.name,
          version: version ?? need.range,
          depth,
          manifest: null
        }
        packages.set(id, found)
        if (version && !need.outside) {
          chosen.set(need.name, [...(chosen.get(need.name) ?? []), version])
          next.push(found)
        }
      }
      if (id !== need.source)
        requirements.push({
          id: `${need.source} ${need.as}`,
          source: need.source,
          target: id,
          range: need.range,
          peer: need.peer
        })
    })
    onProgress?.({ found: packages.size, read })
    await Promise.all(
      next.map(async (entry) => {
        entry.manifest = await registry
          .manifest(entry.name, entry.version)
          .catch(orMissing)
        if (!signal?.aborted)
          onProgress?.({ found: packages.size, read: ++read })
      })
    )
    signal?.throwIfAborted()
    level = next
  }
  return { root, packages: [...packages.values()], requirements, cut }
}

interface Need {
  source: string
  /** The name in the manifest. It differs from `name` for an alias. */
  as: string
  name: string
  range: string
  peer: boolean
  /** Comes from Git, a file or an address instead of the registry. */
  outside: boolean
}

function needs(
  source: string,
  entries: Record<string, string> = {},
  peer: boolean
): Need[] {
  return Object.entries(entries).map(([as, spec]) => {
    const alias = /^npm:(@?[^@]+)(?:@(.*))?$/.exec(spec)
    const name = alias?.[1] ?? as
    const range = (alias ? (alias[2] ?? '') : spec).trim()
    const outside = /[:/]/.test(range) || !isPackageName(name)
    return { source, as, name, range, peer, outside }
  })
}

/** The version that npm installs for a range or a tag. */
export async function pick(
  registry: Registry,
  name: string,
  range: string
): Promise<string> {
  const exact = valid(range)
  if (exact) return exact
  // The newest release fits most of the time, and it is a small answer. The
  // list of all versions can have several megabytes. A package without a newest
  // release is not on npm. Browsers cannot read the 404 for its list, which
  // would look like a lost connection.
  const latest = await registry.manifest(name, 'latest')
  if (validRange(range) === null)
    return (await registry.manifest(name, range)).version
  if (!latest.deprecated && satisfies(latest.version, range))
    return latest.version
  const fitting = (await registry.versions(name))
    .filter(({ version }) => satisfies(version, range))
    .sort(
      (a, b) =>
        Number(a.deprecated) - Number(b.deprecated) ||
        rcompare(a.version, b.version)
    )
  if (!fitting[0]) throw new RegistryError('missing', `${name}@${range}`)
  return fitting[0].version
}

/** One missing package must not hide the others. A lost connection does. */
function orMissing(error: unknown): null {
  if (error instanceof RegistryError && error.kind === 'missing') return null
  throw error
}
