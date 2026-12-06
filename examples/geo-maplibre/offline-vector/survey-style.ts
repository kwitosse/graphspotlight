import type { StyleSpecification } from 'maplibre-gl'

export const surveyCredit = 'Local synthetic harbor survey'

export const surveyPalette = {
  day: { water: '#a6cfda', land: '#dddfb7', quay: '#566e70', label: '#0f172a' },
  night: {
    water: '#162c4b',
    land: '#2f5962',
    quay: '#91b5b9',
    label: '#f8fafc'
  }
}

/** Supply an app-owned GeoJSON URL with the same feature properties. */
export function surveyStyle(
  data: string,
  variant: keyof typeof surveyPalette = 'day'
): StyleSpecification {
  const { water, land, quay } = surveyPalette[variant]
  return {
    version: 8,
    projection: { type: 'mercator' },
    sources: {
      survey: { type: 'geojson', data, attribution: surveyCredit },
      marks: {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              id: 'channel-marker',
              properties: {},
              geometry: { type: 'Point', coordinates: [1.5, 0.9] }
            }
          ]
        }
      }
    },
    layers: [
      { id: 'water', type: 'background', paint: { 'background-color': water } },
      {
        id: 'land',
        type: 'fill',
        source: 'survey',
        filter: ['==', ['get', 'class'], 'land'],
        paint: { 'fill-color': land }
      },
      {
        id: 'quay',
        type: 'line',
        source: 'survey',
        filter: ['==', ['get', 'class'], 'quay'],
        paint: { 'line-color': quay, 'line-width': 3 }
      },
      {
        id: 'channel-marker',
        type: 'circle',
        source: 'marks',
        paint: {
          'circle-color': '#dc5a36',
          'circle-radius': 8,
          'circle-stroke-color': '#fff',
          'circle-stroke-width': 2
        }
      }
    ]
  }
}
