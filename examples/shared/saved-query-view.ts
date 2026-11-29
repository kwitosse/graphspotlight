import {
  captureSavedView,
  parseSavedView,
  restoreSavedView,
  type GraphEngine,
  type SavedView,
  type SavedViewOptions,
  type SavedViewPresentationCodec
} from '@graphspotlight/engine'
import {
  validateGraphQuery,
  type GraphQueryRecipe
} from '@graphspotlight/analytics'

export interface SavedQueryView {
  readonly version: 1
  readonly query: GraphQueryRecipe
  readonly view: SavedView
}
const codecId = 'example.graph-query-envelope.v1'
const invalid = (): never => {
  throw new TypeError('Invalid saved query/view envelope.')
}
function record(
  value: unknown,
  fields: readonly string[]
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    return invalid()
  const keys = Reflect.ownKeys(value)
  if (
    keys.length !== fields.length ||
    fields.some((field) => !keys.includes(field))
  )
    return invalid()
  const copy: Record<string, unknown> = Object.create(null) as Record<
    string,
    unknown
  >
  for (const key of fields) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!
    if (!('value' in descriptor)) return invalid()
    copy[key] = descriptor.value
  }
  return copy
}
function marker(config: unknown): void {
  if (record(config, ['version']).version !== 1) invalid()
}
function codec<N, E>(
  query: GraphQueryRecipe,
  callbacks: {
    begin?(): void
    apply?(query: GraphQueryRecipe): void
  } = {}
): SavedViewPresentationCodec<N, E> {
  return {
    id: codecId,
    capture: () => ({ version: 1 }),
    prepare(config) {
      marker(config)
      return {
        begin() {
          callbacks.begin?.()
        },
        apply() {
          callbacks.apply?.(query)
          return null
        },
        dispose() {}
      }
    }
  }
}
/** Full query domain lives beside SavedView; its fixed presentation marker stays tiny. */
export function captureSavedQueryView<N, E>(
  engine: GraphEngine<N, E>,
  input: unknown,
  options: SavedViewOptions<N, E> = {}
): SavedQueryView {
  const query = validateGraphQuery(input)
  return Object.freeze({
    version: 1,
    query,
    view: captureSavedView(engine, {
      ...options,
      presentationCodec: codec(query)
    })
  })
}
/** Complete validation before any restore phase. Reuses SavedView's phase/error policy. */
export function parseSavedQueryView(input: unknown): SavedQueryView {
  if (typeof input === 'string') {
    if (input.length > 2 * 1024 * 1024) return invalid()
    input = JSON.parse(input) as unknown
  }
  const value = record(input, ['version', 'query', 'view'])
  if (value.version !== 1) return invalid()
  const query = validateGraphQuery(value.query),
    view = parseSavedView(value.view)
  if (view.presentation?.codecId !== codecId) return invalid()
  marker(view.presentation.config)
  return Object.freeze({ version: 1, query, view })
}
export function restoreSavedQueryView<N, E>(
  engine: GraphEngine<N, E>,
  input: unknown,
  callbacks: {
    /** Session invalidation only: must not mutate canonical engine state. */
    begin?(): void
    /** App/DOM publication only: must not mutate canonical engine state. */
    apply?(query: GraphQueryRecipe): void
  } = {},
  options: SavedViewOptions<N, E> = {}
) {
  const envelope = parseSavedQueryView(input)
  return restoreSavedView(engine, envelope.view, {
    ...options,
    presentationCodec: codec(envelope.query, callbacks)
  })
}
