import type { GraphId } from '@graphspotlight/core'
import { rejectUnknownKeys } from './unknown-key.js'
import type { ScreenPoint, WorldPoint } from './viewport.js'

export type GraphAnnotationAnchor =
  | { readonly type: 'node' | 'edge'; readonly id: GraphId }
  | { readonly type: 'world'; readonly position: WorldPoint }
/** What an annotation draws besides its text. */
export type GraphAnnotationShape =
  /** A frame around the anchor. Its size is in graph units, so it zooms. */
  | {
      readonly type: 'box'
      readonly size: { readonly width: number; readonly height: number }
    }
  /** An arrow from the anchor to another place. It ends at the edge of a node. */
  | { readonly type: 'arrow'; readonly to: GraphAnnotationAnchor }
  /** An ellipse around the anchor. Its size is in graph units, so it zooms. */
  | {
      readonly type: 'ellipse'
      readonly size: { readonly width: number; readonly height: number }
    }
  /**
   * A line drawn by hand, or an area with corners. The points are in graph units
   * and count from the anchor, so a drawing on a node moves with the node.
   */
  | {
      readonly type: 'freehand' | 'polygon'
      readonly points: readonly WorldPoint[]
    }
  /** A line from the anchor to another place that shows how long it is. */
  | { readonly type: 'distance'; readonly to: GraphAnnotationAnchor }

export interface GraphAnnotation {
  readonly id: string
  readonly text: string
  readonly anchor: GraphAnnotationAnchor
  readonly screenOffset?: ScreenPoint
  /** Draws a box, an arrow, an area, a line or a distance. The text can be empty. */
  readonly shape?: GraphAnnotationShape
  /** Of the shape, or of the paper of a note without one. A hex color. */
  readonly color?: string
  /** The `id` of one of the `types` that the layer and `GraphNotes` get. */
  readonly type?: string
  /** Who wrote it. Your app knows the name. */
  readonly author?: string
  /** When it was written, in milliseconds as from `Date.now()`. */
  readonly createdAt?: number
  /** Defaults to `open`. A note that is `done` gets a check mark. */
  readonly state?: GraphNoteState
  /** Shows a small badge with the number of the note instead of its text. */
  readonly collapsed?: boolean
}
/** Whether something is left to do. */
export type GraphNoteState = 'open' | 'done'
/** A kind of note, for example a question or a risk. */
export interface GraphNoteType {
  readonly id: string
  /** Stands above the text of a note, so that nobody depends on the color. */
  readonly name: string
  /** Of notes without a color of their own. A hex color. */
  readonly color?: string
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
  keys: readonly string[],
  subject: string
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
  rejectUnknownKeys(subject, value, keys)
  if (
    Object.values(descriptors).some(
      (entry) => !('value' in entry) || !entry.enumerable
    )
  )
    throw new TypeError(
      'Annotations must have plain values, without accessors.'
    )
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
  const input = annotationRecord(value, ['x', 'y'], 'An annotation point')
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
function copyAnchor(value: unknown): GraphAnnotationAnchor {
  const raw = annotationRecord(
    value,
    ['type', 'id', 'position'],
    'An annotation anchor'
  )
  if (raw.type === 'world') {
    if (Object.hasOwn(raw, 'id'))
      throw new TypeError('World anchors cannot contain owner IDs.')
    return Object.freeze({
      type: 'world',
      position: boundedPoint(raw.position, GRAPH_ANNOTATION_WORLD_LIMIT)
    })
  }
  if (raw.type !== 'node' && raw.type !== 'edge')
    throw new TypeError('Unknown annotation anchor type.')
  if (
    Object.hasOwn(raw, 'position') ||
    !(
      typeof raw.id === 'string' ||
      (typeof raw.id === 'number' && Number.isFinite(raw.id))
    )
  )
    throw new TypeError('Invalid source annotation owner.')
  // Core IDs canonicalize through String(id); an empty string remains valid.
  return Object.freeze({ type: raw.type, id: String(raw.id) })
}
/** The most that a point takes in JSON. */
const POINT_LENGTH = 64
const NAME_LENGTH = 256
/** The largest time that a `Date` can hold. */
const TIME_LIMIT = 8.64e15
const anchorLength = (anchor: GraphAnnotationAnchor) =>
  anchor.type === 'world' ? 0 : String(anchor.id).length

/** What each kind of shape has besides its type. */
const SHAPE_FIELDS = {
  box: 'size',
  ellipse: 'size',
  arrow: 'to',
  distance: 'to',
  freehand: 'points',
  polygon: 'points'
} as const

function copyShape(
  value: unknown,
  maximumPoints: number
): GraphAnnotationShape {
  const raw = annotationRecord(
    value,
    ['type', 'size', 'to', 'points'],
    'An annotation shape'
  )
  const type = raw.type as GraphAnnotationShape['type']
  const field = Object.hasOwn(SHAPE_FIELDS, String(type))
    ? SHAPE_FIELDS[type]
    : undefined
  if (!field || Object.keys(raw).some((key) => key !== 'type' && key !== field))
    throw new TypeError('Unknown annotation shape.')
  if (type === 'arrow' || type === 'distance')
    return Object.freeze({ type, to: copyAnchor(raw.to) })
  if (type === 'freehand' || type === 'polygon') {
    const points = dataArray(raw.points, maximumPoints)
    const least = type === 'polygon' ? 3 : 2
    if (points.length < least)
      throw new RangeError(`The shape ${type} needs at least ${least} points.`)
    return Object.freeze({
      type,
      points: Object.freeze(
        points.map((point) => boundedPoint(point, GRAPH_ANNOTATION_WORLD_LIMIT))
      )
    })
  }
  const { width, height } = annotationRecord(
    raw.size,
    ['width', 'height'],
    'The size of an annotation'
  )
  for (const length of [width, height])
    if (
      typeof length !== 'number' ||
      !(length > 0 && length <= GRAPH_ANNOTATION_WORLD_LIMIT)
    )
      throw new RangeError(
        `Annotation ${type} sizes must be positive and finite.`
      )
  return Object.freeze({
    type,
    size: Object.freeze({ width: width as number, height: height as number })
  })
}
const shapeLength = (shape: GraphAnnotationShape | undefined) => {
  if (!shape) return 0
  if ('points' in shape) return 256 + POINT_LENGTH * shape.points.length
  return 256 + ('to' in shape ? 6 * anchorLength(shape.to) : 0)
}

/** Annotation colors reach the SVG export, so only plain notations pass. */
export function annotationColor(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^(?:#[\da-f]{3}|#[\da-f]{4}|#[\da-f]{6}|#[\da-f]{8}|black|white)$/i.test(
      value
    )
  )
    throw new TypeError('Annotation paints must be hex colors, black or white.')
  return value
}

