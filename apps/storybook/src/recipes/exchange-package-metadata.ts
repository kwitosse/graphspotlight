import { parseCsvGraph, serializeCsvGraph } from '@graphspotlight/adapter-csv'
import { parseGexf, serializeGexf } from '@graphspotlight/adapter-gexf'
import { parseGraphMl, serializeGraphMl } from '@graphspotlight/adapter-graphml'
import {
  graphologyToRawGraph,
  graphSnapshotToGraphology
} from '@graphspotlight/adapter-graphology'

// The functions that read and write a whole graph, per package.
const adapters = {
  '@graphspotlight/adapter-csv': { parseCsvGraph, serializeCsvGraph },
  '@graphspotlight/adapter-gexf': { parseGexf, serializeGexf },
  '@graphspotlight/adapter-graphml': { parseGraphMl, serializeGraphMl },
  '@graphspotlight/adapter-graphology': {
    graphologyToRawGraph,
    graphSnapshotToGraphology
  }
}

export function readExchangePackages() {
  return Object.entries(adapters).map(([name, functions]) => {
    const [read = '', write = ''] = Object.keys(functions)
    return { name, read, write }
  })
}
