import {
  csvAdapterPackageArea,
  csvAdapterPackageDependencies,
  csvAdapterPackageName
} from '@graphspotlight/adapter-csv'
import {
  gexfAdapterPackageDependencies,
  gexfAdapterPackageName
} from '@graphspotlight/adapter-gexf'
import {
  graphmlAdapterPackageDependencies,
  graphmlAdapterPackageName
} from '@graphspotlight/adapter-graphml'
import {
  graphologyAdapterPackageArea,
  graphologyAdapterPackageDependencies,
  graphologyAdapterPackageName
} from '@graphspotlight/adapter-graphology'

interface AdapterMetadata {
  readonly name: string
  readonly area?: string
  readonly declaredDependencies: readonly string[]
}

export function readExchangePackages(): readonly AdapterMetadata[] {
  return [
    {
      name: csvAdapterPackageName,
      area: csvAdapterPackageArea,
      declaredDependencies: csvAdapterPackageDependencies
    },
    {
      name: gexfAdapterPackageName,
      declaredDependencies: gexfAdapterPackageDependencies
    },
    {
      name: graphmlAdapterPackageName,
      declaredDependencies: graphmlAdapterPackageDependencies
    },
    {
      name: graphologyAdapterPackageName,
      area: graphologyAdapterPackageArea,
      declaredDependencies: graphologyAdapterPackageDependencies
    }
  ]
}
