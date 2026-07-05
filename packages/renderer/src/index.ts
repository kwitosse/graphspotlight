import { corePackageName, type PackageInfo } from '@graph-library/core'

export const rendererPackageName = '@graph-library/renderer'

export const rendererPackageInfo: PackageInfo = {
  name: rendererPackageName,
  area: 'renderer'
}

export const rendererPackageDependencies = [corePackageName] as const
