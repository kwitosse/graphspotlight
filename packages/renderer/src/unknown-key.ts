/**
 * Names the first key of `input` that is not allowed, and those that are.
 * Undefined when every key is allowed.
 */
export function unknownKey(
  subject: string,
  input: object,
  allowed: readonly string[]
): string | undefined {
  for (const key of Reflect.ownKeys(input))
    if (typeof key !== 'string' || !allowed.includes(key))
      return `${subject} has the unknown key ${JSON.stringify(String(key))}. Allowed: ${allowed.join(', ')}.`
  return undefined
}

export function rejectUnknownKeys(
  subject: string,
  input: object,
  allowed: readonly string[]
): void {
  const message = unknownKey(subject, input, allowed)
  if (message) throw new TypeError(message)
}
