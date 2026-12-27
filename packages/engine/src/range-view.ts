import type { ResolvedTheme } from '@graphspotlight/renderer'

import { create } from './graph-items.js'
import { createSpanSlider, keySteps } from './timeline-span.js'
import { createTimeFormat } from './timeline-times.js'
import {
  countBars,
  createBars,
  createNumberFormat,
  drawBarPath,
  extentOf,
  roundStep
} from './value-range.js'

type Range = readonly [from: number | null, to: number | null]

interface RangeViewOptions {
  readonly title: string
  /** Names of the handles. */
  readonly from: string
  readonly to: string
  readonly numbers: readonly number[]
  readonly isDate: boolean
  readonly format?: (value: number) => string
  /** Undefined while everything shows. */
  readonly getRange: () => Range | undefined
  readonly setRange: (range: Range) => void
}

const BARS = 40
const DAY = 86_400_000

/** Bars for how often values occur, and two handles that limit them. */
export function createRangeView(
  document: Document,
  theme: ResolvedTheme,
  options: RangeViewOptions
) {
  const { title, numbers, isDate, getRange, setRange } = options
  const heading = create(
    document,
    'div',
    'display:flex;flex-wrap:wrap;gap:0 8px;padding:4px 10px;'
  )
  const text = create(
    document,
    'span',
    'font-variant-numeric:tabular-nums;margin-left:auto;'
  )
  // The handles announce the same text.
  text.setAttribute('aria-hidden', 'true')
  heading.append(create(document, 'span', 'font-weight:600;', title), text)

  const [start, end] = extentOf(numbers) ?? [0, 0]
  const step = isDate
    ? numbers.every((time) => time % DAY === 0)
      ? DAY
      : 0
    : end > start
      ? roundStep(start, end, numbers.every(Number.isInteger))
      : 1
  const format =
    options.format ??
    (isDate
      ? createTimeFormat(
          {
            moments: numbers,
            dates: true,
            nodes: new Map(),
            edges: new Map(),
            dated: new Set()
          },
          [start, end]
        )
      : createNumberFormat(start, end, step))
  if (!(end > start)) {
    // One value for all, or none: there is nothing to choose.
    if (numbers.length > 0) text.textContent = format(start)
    return { elements: [heading], isHeld: () => false }
  }

  const inside = (value: number) => Math.min(end, Math.max(start, value))
  const limits = (): [number, number] => {
    const [from, to] = getRange() ?? [null, null]
    return [inside(from ?? start), inside(to ?? end)]
  }
  /** At its end, a handle leaves the range open for values that come later. */
  const move = (from: number, to: number) => {
    setRange([from <= start ? null : from, to >= end ? null : to])
    paint()
  }
  const snap = (value: number) =>
    inside(
      step > 0
        ? // Without the tiny errors of a sum, such as 0.30000000000000004.
          Number((Math.round(value / step) * step).toPrecision(15))
        : value
    )
  const toValue = (progress: number) => {
    // Both ends are reached, also between two steps.
    if (progress <= 0) return start
    if (progress >= 1) return end
    return snap(start + progress * (end - start))
  }
  const moveFrom = (value: number) => {
    const [, to] = limits()
    move(Math.min(value, to), to)
  }
  const moveTo = (value: number) => {
    const [from] = limits()
    move(from, Math.max(from, value))
  }
  const slider = createSpanSlider(document, {
    moveFrom: (progress) => moveFrom(toValue(progress)),
    moveTo: (progress) => moveTo(toValue(progress)),
    shift(progress, length) {
      const from = toValue(Math.min(progress, 1 - length))
      move(from, inside(from + length * (end - start)))
    }
  })
  slider.style(
    true,
    theme.node.fill,
    theme.backgroundColor,
    options.from,
    options.to
  )
  for (const [index, input] of [slider.from, slider.to].entries())
    input.addEventListener('keydown', (event) => {
      const steps = keySteps(event)
      if (steps === 0) return
      event.preventDefault()
      const size = Math.max(step, (end - start) / 100)
      const next = snap(limits()[index] + steps * size)
      if (index === 0) moveFrom(next)
      else moveTo(next)
    })

  const track = create(
    document,
    'div',
    'position:relative;margin:0 4px;padding-top:13px;'
  )
  const counts = countBars(numbers, start, end, BARS)
  const path = drawBarPath(
    counts,
    counts.reduce((most, count) => Math.max(most, count), 1)
  )
  const [all, shown] = [0.25, 1].map((opacity) => {
    const bars = createBars(document, BARS, opacity)
    bars.path.setAttribute('d', path)
    bars.drawing.style.color = theme.node.fill
    return bars.drawing
  })
  track.append(all, shown, slider.root)

  function paint(): void {
    const [from, to] = limits()
    const [first, last] = [from, to].map(
      (value) => (value - start) / (end - start)
    )
    const texts = [from, to].map(format)
    slider.paint(first, last, texts[0], texts[1])
    text.textContent = texts.join(' – ')
    shown.style.clipPath = `inset(0 ${(1 - last) * 100}% 0 ${first * 100}%)`
  }
  paint()
  return { elements: [heading, track], isHeld: slider.isHeld }
}
