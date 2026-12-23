import { type PackageInfo, corePackageName } from '@graphspotlight/core'
import { rendererPackageName } from '@graphspotlight/renderer'
import { layoutsPackageName } from '@graphspotlight/layouts/runtime'

export const enginePackageName = '@graphspotlight/engine'

export const enginePackageInfo: PackageInfo = {
  name: enginePackageName,
  area: 'engine'
}

export const enginePackageDependencies = [
  corePackageName,
  rendererPackageName,
  layoutsPackageName
] as const
