import { runGraphExportJob as run } from './job-runtime.js'
import type {
  GraphExportRequest,
  GraphExportOptions,
  GraphExportResult
} from './types.js'

/** Run an explicit packaged Chromium job. Import alone never loads Playwright. */
export function runGraphExportJob(
  request: GraphExportRequest,
  options?: GraphExportOptions
): Promise<GraphExportResult> {
  return run(request, options)
}
