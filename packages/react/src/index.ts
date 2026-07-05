import { corePackageName, type PackageInfo } from '@graph-library/core'
import { interactionsPackageName } from '@graph-library/interactions'
import { layoutsPackageName } from '@graph-library/layouts'
import { rendererPackageName } from '@graph-library/renderer'

export const reactPackageName = '@graph-library/react'

export const reactPackageInfo: PackageInfo = {
  name: reactPackageName,
  area: 'react'
}

export const reactPackageDependencies = [
  corePackageName,
  rendererPackageName,
  layoutsPackageName,
  interactionsPackageName
] as const
