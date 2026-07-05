import { corePackageName, type PackageInfo } from '@graph-library/core'
import { rendererPackageName } from '@graph-library/renderer'

export const interactionsPackageName = '@graph-library/interactions'

export const interactionsPackageInfo: PackageInfo = {
  name: interactionsPackageName,
  area: 'interactions'
}

export const interactionsPackageDependencies = [
  corePackageName,
  rendererPackageName
] as const
