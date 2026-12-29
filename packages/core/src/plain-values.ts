import type { Point } from './types.js'

export type PlainValueInspection<Value> =
  | { readonly ok: true; readonly values: readonly Value[] }
  | { readonly ok: false; readonly reason: string }

export interface PlainObjectEntry {
  readonly key: string
  readonly value: unknown
}

export function isRecord(
  value: unknown
): value is Record<PropertyKey, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export const isPoint = (value: unknown): value is Point =>
  isRecord(value) && Number.isFinite(value.x) && Number.isFinite(value.y)

export function inspectPlainArray(
  array: readonly unknown[]
): PlainValueInspection<unknown> {
  if (Object.getPrototypeOf(array) !== Array.prototype) {
    return { ok: false, reason: 'an array subclass or custom array prototype' }
  }
  if (prototypeDefinesToJson(array)) {
    return { ok: false, reason: 'an array with inherited toJSON behavior' }
  }
  if (Object.getOwnPropertySymbols(array).length > 0) {
    return { ok: false, reason: 'an array with symbol properties' }
  }

  const descriptors = Object.getOwnPropertyDescriptors(array)
  for (const key of Object.keys(descriptors)) {
    if (key === 'length') continue
    const index = Number(key)
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= array.length ||
      String(index) !== key
    ) {
      return {
        ok: false,
        reason: `an array property ${JSON.stringify(key)}`
      }
    }
  }

  const values: unknown[] = []
  for (let index = 0; index < array.length; index += 1) {
    const descriptor = descriptors[String(index)]
    if (descriptor === undefined) {
      return { ok: false, reason: `a sparse array slot at index ${index}` }
    }
    if (!descriptor.enumerable || !('value' in descriptor)) {
      return {
        ok: false,
        reason: `an accessor or non-enumerable array value at index ${index}`
      }
    }
    values.push(descriptor.value)
  }
  return { ok: true, values }
}

export function inspectPlainObject(
  object: object
): PlainValueInspection<PlainObjectEntry> {
  const prototype = Object.getPrototypeOf(object)
  if (prototype !== Object.prototype && prototype !== null) {
    return { ok: false, reason: 'an object with a custom prototype' }
  }
  if (prototypeDefinesToJson(object)) {
    return { ok: false, reason: 'an object with inherited toJSON behavior' }
  }
  if (Object.getOwnPropertySymbols(object).length > 0) {
    return { ok: false, reason: 'an object with symbol properties' }
  }

  const values: PlainObjectEntry[] = []
  for (const [key, descriptor] of Object.entries(
    Object.getOwnPropertyDescriptors(object)
  )) {
    if (!descriptor.enumerable || !('value' in descriptor)) {
      return {
        ok: false,
        reason: `an accessor or non-enumerable property ${JSON.stringify(key)}`
      }
    }
    values.push({ key, value: descriptor.value })
  }
  return { ok: true, values }
}

/**
 * Whether inspectPlainObject accepts the object and `accepts` holds for every
 * value. Validating a large graph calls this per record, so nothing is built.
 */
export function everyPlainObjectValue<Context>(
  object: object,
  accepts: (value: unknown, depth: number, context: Context) => boolean,
  depth: number,
  context: Context
): boolean {
  const prototype: unknown = Object.getPrototypeOf(object)
  if (prototype !== null) {
    if (prototype !== Object.prototype) return false
    if ('toJSON' in Object.prototype) return false
  }
  // Separate name and symbol reads take half the time of Reflect.ownKeys.
  if (Object.getOwnPropertySymbols(object).length > 0) return false
  for (const key of Object.getOwnPropertyNames(object)) {
    const descriptor = Object.getOwnPropertyDescriptor(object, key)
    if (!descriptor?.enumerable || !('value' in descriptor)) return false
    if (!accepts(descriptor.value, depth, context)) return false
  }
  return true
}

function prototypeDefinesToJson(value: object): boolean {
  let prototype = Object.getPrototypeOf(value) as object | null
  while (prototype !== null) {
    if (Object.getOwnPropertyDescriptor(prototype, 'toJSON') !== undefined) {
      return true
    }
    prototype = Object.getPrototypeOf(prototype) as object | null
  }
  return false
}
