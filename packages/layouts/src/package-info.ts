import { corePackageName, type PackageInfo } from '@graphspotlight/core'

export const layoutsPackageName = '@graphspotlight/layouts'

export const layoutsPackageInfo: PackageInfo = {
  name: layoutsPackageName,
  area: 'layouts'
}

export const layoutsPackageDependencies = [corePackageName] as const
