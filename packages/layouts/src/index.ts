import { corePackageName, type PackageInfo } from '@graphora/core'

export const layoutsPackageName = '@graphora/layouts'

export const layoutsPackageInfo: PackageInfo = {
  name: layoutsPackageName,
  area: 'layouts'
}

export const layoutsPackageDependencies = [corePackageName] as const
