import { unknownKey } from '@graphspotlight/renderer/internal'

/** The default and the largest value of each limit. */
type Limits<Name extends string> = Readonly<
  Record<Name, readonly [usual: number, largest: number]>
>

/**
 * Checks a configuration object without running code of it, and returns its
 * limits. `fail` throws the error of the feature.
 */
export function readLimits<Name extends string>(
  subject: string,
  input: object,
  fields: readonly string[],
  limits: Limits<Name>,
  fail: (message: string, isLimit?: boolean) => never
): Record<Name, number> {
  const prototype: unknown =
    input && typeof input === 'object'
      ? Object.getPrototypeOf(input)
      : undefined
  if (prototype !== null && prototype !== Object.prototype)
    fail(`${subject} must be a plain object.`)
  const names = Object.keys(limits) as Name[]
  const unknown = unknownKey(subject, input, [...fields, ...names])
  if (unknown) fail(unknown)
  if (
    Object.values(Object.getOwnPropertyDescriptors(input)).some(
      (entry) => !('value' in entry)
    )
  )
    fail(`${subject} must have no accessors.`)
  const values = {} as Record<Name, number>
  for (const name of names) {
    const [usual, largest] = limits[name]
    const given = Object.hasOwn(input, name)
      ? (input as Partial<Record<Name, number>>)[name]
      : undefined
    const value = given === undefined ? usual : given
    if (!Number.isSafeInteger(value) || value < 1 || value > largest)
      fail(`${subject} needs a whole number up to ${largest} as ${name}.`, true)
    values[name] = value
  }
  return values
}
