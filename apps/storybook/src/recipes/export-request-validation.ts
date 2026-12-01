import {
  GRAPH_EXPORT_LIMITS,
  GraphExportJobError,
  runGraphExportJob,
  type GraphExportRequest
} from '@graphspotlight/export-browser'

/** Both examples stop before a Chromium process can start. Run in Node.js. */
export async function inspectExportRequest(mode: 'invalid' | 'aborted') {
  const controller = new AbortController()
  if (mode === 'aborted') {
    controller.abort(
      new GraphExportJobError(
        'ABORTED',
        'The caller withdrew this export request.',
        {
          cause: new Error('The export filter changed while queued.'),
          cleanupErrors: [
            new Error('The dimmed preview observer was already disposed.')
          ]
        }
      )
    )
  }
  const request: GraphExportRequest = {
    graphJson:
      mode === 'invalid' ? '{"nodes":false}' : '{"nodes":[{"id":"gateway"}]}',
    formats: ['svg'],
    layout: 'circular'
  }
  const phases: string[] = []
  try {
    await runGraphExportJob(request, {
      signal: controller.signal,
      onPhase: (phase) => {
        phases.push(phase)
      }
    })
    throw new Error('Expected export to stop before launch.')
  } catch (error) {
    if (!(error instanceof GraphExportJobError)) throw error
    return {
      code: error.code,
      cleanupIssues: error.cleanupErrors.length,
      callerReason:
        controller.signal.reason instanceof GraphExportJobError
          ? controller.signal.reason.message
          : undefined,
      callerCause:
        controller.signal.reason?.cause instanceof Error
          ? controller.signal.reason.cause.message
          : undefined,
      callerCleanupIssues:
        controller.signal.reason instanceof GraphExportJobError
          ? controller.signal.reason.cleanupErrors.length
          : 0,
      phases,
      inputByteLimit: GRAPH_EXPORT_LIMITS.inputBytes
    }
  }
}
