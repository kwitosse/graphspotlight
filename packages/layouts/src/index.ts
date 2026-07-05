import { corePackageName, type PackageInfo } from '@graph-library/core'

export const layoutsPackageName = '@graph-library/layouts'

export const layoutsPackageInfo: PackageInfo = {
  name: layoutsPackageName,
  area: 'layouts'
}

export const layoutsPackageDependencies = [corePackageName] as const
