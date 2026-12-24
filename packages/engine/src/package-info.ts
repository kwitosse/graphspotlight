import { type PackageInfo, corePackageName } from '@graphspotlight/core'
import { rendererPackageName } from '@graphspotlight/renderer'
import { layoutsPackageName } from '@graphspotlight/layouts/runtime'

/** @internal */
export const enginePackageName = '@graphspotlight/engine'

/** @internal */
export const enginePackageInfo: PackageInfo = {
  name: enginePackageName,
  area: 'engine'
}

/** @internal */
export const enginePackageDependencies = [
  corePackageName,
  rendererPackageName,
  layoutsPackageName
] as const
