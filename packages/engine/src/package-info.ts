import { type PackageInfo, corePackageName } from '@graphspotlight/core'
import { rendererPackageName } from '@graphspotlight/renderer'
import { layoutsPackageName } from '@graphspotlight/layouts/runtime'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const enginePackageName = '@graphspotlight/engine'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const enginePackageInfo: PackageInfo = {
  name: enginePackageName,
  area: 'engine'
}

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const enginePackageDependencies = [
  corePackageName,
  rendererPackageName,
  layoutsPackageName
] as const
