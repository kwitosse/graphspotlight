// Offline only: exact frozen artifact, no server/browser/network or dependencies.
import { SourceMap } from 'node:module'
import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'
import { artifactProof } from './incremental-diagnostic-provenance.mjs'

const [rawFile, artifactDirectory, ...extra] = process.argv.slice(2)
if (!rawFile || !artifactDirectory || extra.length)
  throw new Error(
    'Use: node scripts/map-native-attribution.mjs RAW.jsonl ARTIFACT_DIRECTORY'
  )
if (statSync(rawFile).size > 16 * 1024 * 1024)
  throw new Error('Raw diagnostic exceeds 16MiB offline input bound')
const rows = readFileSync(rawFile, 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))
const diagnostics = rows.filter(
  (row) => row.kind === 'single-incremental-diagnostic'
)
if (diagnostics.length !== 1)
  throw new Error('Expected exactly one diagnostic record')
const raw = diagnostics[0]
const root = path.resolve(artifactDirectory)
const actual = artifactProof(root)
if (actual.sha256 !== raw.artifact?.sha256)
  throw new Error('Artifact bytes differ from the recorded diagnostic freeze')
const attribution = raw.result?.nativeAttribution
if (
  !attribution?.enabled ||
  !Array.isArray(attribution.samples) ||
  attribution.samples.length > 192
)
  throw new Error('Missing or oversized bounded native attribution')
const maps = new Map()
function mapFrame(frame) {
  const match = frame.match(/(https?:\/\/[^\s()]+):(\d+):(\d+)\)?$/)
  if (!match) return { raw: frame, mapped: null }
  const url = new URL(match[1])
  if (url.hostname !== '127.0.0.1') return { raw: frame, mapped: null }
  const relative = decodeURIComponent(url.pathname).replace(/^\//, '')
  const file = path.resolve(root, relative)
  if (
    !file.startsWith(root + path.sep) ||
    !actual.files[relative] ||
    !actual.files[relative + '.map']
  )
    return { raw: frame, mapped: null }
  if (!maps.has(relative)) {
    maps.set(
      relative,
      new SourceMap(JSON.parse(readFileSync(file + '.map', 'utf8')))
    )
  }
  // V8 stack coordinates are one-based. SourceMap.findEntry takes zero-based offsets.
  const entry = maps
    .get(relative)
    .findEntry(Number(match[2]) - 1, Number(match[3]) - 1)
  return {
    raw: frame,
    generatedFile: relative,
    mapped:
      entry.originalSource === undefined
        ? null
        : {
            source: entry.originalSource,
            line: entry.originalLine + 1,
            column: entry.originalColumn + 1,
            name: entry.name ?? null
          }
  }
}
const samples = attribution.samples.map((sample) => {
  if (
    typeof sample.stack !== 'string' ||
    sample.stack.length > 2048 ||
    sample.stack.split('\n').length > 8
  )
    throw new Error('Sample exceeds declared stack bounds')
  return {
    render: sample.render,
    renderer: sample.renderer,
    ordinal: sample.ordinal,
    frames: sample.stack.split('\n').map(mapFrame)
  }
})
process.stdout.write(
  JSON.stringify({
    kind: 'offline-native-attribution-map',
    node: process.version,
    sourceRevision: raw.build.sourceRevision,
    runtimeBase: raw.build.runtimeBase,
    artifactSha256: actual.sha256,
    controlsPassed: raw.result.controlsPassed,
    attributionControl: attribution.control,
    capped: attribution.capped,
    samples,
    limitations:
      'Deterministic caller samples only, not proportional frequency, CPU time, cache misses or timing acceptance. Unmapped frames retained. Never sum overlapping intervals.'
  }) + '\n'
)
