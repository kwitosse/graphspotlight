import type { GraphId } from '@graphspotlight/core'
import type { ScreenPoint, WorldPoint } from './viewport.js'

export type GraphAnnotationAnchor =
  | { readonly type: 'node' | 'edge'; readonly id: GraphId }
  | { readonly type: 'world'; readonly position: WorldPoint }
export interface GraphAnnotation {
  readonly id: string
  readonly text: string
  readonly anchor: GraphAnnotationAnchor
  readonly screenOffset?: ScreenPoint
}
export interface GraphAnnotationsDocument {
  readonly version: 1
  readonly annotations: readonly GraphAnnotation[]
}
export interface GraphAnnotationsState {
  readonly revision: number
  readonly annotations: readonly GraphAnnotation[]
}
export interface GraphAnnotationLimits {
  readonly maxAnnotations?: number
  readonly maxTextLength?: number
  readonly maxTotalTextLength?: number
  readonly maxDocumentLength?: number
}
export interface GraphAnnotations {
  getState(): GraphAnnotationsState
  replace(annotations: readonly GraphAnnotation[]): GraphAnnotationsState
  upsert(annotation: GraphAnnotation): GraphAnnotationsState
  remove(id: string): boolean
  subscribe(listener: (state: GraphAnnotationsState) => void): () => void
  capture(): GraphAnnotationsDocument
}
export class GraphAnnotationPublicationError extends AggregateError {
  constructor(
    readonly committedRevision: number,
    errors: readonly unknown[]
  ) {
    super(
      errors,
      `Annotation revision ${committedRevision} committed; observer notification failed.`
    )
    this.name = 'GraphAnnotationPublicationError'
  }
}

/** Annotation-specific limits, not restrictions on the graph's coordinate model. */
export const GRAPH_ANNOTATION_WORLD_LIMIT = 1e8
export const GRAPH_ANNOTATION_OFFSET_LIMIT = 1e4

export function annotationRecord(
  value: unknown,
  keys: readonly string[]
): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null)
  )
    throw new TypeError('Annotations require plain data objects.')
  const descriptors = Object.getOwnPropertyDescriptors(value)
  if (
    Reflect.ownKeys(value).some(
      (key) => typeof key !== 'string' || !keys.includes(key)
    ) ||
    Object.values(descriptors).some(
      (entry) => !('value' in entry) || !entry.enumerable
    )
  )
    throw new TypeError('Unknown annotation fields or non-data properties.')
  const data: Record<string, unknown> = Object.create(null)
  for (const [key, descriptor] of Object.entries(descriptors))
    data[key] = descriptor.value
  return data
}
function dataArray(value: unknown, maximum: number): readonly unknown[] {
  if (
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype ||
    value.length > maximum
  )
    throw new RangeError(
      'Annotation array exceeds its limit or is not a plain array.'
    )
  const keys = Reflect.ownKeys(value)
  if (
    keys.length !== value.length + 1 ||
    keys.some(
      (key) =>
        key !== 'length' &&
        (typeof key !== 'string' ||
          !/^(0|[1-9]\d*)$/.test(key) ||
          Number(key) >= value.length)
    ) ||
    Object.values(Object.getOwnPropertyDescriptors(value)).some(
      (entry) => !('value' in entry)
    )
  )
    throw new TypeError(
      'Annotation arrays must contain only dense data entries.'
    )
  return value
}
function boundedPoint(value: unknown, maximum: number): ScreenPoint {
  const input = annotationRecord(value, ['x', 'y'])
  if (
    typeof input.x !== 'number' ||
    typeof input.y !== 'number' ||
    !Number.isFinite(input.x) ||
    !Number.isFinite(input.y) ||
    Math.abs(input.x) > maximum ||
    Math.abs(input.y) > maximum
  )
    throw new RangeError(
      'Annotation coordinates exceed their finite coordinate limit.'
    )
  return Object.freeze({ x: input.x, y: input.y })
}
function annotationId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 256)
    throw new TypeError(
      'Annotation IDs must be nonempty strings of at most 256 code units.'
    )
  return value
}
function limits(
  input: GraphAnnotationLimits = {}
): Required<GraphAnnotationLimits> {
  const record = annotationRecord(input, [
    'maxAnnotations',
    'maxTextLength',
    'maxTotalTextLength',
    'maxDocumentLength'
  ])
  const result = {
    maxAnnotations: 200,
    maxTextLength: 8192,
    maxTotalTextLength: 262144,
    maxDocumentLength: 2000000
  }
  const maximum = {
    maxAnnotations: 2000,
    maxTextLength: 65536,
    maxTotalTextLength: 1048576,
    maxDocumentLength: 8000000
  }
  for (const key of Object.keys(result) as (keyof typeof result)[]) {
    const value = record[key] === undefined ? result[key] : record[key]
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > maximum[key]
    )
      throw new RangeError(`Invalid annotation ${key}.`)
    result[key] = value
  }
  return Object.freeze(result)
}
function copyAnnotations(
  input: unknown,
  config: Required<GraphAnnotationLimits>
): readonly GraphAnnotation[] {
  const values = dataArray(input, config.maxAnnotations),
    ids = new Set<string>()
  let totalText = 0,
    documentLength = 32
  if (documentLength > config.maxDocumentLength)
    throw new RangeError('Annotation document budget is too small.')
  const copied = values.map((value): GraphAnnotation => {
    const item = annotationRecord(value, [
      'id',
      'text',
      'anchor',
      'screenOffset'
    ])
    const id = annotationId(item.id)
    if (ids.has(id)) throw new TypeError('Duplicate annotation ID.')
    ids.add(id)
    if (
      typeof item.text !== 'string' ||
      item.text.length > config.maxTextLength
    )
      throw new RangeError('Invalid or oversized annotation text.')
    totalText += item.text.length
    if (totalText > config.maxTotalTextLength)
      throw new RangeError('Total annotation text limit exceeded.')
    const raw = annotationRecord(item.anchor, ['type', 'id', 'position'])
    let anchor: GraphAnnotationAnchor
    if (raw.type === 'world') {
      if (Object.hasOwn(raw, 'id'))
        throw new TypeError('World anchors cannot contain owner IDs.')
      anchor = Object.freeze({
        type: 'world',
        position: boundedPoint(raw.position, GRAPH_ANNOTATION_WORLD_LIMIT)
      })
    } else if (raw.type === 'node' || raw.type === 'edge') {
      if (
        Object.hasOwn(raw, 'position') ||
        !(
          typeof raw.id === 'string' ||
          (typeof raw.id === 'number' && Number.isFinite(raw.id))
        )
      )
        throw new TypeError('Invalid source annotation owner.')
      // Core IDs canonicalize through String(id); an empty string remains valid.
      anchor = Object.freeze({ type: raw.type, id: String(raw.id) })
    } else throw new TypeError('Unknown annotation anchor type.')
    documentLength +=
      512 +
      6 *
        (id.length +
          item.text.length +
          (anchor.type === 'world' ? 0 : String(anchor.id).length))
    if (documentLength > config.maxDocumentLength)
      throw new RangeError('Annotation document budget exceeded.')
    return Object.freeze({
      id,
      text: item.text,
      anchor,
      ...(Object.hasOwn(item, 'screenOffset')
        ? {
            screenOffset: boundedPoint(
              item.screenOffset,
              GRAPH_ANNOTATION_OFFSET_LIMIT
            )
          }
        : {})
    })
  })
  return Object.freeze(copied)
}
function parse(
  input: unknown,
  config: Required<GraphAnnotationLimits>
): GraphAnnotationsDocument {
  if (typeof input === 'string') {
    if (input.length > config.maxDocumentLength)
      throw new RangeError('Annotation JSON input exceeds its pre-parse limit.')
    input = JSON.parse(input)
  }
  const document = annotationRecord(input, ['version', 'annotations'])
  if (document.version !== 1)
    throw new TypeError('Unsupported annotation document version.')
  return Object.freeze({
    version: 1,
    annotations: copyAnnotations(document.annotations, config)
  })
}

