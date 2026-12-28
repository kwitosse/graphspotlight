import { compareKeys } from './structural.js'
import type { LayoutInput } from './types.js'

/**
 * In which order nodes with the same parent stand. `'id'` sorts them by ID,
 * with numbers in their usual order, so `p6` stands before `p10`. The picture
 * then does not depend on the order of the data. `'data'` takes the order of
 * `nodes` in the graph.
 */
export type SiblingOrder = 'id' | 'data'

export function normalizeSiblingOrder(
  order: SiblingOrder | undefined
): SiblingOrder {
  if (order !== undefined && order !== 'id' && order !== 'data')
    throw new TypeError('siblingOrder must be "id" or "data".')
  return order ?? 'id'
}

export function compareSiblings(
  { nodes }: LayoutInput,
  order: SiblingOrder
): (a: string, b: string) => number {
  if (order === 'id') return compareNaturally
  const place = new Map<string, number>(nodes.map(({ key }, at) => [key, at]))
  return (a, b) => place.get(a)! - place.get(b)!
}

const isDigit = (text: string, at: number): boolean =>
  text[at]! >= '0' && text[at]! <= '9'

/** Compares text, but each number in it by its value. */
export function compareNaturally(a: string, b: string): number {
  let atA = 0
  let atB = 0
  while (atA < a.length && atB < b.length) {
    if (!isDigit(a, atA) || !isDigit(b, atB)) {
      if (a[atA] !== b[atB]) return a[atA]! < b[atB]! ? -1 : 1
      atA++
      atB++
      continue
    }
    const [numberA, numberB] = [digitsAt(a, atA), digitsAt(b, atB)]
    atA += numberA.length
    atB += numberB.length
    const [valueA, valueB] = [withoutZeros(numberA), withoutZeros(numberB)]
    // Without leading zeros, the longer number is the larger one.
    const difference =
      valueA.length - valueB.length || compareKeys(valueA, valueB)
    if (difference !== 0) return difference
  }
  // Such as `1` and `01`, which are not the same node.
  return a.length - atA - (b.length - atB) || compareKeys(a, b)
}

function digitsAt(text: string, start: number): string {
  let end = start
  while (end < text.length && isDigit(text, end)) end++
  return text.slice(start, end)
}

const withoutZeros = (digits: string): string => digits.replace(/^0+(?=\d)/, '')
