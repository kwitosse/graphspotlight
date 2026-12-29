import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGeoClusterList,
  createMapAdapter,
  GeoAdapterError,
  type MapAdapter,
  type MapAdapterOptions,
  type MapHost,
  type MapHostCamera,
  type MapHostEvents
} from '@graphspotlight/adapter-maplibre/map'

interface Station {
  longitude: number
  latitude: number
}

/** The world as a square with sides of 1, in Web Mercator like most web maps. */
const toWorld = ({ longitude, latitude }: Station) => ({
  x: longitude / 360 + 0.5,
  y: 0.5 - Math.atanh(Math.sin((latitude * Math.PI) / 180)) / (2 * Math.PI)
})
const fromWorld = ({ x, y }: { x: number; y: number }) => ({
  longitude: (x - 0.5) * 360,
  latitude: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI
})

/** A very small map: it draws a grid of degrees and moves when you drag it. */
function createGridMap(element: HTMLElement) {
  const canvas = element.ownerDocument.createElement('canvas')
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
  element.append(canvas)
  const context = canvas.getContext('2d')!
  let camera: MapHostCamera = {
    longitude: 10,
    latitude: 51,
    zoom: 5,
    minZoom: 2,
    maxZoom: 12
  }
  let events: MapHostEvents | null = null
  let request = 0

  const scale = () => 256 * 2 ** camera.zoom
  const corner = () => {
    const center = toWorld(camera)
    return {
      x: center.x - element.clientWidth / 2 / scale(),
      y: center.y - element.clientHeight / 2 / scale()
    }
  }
  const project: MapHost['project'] = (coordinate) => {
    const point = toWorld(coordinate)
    const { x, y } = corner()
    return { x: (point.x - x) * scale(), y: (point.y - y) * scale() }
  }
  const draw = () => {
    request = 0
    canvas.width = element.clientWidth
    canvas.height = element.clientHeight
    context.fillStyle = '#e8f0f2'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = '#b9cbd1'
    for (let longitude = -180; longitude <= 180; longitude += 5)
      context.fillRect(project({ longitude, latitude: 0 }).x, 0, 1, 2000)
    for (let latitude = -80; latitude <= 80; latitude += 5)
      context.fillRect(0, project({ longitude: 0, latitude }).y, 4000, 1)
    // The map shows its new camera now, so the graph follows.
    events?.frame()
  }
  const requestFrame = () => {
    request ||= requestAnimationFrame(draw)
  }
  const show = (next: Partial<MapHostCamera>) => {
    camera = { ...camera, ...next }
    events?.move()
    requestFrame()
  }

  let movement = 0
  const move = (
    { longitude, latitude, zoom }: Station & { zoom: number },
    duration: number
  ) => {
    if (zoom < camera.minZoom)
      throw new GeoAdapterError('input', 'too-far-out', { cause: zoom })
    cancelAnimationFrame(movement)
    const from = camera
    const start = performance.now()
    const step = () => {
      const part = duration
        ? Math.min(1, (performance.now() - start) / duration)
        : 1
      const between = (a: number, b: number) => a + (b - a) * part
      show({
        longitude: between(from.longitude, longitude),
        latitude: between(from.latitude, latitude),
        zoom: between(from.zoom, zoom)
      })
      if (part < 1) movement = requestAnimationFrame(step)
    }
    step()
  }

  const stop = new AbortController()
  const listen = <Type extends keyof HTMLElementEventMap>(
    type: Type,
    work: (event: HTMLElementEventMap[Type]) => void
  ) => canvas.addEventListener(type, work, { signal: stop.signal })
  const point = (event: MouseEvent) => {
    const { left, top } = canvas.getBoundingClientRect()
    return { x: event.clientX - left, y: event.clientY - top }
  }
  let dragged = 0
  let last = { x: 0, y: 0 }
  listen('pointerdown', (event) => {
    dragged = 0
    last = point(event)
  })
  listen('mousemove', (event) => {
    if (event.buttons === 1) {
      // Browsers do not agree on the unit of movementX.
      const now = point(event)
      const move = { x: now.x - last.x, y: now.y - last.y }
      last = now
      dragged += Math.hypot(move.x, move.y)
      const center = toWorld(camera)
      show(
        fromWorld({
          x: center.x - move.x / scale(),
          y: center.y - move.y / scale()
        })
      )
    } else events?.hover(point(event), event)
  })
  listen('mouseleave', () => events?.leave())
  listen('click', (event) => {
    if (dragged < 4) events?.click(point(event), event)
  })

  const host: MapHost = {
    element,
    getCamera: () => camera,
    project,
    unproject({ x, y }) {
      const start = corner()
      return fromWorld({ x: start.x + x / scale(), y: start.y + y / scale() })
    },
    moveTo: ({ longitude, latitude, zoom, duration }) =>
      move({ longitude, latitude, zoom }, duration),
    fitBounds(
      { west, south, east, north },
      { padding, maxZoom = camera.maxZoom, duration }
    ) {
      const start = toWorld({ longitude: west, latitude: north })
      const end = toWorld({ longitude: east, latitude: south })
      const width = element.clientWidth - padding.left - padding.right
      const height = element.clientHeight - padding.top - padding.bottom
      const size = Math.min(
        width / (end.x - start.x),
        height / (end.y - start.y)
      )
      move(
        {
          ...fromWorld({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }),
          zoom: Math.min(maxZoom, Math.log2(size / 256))
        },
        duration
      )
    },
    listen(next) {
      events = next
      return () => {
        events = null
      }
    },
    requestFrame,
    unsupported: () => (element.clientWidth > 0 ? null : 'hidden'),
    stop: () => cancelAnimationFrame(movement)
  }
  requestFrame()
  return {
    host,
    remove() {
      events?.remove()
      stop.abort()
      cancelAnimationFrame(request)
      cancelAnimationFrame(movement)
      canvas.remove()
    }
  }
}

