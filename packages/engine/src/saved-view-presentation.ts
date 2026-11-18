import type { SavedViewJson, SavedViewPresentation } from './saved-view.js'

function invalid(): never {
  throw new TypeError('Invalid saved view presentation data or budget.')
}

/** Copy bounded data without invoking getters, iterators or toJSON. */
export function copyPresentationJson(input: unknown): SavedViewJson {
  let entries = 0
  let strings = 0
  const ancestors = new Set<object>()
  function copy(value: unknown, depth: number): SavedViewJson {
    if (depth > 8) invalid()
    if (value === null || typeof value === 'boolean') return value
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) invalid()
      return Object.is(value, -0) ? 0 : value
    }
    if (typeof value === 'string') {
      strings += value.length
      if (strings > 4096) invalid()
      return value
    }
    if (typeof value !== 'object' || ancestors.has(value)) invalid()
    const list = Array.isArray(value)
    const lengthDescriptor = list
      ? Object.getOwnPropertyDescriptor(value, 'length')
      : undefined
    const length: unknown =
      lengthDescriptor && 'value' in lengthDescriptor
        ? lengthDescriptor.value
        : undefined
    if (
      list
        ? typeof length !== 'number' ||
          !Number.isSafeInteger(length) ||
          length < 0 ||
          length > 128 ||
          Object.getPrototypeOf(value) !== Array.prototype
        : ![null, Object.prototype].includes(Object.getPrototypeOf(value))
    )
      invalid()
    const keys = Reflect.ownKeys(value)
    const data: Array<[string, unknown]> = []
    for (const key of keys) {
      if (list && key === 'length') continue
      if (typeof key !== 'string' || ++entries > 128) invalid()
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (!descriptor || !('value' in descriptor) || !descriptor.enumerable)
        invalid()
      if (
        list &&
        (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= (length as number))
      )
        invalid()
      strings += key.length
      if (strings > 4096) invalid()
      data.push([key, descriptor.value])
    }
    if (list && data.length !== length) invalid()
    ancestors.add(value)
    let output: SavedViewJson
    if (list) {
      // Native own indices only; no caller-controlled iteration or map method.
      const items: SavedViewJson[] = []
      data.sort((a, b) => Number(a[0]) - Number(b[0]))
      for (const [, item] of data) items.push(copy(item, depth + 1))
      output = Object.freeze(items)
    } else {
      const record: Record<string, SavedViewJson> = Object.create(null)
      for (const [key, item] of data) record[key] = copy(item, depth + 1)
      output = Object.freeze(record)
    }
    ancestors.delete(value)
    return output
  }
  const output = copy(input, 0)
  if (new TextEncoder().encode(JSON.stringify(output)).byteLength > 8192)
    invalid()
  return output
}

export function presentationId(input: unknown): string {
  if (
    typeof input !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(input)
  )
    invalid()
  return input
}

/** Inspect the new subtree before the legacy SavedView serialization path. */
export function readPresentation(
  input: unknown
): SavedViewPresentation | undefined {
  if (!input || typeof input !== 'object') return undefined
  const own = Object.getOwnPropertyDescriptor(input, 'presentation')
  if (!own) return undefined
  if (!('value' in own) || !own.enumerable || own.value === undefined) invalid()
  if (own.value === null) return undefined
  const value: unknown = own.value
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(value))
  )
    invalid()
  const keys = Reflect.ownKeys(value)
  if (
    keys.length !== 2 ||
    !keys.includes('codecId') ||
    !keys.includes('config')
  )
    invalid()
  const codec = Object.getOwnPropertyDescriptor(value, 'codecId')
  const config = Object.getOwnPropertyDescriptor(value, 'config')
  if (
    !codec ||
    !('value' in codec) ||
    !codec.enumerable ||
    !config ||
    !('value' in config) ||
    !config.enumerable
  )
    invalid()
  return Object.freeze({
    codecId: presentationId(codec.value),
    config: copyPresentationJson(config.value)
  })
}
