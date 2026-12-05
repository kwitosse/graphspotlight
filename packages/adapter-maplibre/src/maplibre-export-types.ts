import type {
  GraphImageAssetFallback,
  GraphImageExportType
} from '@graphspotlight/renderer'
import type { GeoPresentationRevision } from './maplibre-types.js'

/**
 * The host's evidence about map sources for the current style.
 * Use `unknown` while evidence is missing or the sources are still loading.
 */
export type GeoCompositeSourceReadiness = 'ready' | 'failed' | 'unknown'

/**
 * Composite map export: one MapLibre frame plus the Graphora overlay of the
 * same presentation revision and an explicit attribution strip.
 *
 * The app-owned map is never recreated and its camera is never changed. The
 * WebGL drawing buffer is read inside the host `render` event, so maps do not
 * need `preserveDrawingBuffer`.
 */
export interface GeoCompositeExportOptions {
  /**
   * Attribution lines drawn into the image. Omitted: collected from the
   * current style's source `attribution` strings (HTML tags removed). An empty
   * array explicitly declares that no attribution is required. When omitted
   * and the style declares none, the export fails with
   * `geo-export-attribution-missing`.
   */
  readonly attribution?: readonly string[]
  /**
   * Application lines (for example data or library credits) appended after
   * the style's source attribution. Style attribution is still required.
   * Cannot be combined with `attribution`.
   */
  readonly additionalAttribution?: readonly string[]
  /** Upper bound for waiting on style, tiles and a current overlay frame. Default 10000 ms, max 60000 ms. */
  readonly timeoutMs?: number
  /** Maximum output width/height in device pixels. Default and ceiling 8192 (the renderer's bitmap ceiling). */
  readonly maxDimension?: number
  /** Maximum output pixel count. Default and ceiling 32000000. */
  readonly maxPixels?: number
  /** Cancels a pending capture with `geo-export-aborted`. */
  readonly signal?: AbortSignal
}

export interface GeoCompositeExport {
  readonly kind: 'composite'
  readonly type: Extract<GraphImageExportType, 'image/png'>
  readonly dataUrl: string
  /** Device-pixel size; equals the map canvas backing store. */
  readonly width: number
  readonly height: number
  /** CSS-pixel size of the exported map view. */
  readonly displayWidth: number
  readonly displayHeight: number
  readonly pixelRatio: number
  readonly attribution: readonly string[]
  /** Presentation revision the map frame and overlay belong to. */
  readonly revision: GeoPresentationRevision
  readonly camera: Readonly<{
    longitude: number
    latitude: number
    zoom: number
  }>
  /** Active overlay layers not representable in a bitmap (for example HTML). */
  readonly omittedLayerIds?: readonly string[]
  readonly assetFallbacks?: readonly GraphImageAssetFallback[]
  /** Time spent waiting for a complete, current frame. Diagnostic only. */
  readonly waitMs: number
}

export type GeoCompositeExportUnavailableReason =
  | 'disabled'
  | 'disposed'
  | 'not-ready'
  | 'context-lost'
  | 'missing-tiles'
  | 'no-2d-canvas'

export type GeoCompositeExportCapability =
  | Readonly<{ status: 'available'; scope: 'map+graph+attribution' }>
  | Readonly<{
      status: 'unavailable'
      reason: GeoCompositeExportUnavailableReason
      detail: string
    }>
