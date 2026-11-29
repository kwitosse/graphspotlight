import type { StyleSpecification } from 'maplibre-gl'

/** Application configuration, deliberately outside the SDK and saved state. */
export interface ProviderAssets {
  readonly tiles: string
  readonly glyphs: string
  readonly sprite: string
  readonly attribution: string
}
export function providerStyle(assets: ProviderAssets): StyleSpecification {
  return {
    version: 8,
    projection: { type: 'mercator' },
    glyphs: assets.glyphs,
    sprite: assets.sprite,
    sources: {
      basemap: {
        type: 'raster',
        tiles: [assets.tiles],
        tileSize: 256,
        attribution: assets.attribution,
        maxzoom: 0
      },
      landmark: {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [5, 47] }
        }
      }
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': '#eef2f6' }
      },
      { id: 'basemap', type: 'raster', source: 'basemap' },
      {
        id: 'landmark',
        type: 'symbol',
        source: 'landmark',
        layout: {
          'text-field': 'A',
          'text-font': ['Fixture'],
          'text-size': 24,
          'icon-image': 'fixture',
          'icon-offset': [0, 20],
          'text-allow-overlap': true,
          'icon-allow-overlap': true
        }
      }
    ]
  }
}
/** Copyable public output never interpolates runtime URLs or provider errors. */
export const publicRecipe = `import { Map, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
setWorkerUrl(workerUrl)
// Resolve app-owned resource URLs at runtime. Use safe opaque saved IDs.
// Configure provider licensing, attribution, credentials and CSP in your app.
// See the provider integration guide; no public production service is bundled.`

export type ResourceState = 'loading' | 'ready' | 'partial' | 'offline'
export function resourceMessage(state: ResourceState): string {
  return {
    loading:
      'Loading map resources. Source selection and topology remain available.',
    ready: 'Map resources loaded.',
    partial: 'Some map resources failed. Retry or return to topology.',
    offline:
      'Map resources unavailable offline. Source selection and topology remain available.'
  }[state]
}
