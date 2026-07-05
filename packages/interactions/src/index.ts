import { corePackageName, type PackageInfo } from '@graphora/core'
import { rendererPackageName } from '@graphora/renderer'

export const interactionsPackageName = '@graphora/interactions'

export const interactionsPackageInfo: PackageInfo = {
  name: interactionsPackageName,
  area: 'interactions'
}

export const interactionsPackageDependencies = [
  corePackageName,
  rendererPackageName
] as const
