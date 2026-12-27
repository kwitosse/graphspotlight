import type {
  GraphInputPolicy,
  SharedScrollOptions
} from './pointer-controller.js'

const HINT_CLASS = 'graphspotlight-scroll-hint'
const HINT_MS = 1500
const TOUCH_SLOP_PX = 10

/** The browser gestures that the graph leaves to the page. */
export function graphTouchAction(
  policy: GraphInputPolicy
): 'none' | 'auto' | 'pan-x pan-y' {
  if (policy.touch === false) return 'auto'
  if (policy.sharedScroll) return 'pan-x pan-y'
  return policy.touchOwnership === 'page' ? 'auto' : 'none'
}

export interface GraphSharedScroll {
  /** Follow a changed policy. Listeners exist only while scrolling is shared. */
  sync(): void
  dispose(): void
}

/**
 * Keeps two-finger gestures from the page while the graph shares its scrolling,
 * and says how to move or zoom the graph when a person scrolls past it.
 */
export function attachSharedScroll(
  surface: HTMLElement,
  policy: () => GraphInputPolicy,
  isTarget: (target: EventTarget | null) => boolean
): GraphSharedScroll {
  let active = false
  let twoFingers = false
  let start: { readonly x: number; readonly y: number } | undefined
  let hint: HTMLElement | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const hide = () => {
    clearTimeout(timer)
    hint?.remove()
    hint = undefined
  }
  const show = (kind: 'wheelHint' | 'touchHint') => {
    const { sharedScroll, pan, zoom, touch } = policy()
    const isUseful =
      kind === 'wheelHint'
        ? zoom !== false
        : touch !== false && (pan !== false || zoom !== false)
    if (!sharedScroll || !isUseful) return
    const texts: SharedScrollOptions =
      typeof sharedScroll === 'object' ? sharedScroll : {}
    const text = texts[kind] ?? defaultText(surface, kind)
    if (!text) return
    if (!hint) {
      hint = surface.ownerDocument.createElement('div')
      hint.className = HINT_CLASS
      hint.setAttribute('data-graphora-layer', 'scroll-hint')
      // It explains wheel and touch input only, so a screen reader skips it.
      hint.setAttribute('aria-hidden', 'true')
      Object.assign(hint.style, {
        position: 'absolute',
        zIndex: '10',
        left: '50%',
        top: '50%',
        transform: 'translate(-50%,-50%)',
        maxWidth: 'calc(100% - 32px)',
        boxSizing: 'border-box',
        padding: '8px 14px',
        borderRadius: '8px',
        pointerEvents: 'none',
        textAlign: 'center',
        font: 'var(--graphspotlight-scroll-hint-font, 15px/1.4 system-ui, sans-serif)',
        color: 'var(--graphspotlight-scroll-hint-color, #ffffff)',
        background: 'var(--graphspotlight-scroll-hint-background, #1f2937e6)'
      })
      surface.append(hint)
    }
    if (hint.textContent !== text) hint.textContent = text
    clearTimeout(timer)
    timer = setTimeout(hide, HINT_MS)
  }

  const wheel = (event: WheelEvent) => {
    if (!isTarget(event.target)) return
    if (event.ctrlKey || event.metaKey) hide()
    else if (!event.defaultPrevented) show('wheelHint')
  }
  const touches = (event: TouchEvent) =>
    Array.from(event.touches).filter(({ target }) =>
      surface.contains(target as Node)
    )
  const touchStart = (event: TouchEvent) => {
    const all = touches(event)
    if (all.length > 1) {
      twoFingers = true
      start = undefined
      hide()
    } else if (all[0] && isTarget(all[0].target))
      start = { x: all[0].clientX, y: all[0].clientY }
  }
  const touchMove = (event: TouchEvent) => {
    // Lifting one of the two fingers must not hand the rest to the page.
    if (twoFingers && policy().touch !== false) {
      if (event.cancelable) event.preventDefault()
      return
    }
    const touch = event.touches[0]
    if (
      start &&
      touch &&
      Math.hypot(touch.clientX - start.x, touch.clientY - start.y) >
        TOUCH_SLOP_PX
    ) {
      start = undefined
      show('touchHint')
    }
  }
  const touchEnd = (event: TouchEvent) => {
    start = undefined
    if (touches(event).length === 0) twoFingers = false
  }
  const listeners = [
    ['wheel', wheel, { passive: true }],
    ['touchstart', touchStart, { passive: true }],
    ['touchmove', touchMove, { passive: false }],
    ['touchend', touchEnd, { passive: true }],
    ['touchcancel', touchEnd, { passive: true }]
  ] as const

  const set = (next: boolean) => {
    if (next === active) return
    active = next
    twoFingers = false
    start = undefined
    if (!next) hide()
    for (const [type, listener, options] of listeners)
      if (next)
        surface.addEventListener(type, listener as EventListener, options)
      else surface.removeEventListener(type, listener as EventListener)
  }
  const sync = () => set(!!policy().sharedScroll)
  sync()
  return { sync, dispose: () => set(false) }
}

function defaultText(
  surface: HTMLElement,
  kind: 'wheelHint' | 'touchHint'
): string {
  if (kind === 'touchHint') return 'Use two fingers to move the graph'
  const platform = surface.ownerDocument.defaultView?.navigator.platform ?? ''
  return `Use ${/^(Mac|iP)/.test(platform) ? '⌘' : 'Ctrl'} + scroll to zoom the graph`
}

const WHEEL_PAUSE_MS = 200
const wheels = new WeakMap<HTMLElement, { trackpad: boolean; at: number }>()

/**
 * A guess, because browsers do not name the device. A trackpad scrolls in both
 * directions and in small steps. One movement keeps its first answer, because
 * a fast swipe can reach the step size of a mouse wheel.
 */
export function isTrackpadScroll(
  surface: HTMLElement,
  event: WheelEvent
): boolean {
  const last = wheels.get(surface)
  const at = event.timeStamp
  let trackpad =
    last && at - last.at < WHEEL_PAUSE_MS ? last.trackpad : guess(event)
  if (event.deltaMode === 0 && event.deltaX !== 0 && event.deltaY !== 0)
    trackpad = true
  wheels.set(surface, { trackpad, at })
  return trackpad
}

function guess(event: WheelEvent): boolean {
  // Firefox reports a mouse wheel in lines. Shift turns a wheel sideways.
  if (event.deltaMode !== 0) return false
  if (event.deltaX !== 0 && !event.shiftKey) return true
  const delta = event.deltaY || event.deltaX
  const { wheelDeltaY, wheelDeltaX } = event as WheelEvent & {
    readonly wheelDeltaY?: number
    readonly wheelDeltaX?: number
  }
  const notches = wheelDeltaY || wheelDeltaX
  // One notch of a mouse wheel counts 120 in Chrome, Edge and Safari.
  if (!notches) return Math.abs(delta) < 50
  return notches % 120 !== 0 && Math.abs(notches + 3 * delta) < 3
}
