/**
 * Text that is the same for equal plain values. Null for a value that is not
 * made of plain data.
 */
export function printPlain(value: unknown, depth = 0): string | null {
  if (typeof value === 'string') return `"${value.length}:${value}`
  if (typeof value === 'number') return `#${value}`
  if (typeof value === 'boolean') return value ? '+' : '-'
  if (value === undefined) return '_'
  if (typeof value !== 'object' || value === null || depth > 4) return null
  if (Array.isArray(value)) {
    let text = '['
    for (let index = 0; index < value.length; index++) {
      const part = printPlain(value[index], depth + 1)
      if (part === null) return null
      text += part
    }
    return `${text}]`
  }
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return null
  let text = '{'
  for (const key of Object.keys(value)) {
    const part = printPlain((value as Record<string, unknown>)[key], depth + 1)
    if (part === null) return null
    text += `${key.length}:${key}=${part}`
  }
  return `${text}}`
}

/** A copy of a value that `printPlain` can print. */
export function copyPlain(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value
  if (Array.isArray(value)) return value.map(copyPlain)
  return Object.fromEntries(
    Object.entries(value).map(([key, part]) => [key, copyPlain(part)])
  )
}

/**
 * Whether a value is equal to a copy from `copyPlain`. A wrong no only costs
 * time, for example for NaN.
 */
export function isSamePlain(value: unknown, copy: unknown): boolean {
  if (typeof value !== 'object' || value === null) return value === copy
  if (typeof copy !== 'object' || copy === null) return false
  if (Array.isArray(value) || Array.isArray(copy))
    return (
      Array.isArray(value) &&
      Array.isArray(copy) &&
      value.length === copy.length &&
      copy.every((part, index) => isSamePlain(value[index], part))
    )
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return false
  const keys = Object.keys(value)
  let count = 0
  for (const key in copy) {
    count++
    if (
      !isSamePlain(
        (value as Record<string, unknown>)[key],
        (copy as Record<string, unknown>)[key]
      ) ||
      !Object.hasOwn(value, key)
    )
      return false
  }
  return count === keys.length
}
