const SVG = 'http://www.w3.org/2000/svg'

/** Counts how many values lie in each of the bars between start and end. */
export function countBars(
  values: Iterable<number>,
  start: number,
  end: number,
  bars: number
): number[] {
  const counts = new Array<number>(bars).fill(0)
  for (const value of values) {
    const bar = Math.floor(((value - start) / (end - start)) * bars)
    if (value >= start && value <= end) counts[Math.min(bars - 1, bar)]++
  }
  return counts
}

/** A path in a box that is one high and as wide as there are bars. */
export function drawBarPath(counts: readonly number[], most: number): string {
  return counts
    .map((count, index) => {
      // The root keeps small counts visible next to a very large one.
      const height = Math.sqrt(count / most)
      return count === 0 ? '' : `M${index} 1V${(1 - height).toFixed(3)}h.75V1z`
    })
    .join('')
}

/** An empty drawing for bars. It stretches to the box that its style gives. */
export function createBars(document: Document, bars: number, opacity: number) {
  const path = document.createElementNS(SVG, 'path')
  const drawing = document.createElementNS(SVG, 'svg')
  drawing.setAttribute('viewBox', `0 0 ${bars} 1`)
  drawing.setAttribute('aria-hidden', 'true')
  drawing.setAttribute('fill', 'currentColor')
  drawing.setAttribute('preserveAspectRatio', 'none')
  // As far in as the middle of a slider's thumb at both ends.
  drawing.style.cssText = `position:absolute;top:0;left:8px;width:calc(100% - 16px);height:18px;pointer-events:none;opacity:${opacity};`
  drawing.append(path)
  return { path, drawing }
}

/** The number behind an amount or a date, or null for anything else. */
export function toNumber(value: unknown): number | null {
  const number = value instanceof Date ? value.getTime() : value
  return typeof number === 'number' && Number.isFinite(number) ? number : null
}

/** The lowest and the highest number, or null without one. */
export function extentOf(
  values: Iterable<number>
): readonly [number, number] | null {
  let start = Infinity
  let end = -Infinity
  for (const value of values) {
    if (value < start) start = value
    if (value > end) end = value
  }
  return start <= end ? [start, end] : null
}

/** A round step that is fine enough for a slider. Whole numbers stay whole. */
export function roundStep(
  start: number,
  end: number,
  isWhole: boolean
): number {
  const smallest = (end - start) / 200
  const power = 10 ** Math.floor(Math.log10(smallest))
  const step = [1, 2, 5, 10]
    .map((factor) => factor * power)
    .find((size) => size >= smallest * 0.999)!
  return isWhole ? Math.max(1, Math.round(step)) : step
}

export function createNumberFormat(
  start: number,
  end: number,
  step: number
): (value: number) => string {
  const digits = Math.min(20, Math.max(0, Math.ceil(-Math.log10(step))))
  // Years look wrong with a separator.
  const useGrouping = Math.max(Math.abs(start), Math.abs(end)) >= 10_000
  const format = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: digits,
    useGrouping
  })
  return (value) => format.format(value)
}
