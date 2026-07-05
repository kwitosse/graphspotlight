export const corePackageName = '@graphora/core'

export interface PackageInfo {
  readonly name: string
  readonly area: 'core' | 'renderer' | 'layouts' | 'interactions' | 'react'
}

export const corePackageInfo: PackageInfo = {
  name: corePackageName,
  area: 'core'
}
