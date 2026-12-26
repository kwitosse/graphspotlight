interface SpanMoves {
  /** All positions run from 0 at the start of the timeline to 1 at its end. */
  moveFrom(progress: number): void
  moveTo(progress: number): void
  /** Moves both handles to a new start and keeps the distance between them. */
  shift(from: number, length: number): void
}

/** Half a handle, so that the handles stay inside at both ends. */
export const INSET = 8

/** How many steps an arrow or page key moves a handle, or 0 for other keys. */
export function keySteps({ key }: KeyboardEvent): number {
  const steps = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }
  const pages = { PageUp: 10, PageDown: -10 }
  return { ...steps, ...pages }[key] ?? 0
}

/**
 * A slider with two handles. Each handle holds an invisible range input for
 * the keyboard and for screen readers, also on phones. The pointer works on the
 * whole slider, because two range inputs would cover each other.
 */
export function createSpanSlider(
  document: Document,
  moves: SpanMoves,
  hasLine = true
) {
  const root = document.createElement('div')
  // Reaches over the bars, so that there is more to hold on to.
  root.style.cssText =
    'position:relative;height:34px;margin-top:-13px;touch-action:pan-y;user-select:none;-webkit-user-select:none;'
  const line = (opacity: number) => {
    const element = document.createElement('div')
    element.style.cssText = `position:absolute;top:23px;left:${INSET}px;right:${INSET}px;height:4px;border-radius:2px;background:currentColor;opacity:${opacity};`
    if (hasLine) root.append(element)
    return element
  }
  line(0.25)
  const part = line(1)

  const createHandle = (move: (progress: number) => void) => {
    const knob = document.createElement('div')
    knob.style.cssText =
      'position:absolute;top:17px;width:16px;height:16px;margin-left:-8px;box-sizing:border-box;border:2px solid;border-radius:50%;outline-offset:1px;'
    const input = document.createElement('input')
    input.type = 'range'
    input.min = '0'
    input.max = '1'
    input.step = 'any'
    input.style.cssText =
      'position:absolute;inset:-6px;width:24px;height:24px;margin:0;opacity:0;pointer-events:none;'
    input.addEventListener('input', () => move(Number(input.value)))
    input.addEventListener('focus', () => {
      if (input.matches(':focus-visible'))
        knob.style.outline = '2px solid currentColor'
    })
    input.addEventListener('blur', () => (knob.style.outline = ''))
    knob.append(input)
    root.append(knob)
    return { knob, input }
  }
  const from = createHandle(moves.moveFrom)
  const to = createHandle(moves.moveTo)

  let [first, last] = [0, 1]
  /** The part under the pointer, and how to move it. */
  function find(event: PointerEvent) {
    const box = root.getBoundingClientRect()
    const width = Math.max(1, box.width - 2 * INSET)
    const toProgress = (x: number) => (x - box.left - INSET) / width
    const at = toProgress(event.clientX)
    const [toFirst, toLast] = [first, last].map((place) => Math.abs(at - place))
    // A finger is less exact. A third of the span stays free to move all of it.
    const reach = (event.pointerType === 'touch' ? 22 : 12) / width
    const inside = at > first && at < last
    const near = Math.min(toFirst, toLast)
    const isNear =
      near <= (inside ? Math.min(reach, (last - first) / 3) : reach)
    if (inside && !isNear && (first > 0 || last < 1)) {
      const [start, length] = [first, last - first]
      return {
        cursor: 'grab',
        input: null,
        drag: (x: number) => moves.shift(start + toProgress(x) - at, length)
      }
    }
    // Two handles in one place: take the one that can go where the pointer is.
    const takesFirst =
      toFirst === toLast ? at < first || first >= 1 : toFirst < toLast
    const [handle, place, move] = takesFirst
      ? ([from, first, moves.moveFrom] as const)
      : ([to, last, moves.moveTo] as const)
    const offset = isNear ? place - at : 0
    return {
      cursor: 'ew-resize',
      input: handle.input,
      drag: (x: number) =>
        move(Math.min(1, Math.max(0, toProgress(x) + offset)))
    }
  }

  let held: { id: number; drag(x: number): void } | null = null
  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || held) return
    event.preventDefault()
    const { cursor, drag, input } = find(event)
    held = { id: event.pointerId, drag }
    root.setPointerCapture(event.pointerId)
    root.style.cursor = cursor === 'grab' ? 'grabbing' : cursor
    // The arrow keys then move the same handle on.
    input?.focus({ preventScroll: true })
    if (input) drag(event.clientX)
  })
  root.addEventListener('pointermove', (event) => {
    if (held?.id === event.pointerId) held.drag(event.clientX)
    else if (!held) root.style.cursor = find(event).cursor
  })
  const release = (event: PointerEvent) => {
    if (held?.id !== event.pointerId) return
    held = null
    root.style.cursor = find(event).cursor
  }
  root.addEventListener('pointerup', release)
  root.addEventListener('pointercancel', release)

  return {
    root,
    /** True while a pointer moves a handle. */
    isHeld: () => held !== null,
    from: from.input,
    to: to.input,
    paint(start: number, end: number, startText: string, endText: string) {
      ;[first, last] = [start, end]
      const place = (progress: number) =>
        `calc(${INSET}px + (100% - ${2 * INSET}px) * ${progress})`
      part.style.left = place(start)
      part.style.right = place(1 - end)
      for (const [{ knob, input }, progress, text] of [
        [from, start, startText],
        [to, end, endText]
      ] as const) {
        knob.style.left = place(progress)
        input.value = String(progress)
        input.setAttribute('aria-valuetext', text)
      }
    },
    style(
      visible: boolean,
      color: string,
      background: string,
      fromText: string,
      toText: string
    ) {
      root.style.display = visible ? 'block' : 'none'
      root.style.color = color
      for (const { knob } of [from, to]) {
        knob.style.background = color
        knob.style.borderColor = background
      }
      from.input.setAttribute('aria-label', fromText)
      to.input.setAttribute('aria-label', toText)
    }
  }
}
