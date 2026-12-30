import type { Map as LeafletMap } from 'leaflet'
import type { Colors } from './theme'

interface Source {
  readonly map: LeafletMap
  /** Holds what the graph has drawn. */
  readonly overlay: HTMLElement
  readonly colors: Colors
  /** Rings of longitudes and latitudes. Omitted when the map has tiles. */
  readonly land?: readonly (readonly (readonly number[])[])[]
  readonly look: {
    readonly water: string
    readonly land: string
    readonly coast: string
  }
}

/** The part of the map on screen, with the graph and the names of the sources. */
export async function exportMap(source: Source): Promise<string> {
  const { map, overlay, colors, land, look } = source
  const place = map.getContainer()
  const { ownerDocument: document } = place
  const { x: width, y: height } = map.getSize()
  if (!width || !height) throw Error('Show the map first.')
  // Read everything now. The map may move while pictures load.
  const drawn = [...overlay.querySelectorAll('canvas')].map(copy)
  const scale = Math.max(1, ...drawn.map((layer) => layer.width / width))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const context = canvas.getContext('2d')!
  context.scale(scale, scale)
  context.fillStyle = look.water
  context.fillRect(0, 0, width, height)

  const credit =
    place.querySelector('.leaflet-control-attribution')?.textContent ?? ''
  if (land) {
    context.beginPath()
    for (const world of [-360, 0, 360])
      for (const ring of land)
        ring.forEach(([longitude, latitude], index) => {
          const { x, y } = map.latLngToContainerPoint([
            latitude!,
            longitude! + world
          ])
          context[index ? 'lineTo' : 'moveTo'](x, y)
        })
    context.fillStyle = look.land
    context.fill('evenodd')
    context.strokeStyle = look.coast
    context.stroke()
  } else {
    const origin = place.getBoundingClientRect()
    const tiles = [
      ...place.querySelectorAll<HTMLImageElement>('img.leaflet-tile-loaded')
    ].map((tile) => ({ url: tile.src, area: tile.getBoundingClientRect() }))
    await Promise.all(
      tiles.map(async ({ url, area }) => {
        const image = await load(document, url).catch(() => {
          throw Error(
            'The map service does not allow other pages to save its pictures (it sends no CORS header).'
          )
        })
        context.drawImage(
          image,
          area.left - origin.left,
          area.top - origin.top,
          area.width,
          area.height
        )
      })
    )
  }
  for (const layer of drawn) context.drawImage(layer, 0, 0, width, height)
  if (credit) {
    context.font = '12px system-ui, sans-serif'
    const room = context.measureText(credit).width + 10
    context.globalAlpha = 0.75
    context.fillStyle = colors.surface
    context.fillRect(width - room, height - 18, room, 18)
    context.globalAlpha = 1
    context.fillStyle = colors.text
    context.textAlign = 'right'
    context.textBaseline = 'middle'
    context.fillText(credit, width - 5, height - 9)
  }
  return canvas.toDataURL('image/png')
}

function copy(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const result = canvas.cloneNode() as HTMLCanvasElement
  result.getContext('2d')!.drawImage(canvas, 0, 0)
  return result
}

function load(document: Document, url: string): Promise<HTMLImageElement> {
  const image = document.createElement('img')
  // Without permission of the service, the canvas could not be read.
  image.crossOrigin = 'anonymous'
  image.src = url
  return image.decode().then(() => image)
}