/**
 * Validates stored annotations and returns an immutable document. Throws for
 * invalid input.
 */
export function parseGraphAnnotations(
  input: unknown,
  options: GraphAnnotationLimits = {}
): GraphAnnotationsDocument {
  return parse(input, limits(options))
}

/**
 * Creates a registry of notes on the graph. It validates every change and
 * notifies its listeners.
 */
export function createGraphAnnotations(
  input: unknown = { version: 1, annotations: [] },
  options: GraphAnnotationLimits = {}
): GraphAnnotations {
  const config = limits(options)
  let state: GraphAnnotationsState = Object.freeze({
    revision: 0,
    annotations: parse(input, config).annotations
  })
  let notifying = false
  const listeners = new Set<{
    listener: (state: GraphAnnotationsState) => void
  }>()
  const mutable = () => {
    if (notifying)
      throw new Error(
        'Annotation mutation during observer notification is not allowed.'
      )
  }
  const publish = (annotations: readonly GraphAnnotation[]) => {
    if (!Number.isSafeInteger(state.revision + 1))
      throw new RangeError('Annotation revision exhausted.')
    state = Object.freeze({ revision: state.revision + 1, annotations })
    const errors: unknown[] = []
    notifying = true
    try {
      for (const entry of [...listeners]) {
        if (!listeners.has(entry)) continue
        try {
          entry.listener(state)
        } catch (error) {
          errors.push(error)
        }
      }
    } finally {
      notifying = false
    }
    if (errors.length)
      throw new GraphAnnotationPublicationError(state.revision, errors)
    return state
  }
  return Object.freeze({
    getState: () => state,
    capture: () =>
      Object.freeze({ version: 1 as const, annotations: state.annotations }),
    replace: (values: readonly GraphAnnotation[]) => {
      mutable()
      return publish(copyAnnotations(values, config))
    },
    upsert: (annotation: GraphAnnotation) => {
      mutable()
      // Validate the incoming object before reading its ID; accessors never run.
      const copied = copyAnnotations([annotation], config)[0]
      const index = state.annotations.findIndex((item) => item.id === copied.id)
      const next = [...state.annotations]
      if (index === -1) next.push(copied)
      else next[index] = copied
      return publish(copyAnnotations(next, config))
    },
    remove: (id: string) => {
      mutable()
      annotationId(id)
      const next = state.annotations.filter((item) => item.id !== id)
      if (next.length === state.annotations.length) return false
      publish(Object.freeze(next))
      return true
    },
    subscribe: (listener: (state: GraphAnnotationsState) => void) => {
      if (typeof listener !== 'function' || listeners.size >= 64)
        throw new RangeError(
          'Annotation subscriptions require a function; limit is 64.'
        )
      const entry = { listener }
      listeners.add(entry)
      return () => {
        listeners.delete(entry)
      }
    }
  })
}
