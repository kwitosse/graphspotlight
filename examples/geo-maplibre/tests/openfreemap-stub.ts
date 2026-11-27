import type { Page } from '@playwright/test'

export const openFreeMapStyle = 'https://tiles.openfreemap.org/styles/positron'

/** Deterministic local stand-in for the public OpenFreeMap style (no network). */
export function stubOpenFreeMap(page: Page) {
  return page.route(openFreeMapStyle, (route) =>
    route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        version: 8,
        sources: {
          places: {
            type: 'geojson',
            attribution: 'OpenFreeMap · © OpenStreetMap contributors',
            data: {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [13.405, 52.52] }
            }
          }
        },
        layers: [
          {
            id: 'background',
            type: 'background',
            paint: { 'background-color': '#edf1ea' }
          },
          { id: 'places', type: 'circle', source: 'places' }
        ]
      }
    })
  )
}
