import { createHash } from 'node:crypto'
import { parseRawGraphJson, type GraphId } from '@graphspotlight/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'
import {
  GRAPH_EXPORT_LIMITS as L,
  GraphExportJobError,
  type GraphExportRequest,
  type NormalizedExportRequest
} from './types.js'

function invalid(message: string): never {
  throw new GraphExportJobError('INVALID_INPUT', message)
}
function object(
  input: unknown,
  keys: readonly string[]
): Record<string, unknown> {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input))
  )
    invalid('Expected a plain export options object')
  for (const key of Reflect.ownKeys(input))
    if (typeof key !== 'string' || !keys.includes(key))
      invalid(
        `Unknown export option ${JSON.stringify(String(key))}. Allowed: ${keys.join(', ')}.`
      )
  return input as Record<string, unknown>
}
function finite(input: unknown, minimum: number, maximum: number): number {
  if (
    typeof input !== 'number' ||
    !Number.isFinite(input) ||
    input < minimum ||
    input > maximum
  )
    invalid('Numeric export option outside its allowed range')
  return input
}
function ids(input: unknown, maximum: number): readonly GraphId[] {
  if (
    !Array.isArray(input) ||
    input.length > maximum ||
    input.some((id) =>
      typeof id === 'string'
        ? id.length > 4096
        : typeof id !== 'number' || !Number.isFinite(id)
    )
  )
    invalid('Invalid bounded selection IDs')
  if (input.reduce((sum, id) => sum + String(id).length, 0) > L.labelUnits)
    invalid('Selection IDs exceed text bound')
  return Object.freeze([...input])
}
function color(input: unknown): string {
  if (typeof input !== 'string' || !/^#[0-9a-f]{6}$/i.test(input))
    invalid('Export colors require #RRGGBB')
  return input
}

/** Reject bounded JSON/options before any browser import or launch. */
export function validateExportRequest(
  input: GraphExportRequest
): NormalizedExportRequest {
  const request = object(input, [
    'graphJson',
    'formats',
    'layout',
    'scope',
    'nodeIds',
    'edgeIds',
    'pixelRatio',
    'padding',
    'paper',
    'style'
  ])
  const json = request.graphJson
  if (
    typeof json !== 'string' ||
    json.length > L.inputBytes ||
    new TextEncoder().encode(json).byteLength > L.inputBytes
  )
    invalid('Graph JSON exceeds the 1 MiB input bound')
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch (cause) {
    throw new GraphExportJobError('INVALID_INPUT', 'Invalid graph JSON', {
      cause
    })
  }
  const stack = [{ value: parsed, depth: 0 }]
  while (stack.length) {
    const { value, depth } = stack.pop()!
    if (depth > L.depth) invalid('Graph JSON exceeds nesting bound')
    if (typeof value === 'number' && !Number.isFinite(value))
      invalid('JSON numeric values must be finite')
    if (value !== null && typeof value === 'object')
      for (const child of Object.values(value))
        stack.push({ value: child, depth: depth + 1 })
  }
  let graph
  try {
    graph = parseRawGraphJson(json)
  } catch (cause) {
    throw new GraphExportJobError('INVALID_INPUT', 'Invalid Graphora graph', {
      cause
    })
  }
  if (graph.nodes.length > L.nodes || (graph.edges?.length ?? 0) > L.edges)
    invalid('Graph exceeds node/edge bounds')
  let units = 0
  for (const item of [...graph.nodes, ...(graph.edges ?? [])]) {
    if (Object.hasOwn(item.attributes ?? {}, GRAPHORA_STYLE_ATTRIBUTE))
      invalid(
        'Per-item style attributes are unsupported; use bounded job style options'
      )
    const length = String(item.label ?? '').length
    if (length > L.labelUnitsEach)
      invalid('Graph label exceeds per-label text bound')
    units += length
  }
  if (units > L.labelUnits) invalid('Graph exceeds total label text bound')
  const layout = request.layout ?? 'preserve'
  if (layout !== 'preserve' && layout !== 'circular')
    invalid('Unsupported job layout')
  for (const node of graph.nodes) {
    if (layout === 'preserve' && node.position === undefined)
      invalid('Preserve layout requires positioned nodes')
    if (
      node.position &&
      (Math.abs(node.position.x) > 1e9 || Math.abs(node.position.y) > 1e9)
    )
      invalid('Node position exceeds export coordinate bound')
  }
  const formats = request.formats ?? ['png', 'svg', 'pdf']
  if (
    !Array.isArray(formats) ||
    !formats.length ||
    formats.length > 3 ||
    new Set(formats).size !== formats.length ||
    formats.some((format) => !['png', 'svg', 'pdf'].includes(format))
  )
    invalid('Expected distinct png/svg/pdf formats')
  const scope = request.scope ?? 'graph'
  if (scope !== 'graph' && scope !== 'selection')
    invalid('Unsupported export scope')
  if (
    scope !== 'selection' &&
    (request.nodeIds !== undefined || request.edgeIds !== undefined)
  )
    invalid('Selection IDs require selection scope')
  const paper = object(request.paper ?? {}, [
    'preset',
    'widthMm',
    'heightMm',
    'marginMm'
  ])
  const custom = paper.widthMm !== undefined || paper.heightMm !== undefined
  if (custom && paper.preset !== undefined)
    invalid('Paper preset and custom dimensions are mutually exclusive')
  if (
    paper.preset !== undefined &&
    paper.preset !== 'a4' &&
    paper.preset !== 'letter'
  )
    invalid('Unsupported paper preset')
  const widthMm = custom
    ? finite(paper.widthMm, 80, 500)
    : paper.preset === 'letter'
      ? 215.9
      : 210
  const heightMm = custom
    ? finite(paper.heightMm, 80, 500)
    : paper.preset === 'letter'
      ? 279.4
      : 297
  const marginMm = finite(paper.marginMm ?? 10, 0, 30)
  if (widthMm <= marginMm * 2 || heightMm <= marginMm * 2)
    invalid('Paper requires positive printable area')
  const style = object(request.style ?? {}, [
    'nodeRadius',
    'fontSize',
    'nodeFill',
    'edgeStroke',
    'backgroundColor'
  ])
  return Object.freeze({
    inputSha256: createHash('sha256').update(json).digest('hex'),
    graph,
    formats: Object.freeze([...formats]),
    layout,
    scope,
    nodeIds: ids(request.nodeIds ?? [], L.nodes),
    edgeIds: ids(request.edgeIds ?? [], L.edges),
    pixelRatio: finite(request.pixelRatio ?? 1, 0.1, 4),
    padding: finite(request.padding ?? 20, 0, 256),
    paper: Object.freeze({ widthMm, heightMm, marginMm }),
    style: Object.freeze({
      nodeRadius: finite(style.nodeRadius ?? 14, 1, 100),
      fontSize: finite(style.fontSize ?? 12, 6, 48),
      nodeFill: color(style.nodeFill ?? '#0f766e'),
      edgeStroke: color(style.edgeStroke ?? '#475569'),
      backgroundColor: color(style.backgroundColor ?? '#ffffff')
    })
  })
}
