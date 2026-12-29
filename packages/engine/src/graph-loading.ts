import { prefersReducedMotion } from './animation.js'
import { placeAfterFailure } from './binding-props.js'
import { cancelLayoutRun } from './engine-layout.js'
import type { GraphEngine } from './graph-engine.js'
import { drawingsIn } from './initial-layout.js'
import { create, keepAttributes } from './graph-items.js'

export interface GraphLoadingTexts {
  /** Defaults to `Arranging the graph`. */
  readonly loading?: string
  /** On the button of `cancelAfterMs`. Defaults to `Use a faster layout`. */
  readonly cancel?: string
}

export interface GraphLoadingOptions {
  /**
   * Milliseconds before it appears, so that nothing flashes when the layout is
   * quick. Defaults to 300.
   */
  readonly delayMs?: number
  /**
   * Offers a way out when your layout takes longer than this many milliseconds:
   * a button that stops it and lets the automatic layout place the nodes, which
   * takes a few seconds for 100,000. There is no button without this option, and
   * none while the automatic layout itself runs. A layout that blocks the page
   * also blocks the button.
   */
  readonly cancelAfterMs?: number
  /** Translate the text. */
  readonly labels?: GraphLoadingTexts
}

export interface GraphLoadingHandle {
  /** Removes the indicator and gives the element back as it was. */
  (): void
  update(options: GraphLoadingOptions): void
}

/**
 * Turns an element into an indicator that covers the graph while its first
 * layout runs, when there is nothing else to see. It shows a sign and a text,
 * or the element's own children. A layout that blocks the page also blocks the
 * indicator, so run a slow layout in a worker. Put the element inside the
 * element of the graph. Works with every renderer.
 */
export function attachGraphLoading<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphLoadingOptions = {}
): GraphLoadingHandle {
  const runtime = engine['state']
  const document = element.ownerDocument
  const restore = keepAttributes(element, ['style', 'role'])
  const hasOwnContent =
    /\S/.test(element.textContent ?? '') || element.childElementCount > 0
  let options = initialOptions
  let active = true
  let parts: readonly HTMLElement[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  let check: ReturnType<typeof setTimeout> | undefined
  let cancelTimer: ReturnType<typeof setTimeout> | undefined
  let button: HTMLButtonElement | undefined
  let hidden: readonly HTMLElement[] = []

  const isWaiting = (): boolean =>
    active &&
    !runtime.destroyed &&
    // The automatic first layout hides the drawing until it is done.
    (runtime.concealment !== null ||
      (runtime.activeLayoutRuns.size > 0 &&
        runtime.viewRuntime.getState().status === 'current' &&
        awaitsPlaces()))
  const awaitsPlaces = (): boolean => {
    const { nodes } = engine.viewSnapshot()
    return nodes.length > 0 && nodes.every(({ position }) => position === null)
  }

  function show(): void {
    timer = undefined
    if (!isWaiting()) return
    element.style.color = engine.getTheme().label.fill
    element.style.visibility = 'visible'
    if (hasOwnContent) return
    const sign = create(
      document,
      'span',
      'box-sizing:border-box;flex:none;width:20px;height:20px;border:2px solid;border-right-color:transparent;border-radius:50%;'
    )
    sign.setAttribute('aria-hidden', 'true')
    const text = create(document, 'span', '', textOf(options))
    // The empty status is already there, so that screen readers read the text.
    element.append(sign, text)
    parts = [sign, text]
    if (!prefersReducedMotion())
      sign.animate?.([{ rotate: '0deg' }, { rotate: '360deg' }], {
        duration: 900,
        iterations: Infinity
      })
  }

  /** Whether a layout of the app runs, and not the automatic one. */
  const canCancel = (): boolean =>
    isWaiting() &&
    runtime.concealment === null &&
    options.cancelAfterMs !== undefined

  function showButton(): void {
    cancelTimer = undefined
    if (!canCancel()) return
    button = create(
      document,
      'button',
      'pointer-events:auto;cursor:pointer;font:inherit;color:inherit;background:transparent;border:1px solid;border-radius:6px;padding:4px 10px;min-height:28px;',
      cancelTextOf(options)
    )
    button.type = 'button'
    button.addEventListener('click', () => {
      for (const run of [...runtime.activeLayoutRuns.values()])
        cancelLayoutRun(runtime, run, 'cancelled')
      placeAfterFailure(engine)
    })
    element.style.visibility = 'visible'
    element.append(button)
  }

  function refreshButton(): void {
    if (canCancel()) {
      if (!button) cancelTimer ??= setTimeout(showButton, options.cancelAfterMs)
      return
    }
    clearTimeout(cancelTimer)
    cancelTimer = undefined
    button?.remove()
    button = undefined
  }

  /** Until your layout is done, all nodes lie on one point. */
  function refreshDrawing(): void {
    const hides = isWaiting() && runtime.concealment === null
    if (hides === hidden.length > 0) return
    if (!hides) {
      for (const drawing of hidden) drawing.style.visibility = ''
      hidden = []
      return
    }
    hidden = drawingsIn(runtime.mountOwner?.container)
    for (const drawing of hidden) drawing.style.visibility = 'hidden'
  }

  function refresh(): void {
    refreshButton()
    refreshDrawing()
    if (isWaiting()) {
      if (element.style.visibility === 'hidden')
        timer ??= setTimeout(show, options.delayMs ?? 300)
      return
    }
    clearTimeout(timer)
    timer = undefined
    for (const part of parts) part.remove()
    parts = []
    element.style.visibility = 'hidden'
  }

  element.setAttribute('role', 'status')
  element.style.cssText =
    'position:absolute;inset:0;z-index:10;display:flex;align-items:center;justify-content:center;gap:10px;font:14px/1.4 system-ui,sans-serif;pointer-events:none;visibility:hidden;'
  refresh()
  const stop = engine.onAnyLifecycle(({ type }) => {
    if (!type.startsWith('layout:') && type !== 'render:after') return
    refresh()
    // The drawing comes back a moment after the layout has ended.
    if (type !== 'layout:started' && isWaiting())
      check ??= setTimeout(() => {
        check = undefined
        refresh()
      }, 50)
  })

  return Object.assign(
    () => {
      active = false
      stop()
      clearTimeout(check)
      refresh()
      restore()
    },
    {
      update(next: GraphLoadingOptions) {
        options = next
        const [, text] = parts
        if (text && text.textContent !== textOf(next))
          text.textContent = textOf(next)
        if (button && button.textContent !== cancelTextOf(next))
          button.textContent = cancelTextOf(next)
        refreshButton()
      }
    }
  )
}

const textOf = ({ labels }: GraphLoadingOptions): string =>
  labels?.loading ?? 'Arranging the graph'

const cancelTextOf = ({ labels }: GraphLoadingOptions): string =>
  labels?.cancel ?? 'Use a faster layout'
