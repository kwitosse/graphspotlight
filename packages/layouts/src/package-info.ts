import { corePackageName, type PackageInfo } from '@graphspotlight/core'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const layoutsPackageName = '@graphspotlight/layouts'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const layoutsPackageInfo: PackageInfo = {
  name: layoutsPackageName,
  area: 'layouts'
}

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const layoutsPackageDependencies = [corePackageName] as const
