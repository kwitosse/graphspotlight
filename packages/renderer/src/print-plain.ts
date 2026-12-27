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
