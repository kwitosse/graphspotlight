import type { Map, StyleSpecification, StyleSwapOptions } from 'maplibre-gl'
import type {
  GeoCompositeExportCapability,
  GeoCompositeSourceReadiness,
  MapLibreAdapter,
  MapLibreHost
} from '@graphspotlight/adapter-maplibre/maplibre'

export function isMapSourceError(event: object): boolean {
  return 'sourceId' in event && typeof event.sourceId === 'string'
}

/** Install before loading any style. Route full replacements through loadStyle. */
export function observeMapSources(map: Map, onChange = () => {}) {
  let readiness: GeoCompositeSourceReadiness = 'unknown'
  let sawStyleLoad = false
  let disposed = false
  let settleInitial = () => {}
  const initial = new Promise<void>((resolve) => {
    settleInitial = resolve
  })
  const set = (next: GeoCompositeSourceReadiness) => {
    if (readiness === next) return
    readiness = next
    if (next !== 'unknown') settleInitial()
    onChange()
  }
  const onStyleLoad = () => {
    sawStyleLoad = true
  }
  const onError = (event: object) => {
    if (isMapSourceError(event)) set('failed')
  }
  const onIdle = () => {
    if (sawStyleLoad && readiness === 'unknown') set('ready')
  }
  map.on('error', onError)
  map.on('style.load', onStyleLoad)
  map.on('idle', onIdle)
  return {
    initial,
    read(host: MapLibreHost): GeoCompositeSourceReadiness {
      return host === map ? readiness : 'unknown'
    },
    loadStyle(style: StyleSpecification | string, options?: StyleSwapOptions) {
      sawStyleLoad = false
      set('unknown')
      map.setStyle(style, { ...options, diff: false })
    },
    dispose() {
      if (disposed) return
      disposed = true
      map.off('error', onError)
      map.off('style.load', onStyleLoad)
      map.off('idle', onIdle)
      readiness = 'unknown'
      settleInitial()
    }
  }
}

export const localRecipeStyle: StyleSpecification = {
  version: 8,
  projection: { type: 'mercator' },
  sources: {
    survey: {
      type: 'image',
      url: new URL('map-source.png', document.baseURI).href,
      coordinates: [
        [-14, 64],
        [30, 64],
        [30, 38],
        [-14, 38]
      ]
    }
  },
  layers: [
    {
      id: 'local',
      type: 'background',
      paint: { 'background-color': '#edf1ea' }
    },
    {
      id: 'survey',
      type: 'raster',
      source: 'survey',
      paint: { 'raster-fade-duration': 0 }
    }
  ]
}

export function sourceExportMessage(capability?: GeoCompositeExportCapability) {
  if (capability?.status !== 'unavailable') return undefined
  if (
    capability.detail === 'source-error' ||
    capability.reason === 'missing-tiles'
  )
    return 'Map image export blocked: a map source failed to load.'
  if (capability.detail === 'source-readiness-unknown')
    return 'Map image export is waiting for verified map sources.'
}

export function bindRecipeMapExport(
  geo: Pick<
    MapLibreAdapter,
    'exportComposite' | 'getCompositeExportCapability' | 'subscribe'
  >
) {
  const button = document.querySelector<HTMLButtonElement>('#export-map')!
  const availability = document.querySelector('#export-availability')!
  const status = document.querySelector('#export-status')!
  const lifetime = new AbortController()
  let exporting = false
  const update = () => {
    const capability = geo.getCompositeExportCapability()
    button.disabled = exporting || capability.status !== 'available'
    availability.textContent =
      sourceExportMessage(capability) ??
      (capability.status === 'available'
        ? ''
        : 'Waiting for a current map frame.')
  }
  button.addEventListener(
    'click',
    async () => {
      if (exporting) return
      exporting = true
      update()
      try {
        const result = await geo.exportComposite({
          attribution: ['Local synthetic map image'],
          signal: lifetime.signal
        })
        if (lifetime.signal.aborted) return
        const link = document.createElement('a')
        link.href = result.dataUrl
        link.download = 'graphora-map.png'
        link.click()
        status.textContent = `Exported map and graph (${result.attribution.join(' · ')}).`
      } catch (error) {
        if (!lifetime.signal.aborted)
          status.textContent = `Map image export failed (${error instanceof Error ? error.message : 'unknown'}).`
      } finally {
        exporting = false
        if (!lifetime.signal.aborted) update()
      }
    },
    { signal: lifetime.signal }
  )
  const unsubscribe = geo.subscribe(update)
  update()
  return () => {
    lifetime.abort()
    unsubscribe()
    button.disabled = true
  }
}
