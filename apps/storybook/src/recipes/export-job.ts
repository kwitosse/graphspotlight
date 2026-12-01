import {
  GRAPH_EXPORT_LIMITS,
  runGraphExportJob,
  type GraphExportFormat,
  type GraphExportPhase,
  type GraphExportRequest
} from '@graphspotlight/export-browser'

/** Node.js entry point. The caller supplies the path of a supported local Chromium. */
export async function inspectExportFormats(
  executablePath: string,
  signal = new AbortController().signal,
  paper: 'custom' | 'a4' | 'letter' = 'custom'
) {
  const formats: readonly GraphExportFormat[] = ['png', 'svg', 'pdf']
  const request: GraphExportRequest = {
    graphJson: JSON.stringify({
      nodes: [
        { id: 'api', label: 'API', position: { x: -70, y: 0 } },
        { id: 'storage', label: 'Storage', position: { x: 90, y: 0 } },
        { id: 'audit', label: 'Audit', position: { x: 0, y: 75 } }
      ],
      edges: [
        { id: 'replicate', source: 'api', target: 'storage' },
        { id: 'events', source: 'api', target: 'audit' }
      ]
    }),
    formats,
    layout: 'preserve',
    scope: 'selection',
    nodeIds: ['api', 'storage'],
    edgeIds: ['replicate'],
    pixelRatio: 2,
    padding: 18,
    paper:
      paper === 'custom'
        ? { widthMm: 150, heightMm: 105, marginMm: 8 }
        : { preset: paper, marginMm: 8 },
    style: {
      nodeRadius: 24,
      fontSize: 14,
      nodeFill: '#334e8d',
      edgeStroke: '#435873',
      backgroundColor: '#f6f8ff'
    }
  }
  const phases: GraphExportPhase[] = []
  const exported = await runGraphExportJob(request, {
    executablePath,
    signal,
    timeoutMs: 18000,
    onPhase: (phase) => phases.push(phase)
  })
  const { artifacts, manifest } = exported
  const {
    schemaVersion,
    inputSha256,
    browserVersion,
    nodeCount,
    edgeCount,
    networkRequests,
    fonts,
    png,
    svg,
    pdf,
    files
  } = manifest
  return {
    phases,
    limits: {
      nestingDepth: GRAPH_EXPORT_LIMITS.depth,
      imageDimension: GRAPH_EXPORT_LIMITS.dimension,
      nodes: GRAPH_EXPORT_LIMITS.nodes,
      edges: GRAPH_EXPORT_LIMITS.edges,
      formatBytes: GRAPH_EXPORT_LIMITS.fileBytes,
      labelUnits: GRAPH_EXPORT_LIMITS.labelUnits,
      labelUnitsEach: GRAPH_EXPORT_LIMITS.labelUnitsEach,
      svgBytes: GRAPH_EXPORT_LIMITS.svgBytes,
      imagePixels: GRAPH_EXPORT_LIMITS.pixels,
      vectorElements: GRAPH_EXPORT_LIMITS.svgElements,
      totalBytes: GRAPH_EXPORT_LIMITS.totalBytes,
      timeoutMs: GRAPH_EXPORT_LIMITS.timeoutMs
    },
    manifest: {
      schemaVersion,
      inputSha256,
      browserIdentified: browserVersion.length > 0,
      nodeCount,
      edgeCount,
      networkRequests,
      fonts: {
        policy: fonts.policy,
        requested: fonts.requested,
        readiness: fonts.readiness
      },
      png: png && {
        width: png.width,
        height: png.height,
        pixelRatio: png.pixelRatio,
        scope: png.scope,
        empty: png.empty
      },
      svg: svg && {
        width: svg.width,
        height: svg.height,
        viewBox: svg.viewBox,
        scope: svg.scope,
        empty: svg.empty,
        omittedLayerIds: svg.omittedLayerIds,
        containsRasterImages: svg.containsRasterImages
      },
      pdf: pdf && {
        widthMm: pdf.widthMm,
        heightMm: pdf.heightMm,
        marginMm: pdf.marginMm,
        pagination: pdf.pagination,
        sourceSvgSha256: pdf.sourceSvgSha256
      },
      files: files.map(({ format, bytes, sha256 }) => ({
        format,
        bytes,
        sha256
      }))
    },
    artifacts: artifacts.map(({ format, bytes, sha256 }) => ({
      format,
      byteLength: bytes.byteLength,
      sha256
    }))
  }
}
