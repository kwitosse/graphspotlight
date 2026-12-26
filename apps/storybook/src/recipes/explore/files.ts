import { serializeCsvGraph } from '@graphspotlight/adapter-csv'
import type { RawGraph } from '@graphspotlight/core'
import type { GraphRef } from '@graphspotlight/react'

function download(href: string, name: string) {
  const link = document.createElement('a')
  link.href = href
  link.download = name
  link.click()
}

export function downloadPicture<Data>(view: GraphRef<Data> | null) {
  const image = view?.exportImage({ scope: 'graph', scale: 'fit' })
  if (image) download(image.dataUrl, 'cities.png')
}

export async function downloadTables(graph: RawGraph) {
  const tables = serializeCsvGraph(graph, {
    nodeFields: 'all',
    spreadsheetSafe: true
  })
  if (!tables.ok) throw new Error(tables.issues[0]?.message)
  for (const name of ['nodes', 'edges'] as const) {
    download(
      'data:text/csv;charset=utf-8,' + encodeURIComponent(tables[name].text),
      `${name}.csv`
    )
    // Safari keeps only the last of several downloads that start together.
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}
