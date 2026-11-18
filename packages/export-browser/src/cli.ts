#!/usr/bin/env node
import process from 'node:process'
import { runGraphExportJob } from './job.js'
import {
  publishGraphExport,
  readGraphFile,
  assertNewExportDestination
} from './publication.js'
import { GraphExportJobError, type GraphExportRequest } from './types.js'

const abort = new AbortController()
let interrupted = false
const cancel = () => {
  interrupted = true
  abort.abort(new Error('Export interrupted'))
}
process.on('SIGINT', cancel)
process.on('SIGTERM', cancel)
try {
  const args = process.argv.slice(2)
  const filename = args.shift()
  if (!filename || filename.startsWith('--'))
    throw new GraphExportJobError(
      'INVALID_INPUT',
      'Usage: graphora-export graph.json --out-dir NEW_DIRECTORY [--layout preserve|circular] [--paper a4|letter] [--timeout-ms 10000]'
    )
  const flags = new Map<string, string>()
  while (args.length) {
    const flag = args.shift()!,
      value = args.shift()
    if (
      ![
        '--out-dir',
        '--layout',
        '--paper',
        '--width-mm',
        '--height-mm',
        '--margin-mm',
        '--timeout-ms',
        '--pixel-ratio',
        '--executable-path'
      ].includes(flag) ||
      value === undefined ||
      flags.has(flag)
    )
      throw new GraphExportJobError(
        'INVALID_INPUT',
        'Unknown, duplicate or missing CLI option'
      )
    flags.set(flag, value)
  }
  const output = flags.get('--out-dir')
  if (!output)
    throw new GraphExportJobError(
      'INVALID_INPUT',
      '--out-dir must name a new directory'
    )
  await assertNewExportDestination(output)
  const request: GraphExportRequest = {
    graphJson: await readGraphFile(filename),
    layout: (flags.get('--layout') ??
      'preserve') as GraphExportRequest['layout'],
    pixelRatio: flags.has('--pixel-ratio')
      ? Number(flags.get('--pixel-ratio'))
      : undefined,
    paper: {
      preset: flags.get('--paper') as 'a4' | 'letter' | undefined,
      widthMm: flags.has('--width-mm')
        ? Number(flags.get('--width-mm'))
        : undefined,
      heightMm: flags.has('--height-mm')
        ? Number(flags.get('--height-mm'))
        : undefined,
      marginMm: flags.has('--margin-mm')
        ? Number(flags.get('--margin-mm'))
        : undefined
    }
  }
  const result = await runGraphExportJob(request, {
    signal: abort.signal,
    timeoutMs: flags.has('--timeout-ms')
      ? Number(flags.get('--timeout-ms'))
      : undefined,
    executablePath: flags.get('--executable-path')
  })
  await publishGraphExport(result, output, abort.signal)
  process.stdout.write(
    `${JSON.stringify({ output, files: result.manifest.files })}\n`
  )
} catch (error) {
  const known = error instanceof GraphExportJobError
  process.stderr.write(
    `${known ? error.code : 'EXPORT_FAILED'}: ${known ? error.message : 'Graph export failed'}\n`
  )
  process.exitCode = interrupted ? 130 : 1
} finally {
  process.off('SIGINT', cancel)
  process.off('SIGTERM', cancel)
}
