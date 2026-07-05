import { corePackageName, type PackageInfo } from '@graphora/core'

export const rendererPackageName = '@graphora/renderer'

export const rendererPackageInfo: PackageInfo = {
  name: rendererPackageName,
  area: 'renderer'
}

export const rendererPackageDependencies = [corePackageName] as const
