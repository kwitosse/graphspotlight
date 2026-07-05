import { corePackageName, type PackageInfo } from '@graphora/core'
import { enginePackageName } from '@graphora/engine'
import { interactionsPackageName } from '@graphora/interactions'
import { layoutsPackageName } from '@graphora/layouts'
import { rendererPackageName } from '@graphora/renderer'

export const reactPackageName = '@graphora/react'

export const reactPackageInfo: PackageInfo = {
  name: reactPackageName,
  area: 'react'
}

export const reactPackageDependencies = [
  corePackageName,
  enginePackageName,
  rendererPackageName,
  layoutsPackageName,
  interactionsPackageName
] as const