const station = (id: string, longitude: number, latitude: number) => ({
  id,
  label: id,
  data: { longitude, latitude }
})

export function mountOwnMap(
  stage: HTMLElement,
  groups: HTMLElement,
  report: (text: string) => void
) {
  const map = createGridMap(stage)
  const overlay = stage.ownerDocument.createElement('div')
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none'
  stage.append(overlay)

  const options: MapAdapterOptions<Station> = {
    binding: { id: 'stations', read: (node) => node.data },
    clustering: { radiusPx: 45 }
  }
  const adapter: MapAdapter<MapHost, Station> = createMapAdapter(options)
  const engine = createGraphEngine<Station>({
    renderer: adapter.renderer,
    graph: {
      nodes: [
        station('Hamburg', 10, 53.55),
        station('Bremen', 8.8, 53.08),
        station('Berlin', 13.4, 52.52),
        station('Cologne', 6.96, 50.94),
        station('Munich', 11.58, 48.14)
      ],
      edges: [
        { id: 'north', source: 'Hamburg', target: 'Berlin' },
        { id: 'coast', source: 'Bremen', target: 'Hamburg' },
        { id: 'west', source: 'Cologne', target: 'Bremen' },
        { id: 'south', source: 'Berlin', target: 'Munich' }
      ]
    }
  })
  adapter.attach(engine, map.host, { enabled: true })
  engine.mount(overlay)
  const list = attachGeoClusterList(groups, {
    adapter,
    onSelect: (id) => report(`Station: ${id}`)
  })
  adapter.attachInput({
    surface: overlay,
    callbacks: () => ({
      onNodeClick: ({ nodeId }) => report(`Station: ${nodeId}`),
      onEdgeClick: ({ edgeId }) => report(`Line: ${edgeId}`),
      onClusterClick: ({ cluster }) => {
        list.open(cluster)
        report(`${cluster.count} stations`)
      }
    })
  })

  return {
    showNorth() {
      try {
        adapter.fitGeoBounds(
          { west: 8, south: 52, east: 14, north: 54 },
          { padding: 40, duration: 300 }
        )
      } catch (error) {
        // For example while the map has not drawn its latest change yet.
        if (!(error instanceof GeoAdapterError)) throw error
        report(`${error.kind}: ${error.message}`)
      }
    },
    remove() {
      list.dispose()
      map.remove()
      engine.destroy()
    }
  }
}
