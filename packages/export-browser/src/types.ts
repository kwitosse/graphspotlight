import type { GraphId, RawGraph } from '@graphspotlight/core'

export const GRAPH_EXPORT_LIMITS = Object.freeze({
  inputBytes: 1048576,
  depth: 32,
  nodes: 2000,
  edges: 6000,
  labelUnits: 128000,
  labelUnitsEach: 4096,
  dimension: 8192,
  pixels: 16000000,
  svgBytes: 4194304,
  svgElements: 30000,
  fileBytes: 20971520,
  totalBytes: 33554432,
  timeoutMs: 30000
})
export type GraphExportFormat = 'png' | 'svg' | 'pdf'
export type GraphExportPhase =
  'launching' | 'connecting' | 'rendering' | 'printing' | 'complete'
export interface GraphExportPaper {
  readonly preset?: 'a4' | 'letter'
  readonly widthMm?: number
  readonly heightMm?: number
  readonly marginMm?: number
}
export interface GraphExportStyle {
  readonly nodeRadius?: number
  readonly fontSize?: number
  readonly nodeFill?: string
  readonly edgeStroke?: string
  readonly backgroundColor?: string
}
export interface GraphExportRequest {
  readonly graphJson: string
  readonly formats?: readonly GraphExportFormat[]
  readonly layout?: 'preserve' | 'circular'
  readonly scope?: 'graph' | 'selection'
  readonly nodeIds?: readonly GraphId[]
  readonly edgeIds?: readonly GraphId[]
  readonly pixelRatio?: number
  readonly padding?: number
  readonly paper?: GraphExportPaper
  readonly style?: GraphExportStyle
}
export interface GraphExportOptions {
  readonly signal?: AbortSignal
  readonly timeoutMs?: number
  readonly executablePath?: string
  /** Synchronous progress notification; payloads never include graph data. */
  readonly onPhase?: (phase: GraphExportPhase) => void
}
export interface GraphExportArtifact {
  readonly format: GraphExportFormat
  readonly bytes: Uint8Array
  readonly sha256: string
}
export interface GraphExportManifest {
  readonly schemaVersion: 1
  readonly inputSha256: string
  readonly browserVersion: string
  readonly nodeCount: number
  readonly edgeCount: number
  readonly networkRequests: number
  readonly fonts: {
    readonly policy: 'system-sans'
    readonly requested: readonly string[]
    readonly readiness: 'loaded'
  }
  readonly png: {
    readonly width: number
    readonly height: number
    readonly pixelRatio: number
    readonly scope: string
    readonly empty: boolean
  } | null
  readonly svg: {
    readonly width: number
    readonly height: number
    readonly viewBox: readonly number[]
    readonly scope: string
    readonly empty: boolean
    readonly omittedLayerIds: readonly string[]
    readonly containsRasterImages: boolean
  } | null
  readonly pdf: {
    readonly widthMm: number
    readonly heightMm: number
    readonly marginMm: number
    readonly pagination: 'single-page-fit'
    readonly sourceSvgSha256: string
  } | null
  readonly files: readonly {
    readonly format: GraphExportFormat
    readonly bytes: number
    readonly sha256: string
  }[]
}
export interface GraphExportResult {
  readonly artifacts: readonly GraphExportArtifact[]
  readonly manifest: GraphExportManifest
}
export class GraphExportJobError extends Error {
  readonly cleanupErrors: readonly unknown[]
  constructor(
    readonly code:
      | 'INVALID_INPUT'
      | 'BUSY'
      | 'ABORTED'
      | 'TIMEOUT'
      | 'BROWSER_UNAVAILABLE'
      | 'EXPORT_FAILED'
      | 'NETWORK_BLOCKED'
      | 'OUTPUT_LIMIT'
      | 'CLEANUP_FAILED',
    message: string,
    options?: { cause?: unknown; cleanupErrors?: readonly unknown[] }
  ) {
    super(message, { cause: options?.cause })
    this.name = 'GraphExportJobError'
    this.cleanupErrors = Object.freeze([...(options?.cleanupErrors ?? [])])
  }
}

/** Internal, structured-clone input to the trusted packaged page. */
export interface NormalizedExportRequest {
  readonly inputSha256: string
  readonly graph: RawGraph
  readonly formats: readonly GraphExportFormat[]
  readonly layout: 'preserve' | 'circular'
  readonly scope: 'graph' | 'selection'
  readonly nodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
  readonly pixelRatio: number
  readonly padding: number
  readonly paper: {
    readonly widthMm: number
    readonly heightMm: number
    readonly marginMm: number
  }
  readonly style: Required<GraphExportStyle>
}
export interface ExportPageResult {
  readonly pngDataUrl: string | null
  readonly svgMarkup: string | null
  readonly png: GraphExportManifest['png']
  readonly svg: GraphExportManifest['svg']
  readonly fontFamilies: readonly string[]
}
