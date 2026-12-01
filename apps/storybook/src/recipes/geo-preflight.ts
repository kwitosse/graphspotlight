import { createGraphStore } from '@graphspotlight/core'
import {
  packageArea,
  packageName,
  resolveGeoAnchors,
  type GeoAnchorBinding
} from '@graphspotlight/adapter-maplibre'
import {
  createMapLibreAdapter,
  GeoAdapterError,
  type MapLibreAdapter
} from '@graphspotlight/adapter-maplibre/maplibre'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

interface SiteCoordinate {
  readonly longitude: number
  readonly latitude: number
}

const sites = createGraphStore<SiteCoordinate>({
  nodes: [
    { id: 'port', data: { longitude: 9.95, latitude: 53.55 } },
    { id: 'polar', data: { longitude: 20.5, latitude: 89 } },
    { id: 'unlocated' }
  ],
  edges: [{ id: 'route', source: 'port', target: 'polar' }]
})

export function inspectGeoPreflight(testFailure: boolean) {
  const binding: GeoAnchorBinding<SiteCoordinate> = {
    id: 'record-coordinates',
    read: (node) => node.data
  }
  const anchorLimits = {
    maxNodes: 12,
    maxEdges: 12,
    maxDiagnosticItems: 4,
    maxIdentityUnits: 256
  }
  const anchors = resolveGeoAnchors(sites.snapshot(), binding, {
    limits: anchorLimits,
    isCurrent: () => true
  })
  const manifest = {
    packageName,
    packageArea,
    entry: packageName + '/maplibre'
  }
  const presentation = {
    bindingId: anchors.bindingId,
    sourceVersion: anchors.sourceVersion,
    outcomes: anchors.nodes.map((site) => ({
      id: site.id,
      key: site.key,
      status: site.status,
      coordinate:
        'longitude' in site
          ? { longitude: site.longitude, latitude: site.latitude }
          : undefined,
      reason: 'reason' in site ? site.reason : undefined
    })),
    eligibleRoutes: anchors.eligibleEdgeKeys,
    diagnostics: anchors.diagnostics.map(
      ({ id, key, ownerType, status, reason }) => ({
        id,
        key,
        ownerType,
        status,
        reason
      })
    ),
    summary: anchors.report
  }
  let adapter: MapLibreAdapter<SiteCoordinate> | undefined
  try {
    adapter = createMapLibreAdapter<SiteCoordinate>({
      binding,
      anchorLimits,
      presentationLimits: {
        maxNodes: 16,
        maxEdges: 16,
        maxLabels: 8,
        maxIdentityUnits: 512
      },
      worldPolicy: 'nearest',
      geoLayerIds: ['site-annotations'],
      createRenderer: ({ pixelRatio }) =>
        new CanvasGraphRenderer<SiteCoordinate>({ pixelRatio }),
      clustering: { radiusPx: testFailure ? -1 : 45 }
    })
    const state = adapter.getState()
    const {
      mapListeners,
      engineListeners,
      domListeners,
      observers,
      roots,
      pendingFrames
    } = state.resources
    return {
      manifest,
      presentation,
      adapter: {
        status: state.status,
        reason: state.reason,
        revision: state.revision,
        resources: {
          mapListeners,
          engineListeners,
          domListeners,
          observers,
          roots,
          pendingFrames
        }
      }
    }
  } catch (error) {
    if (!(error instanceof GeoAdapterError)) throw error
    return {
      manifest,
      presentation,
      rejection: { name: error.name, kind: error.kind, message: error.message }
    }
  } finally {
    adapter?.dispose()
  }
}
