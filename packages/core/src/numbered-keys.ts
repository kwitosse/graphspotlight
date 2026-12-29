import { normalizeGraphId } from './ids.js'
import type { GraphId } from './types.js'

const ZERO = 48
/** Longer numbers would leave a list of places mostly empty anyway. */
const MAX_DIGITS = 9

/**
 * Finds items whose ids are one text plus a number, such as `n1`, `n2` or 17,
 * without a map of all keys. In a graph with a million nodes, looking up the
 * ends of all edges in such a map takes longer than anything else.
 */
export class NumberedKeys {
  /** The place of each number plus one, so that 0 means there is none. */
  private readonly places: Int32Array

  private constructor(
    private readonly prefix: string,
    private readonly first: number,
    size: number
  ) {
    this.places = new Int32Array(size)
  }

  /**
   * Undefined if some id has another form, or is there twice. Pauses after each
   * `step` ids.
   */
  static *from(
    ids: readonly GraphId[],
    step: number
  ): Generator<void, NumberedKeys | undefined> {
    if (ids.length === 0) return undefined
    const firstId = normalizeGraphId(ids[0]!)
    let end = firstId.length
    while (end > 0 && isDigit(firstId.charCodeAt(end - 1) - ZERO)) end -= 1
    const prefix = firstId.slice(0, end)
    let low = Infinity
    let high = -1
    for (let place = 0; place < ids.length; place += 1) {
      if (place % step === step - 1) yield
      const number = numberAfter(prefix, ids[place]!)
      if (number < 0) return undefined
      if (number < low) low = number
      if (number > high) high = number
    }
    const size = high - low + 1
    // A map of all keys takes about 20 bytes for each one.
    if (size > ids.length * 4) return undefined
    const result = new NumberedKeys(prefix, low, size)
    for (let place = 0; place < ids.length; place += 1) {
      if (place % step === step - 1) yield
      const at = numberAfter(prefix, ids[place]!) - low
      if (result.places[at] !== 0) return undefined
      result.places[at] = place + 1
    }
    return result
  }

  /** The place of an item, or -1. */
  find(id: GraphId): number {
    const number = numberAfter(this.prefix, id)
    return number < 0 ? -1 : (this.places[number - this.first] ?? 0) - 1
  }
}

const isDigit = (value: number) => value >= 0 && value <= 9

/** The number behind the prefix, or -1 if the id does not have this form. */
function numberAfter(prefix: string, id: GraphId): number {
  if (typeof id === 'number' && prefix === '')
    // -0 has the key `0`.
    return Number.isInteger(id) && id >= 0 && id < 10 ** MAX_DIGITS
      ? id + 0
      : -1
  const key = normalizeGraphId(id)
  const from = prefix.length
  const digits = key.length - from
  if (digits < 1 || digits > MAX_DIGITS || !key.startsWith(prefix)) return -1
  const first = key.charCodeAt(from) - ZERO
  // `n07` and `n7` are different ids.
  if (first === 0 && digits > 1) return -1
  let number = 0
  for (let at = from; at < key.length; at += 1) {
    const digit = key.charCodeAt(at) - ZERO
    if (!isDigit(digit)) return -1
    number = number * 10 + digit
  }
  return number
}