function noteDetails(item: Record<string, unknown>) {
  const { type, author, createdAt, state, collapsed } = item
  for (const [key, value] of Object.entries({ type, author }))
    if (
      value !== undefined &&
      (typeof value !== 'string' || !value.trim() || value.length > NAME_LENGTH)
    )
      throw new TypeError(
        `The ${key} of an annotation must be a nonempty string of at most ${NAME_LENGTH} code units.`
      )
  if (
    createdAt !== undefined &&
    !(typeof createdAt === 'number' && Math.abs(createdAt) <= TIME_LIMIT)
  )
    throw new TypeError(
      'createdAt of an annotation must be a time in milliseconds, as from Date.now().'
    )
  if (state !== undefined && state !== 'open' && state !== 'done')
    throw new TypeError("The state of an annotation must be 'open' or 'done'.")
  if (collapsed !== undefined && typeof collapsed !== 'boolean')
    throw new TypeError('collapsed of an annotation must be true or false.')
  return {
    ...(type !== undefined && { type: type as string }),
    ...(author !== undefined && { author: author as string }),
    ...(createdAt !== undefined && { createdAt }),
    ...(state !== undefined && { state: state as GraphNoteState }),
    ...(collapsed !== undefined && { collapsed })
  }
}

/** A drawing without a text is no note. */
export const isNote = ({ shape, text }: GraphAnnotation): boolean =>
  !shape || text !== ''

/** Notes are numbered from 1, in the order of the registry. */
export function numberNotes(
  annotations: readonly GraphAnnotation[]
): ReadonlyMap<string, number> {
  const numbers = new Map<string, number>()
  for (const annotation of annotations)
    if (isNote(annotation)) numbers.set(annotation.id, numbers.size + 1)
  return numbers
}

/** The types of notes, by their ID. */
export function noteTypes(
  input: readonly GraphNoteType[] = []
): ReadonlyMap<string, GraphNoteType> {
  const types = new Map<string, GraphNoteType>()
  for (const type of input) {
    const { id, name, color } = type
    if (![id, name].every((value) => typeof value === 'string' && value.trim()))
      throw new TypeError('A type of notes needs an id and a name.')
    if (types.has(id))
      throw new TypeError(`Two types of notes have the id ${id}.`)
    if (color !== undefined) annotationColor(color)
    types.set(id, type)
  }
  return types
}

function limits(
  input: GraphAnnotationLimits = {}
): Required<GraphAnnotationLimits> {
  const record = annotationRecord(
    input,
    [
      'maxAnnotations',
      'maxTextLength',
      'maxTotalTextLength',
      'maxDocumentLength'
    ],
    'The annotation limits'
  )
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
    const item = annotationRecord(
      value,
      [
        'id',
        'text',
        'anchor',
        'screenOffset',
        'shape',
        'color',
        'type',
        'author',
        'createdAt',
        'state',
        'collapsed'
      ],
      'An annotation'
    )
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
    const anchor = copyAnchor(item.anchor)
    const shape =
      item.shape === undefined
        ? undefined
        : copyShape(
            item.shape,
            Math.floor(config.maxDocumentLength / POINT_LENGTH)
          )
    const color =
      item.color === undefined ? undefined : annotationColor(item.color)
    const details = noteDetails(item)
    const { type = '', author = '' } = details
    documentLength +=
      512 +
      shapeLength(shape) +
      6 *
        (id.length +
          item.text.length +
          anchorLength(anchor) +
          type.length +
          author.length)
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
        : {}),
      ...(shape && { shape }),
      ...(color !== undefined && { color }),
      ...details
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
  const document = annotationRecord(
    input,
    ['version', 'annotations'],
    'The annotations document'
  )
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
