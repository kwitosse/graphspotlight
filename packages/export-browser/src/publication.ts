import {
  lstat,
  mkdir,
  mkdtemp,
  rename,
  rm,
  writeFile,
  open
} from 'node:fs/promises'
import path from 'node:path'
import { constants } from 'node:fs'
import {
  GRAPH_EXPORT_LIMITS as L,
  GraphExportJobError,
  type GraphExportResult
} from './types.js'

function aborted(signal?: AbortSignal): void {
  if (signal?.aborted)
    throw new GraphExportJobError(
      'ABORTED',
      'Graph export publication was aborted',
      { cause: signal.reason }
    )
}
export async function assertNewExportDestination(
  destination: string
): Promise<void> {
  try {
    await lstat(destination)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
  throw new GraphExportJobError(
    'INVALID_INPUT',
    'Export destination already exists'
  )
}

/** Bounded UTF-8 input read, including files that grow after an initial stat. */
export async function readGraphFile(filename: string): Promise<string> {
  const file = await open(filename, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    if (!(await file.stat()).isFile())
      throw new GraphExportJobError(
        'INVALID_INPUT',
        'Graph JSON input must be a regular file'
      )
    const bytes = new Uint8Array(L.inputBytes + 1)
    let used = 0
    while (used < bytes.length) {
      const result = await file.read(bytes, used, bytes.length - used, null)
      if (result.bytesRead === 0) break
      used += result.bytesRead
    }
    if (used > L.inputBytes)
      throw new GraphExportJobError(
        'INVALID_INPUT',
        'Graph JSON exceeds input byte bound'
      )
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(
        bytes.subarray(0, used)
      )
    } catch (cause) {
      throw new GraphExportJobError(
        'INVALID_INPUT',
        'Graph JSON must be UTF-8',
        { cause }
      )
    }
  } finally {
    await file.close()
  }
}

/** Stage a complete result; callers must own a fresh output name, without foreign writers. */
export async function publishGraphExport(
  result: GraphExportResult,
  target: string,
  signal?: AbortSignal
): Promise<void> {
  const destination = path.resolve(target)
  await assertNewExportDestination(destination)
  aborted(signal)
  await mkdir(path.dirname(destination), { recursive: true })
  const staging = await mkdtemp(
    path.join(path.dirname(destination), '.graphora-export-')
  )
  let published = false
  try {
    for (const artifact of result.artifacts) {
      aborted(signal)
      if (!['png', 'svg', 'pdf'].includes(artifact.format))
        throw new GraphExportJobError(
          'INVALID_INPUT',
          'Unsupported artifact format'
        )
      await writeFile(
        path.join(staging, `graph.${artifact.format}`),
        artifact.bytes,
        { flag: 'wx' }
      )
    }
    await writeFile(
      path.join(staging, 'manifest.json'),
      `${JSON.stringify(result.manifest, null, 2)}\n`,
      { flag: 'wx' }
    )
    aborted(signal)
    await assertNewExportDestination(destination)
    await rename(staging, destination)
    published = true
    aborted(signal)
  } catch (error) {
    try {
      await rm(published ? destination : staging, {
        recursive: true,
        force: true
      })
    } catch (cleanupError) {
      throw new GraphExportJobError(
        error instanceof GraphExportJobError ? error.code : 'EXPORT_FAILED',
        'Export publication failed and cleanup was incomplete',
        { cause: error, cleanupErrors: [cleanupError] }
      )
    }
    throw error
  }
}
