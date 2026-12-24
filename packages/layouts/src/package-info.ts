import { corePackageName, type PackageInfo } from '@graphspotlight/core'

/** @internal */
export const layoutsPackageName = '@graphspotlight/layouts'

/** @internal */
export const layoutsPackageInfo: PackageInfo = {
  name: layoutsPackageName,
  area: 'layouts'
}

/** @internal */
export const layoutsPackageDependencies = [corePackageName] as const
