import type { GraphInputPolicy } from './pointer-controller.js'

/**
 * Two tools that most drawing programs have. `select` draws a rectangle on the
 * background, and the middle mouse button or two fingers move the graph. `hand`
 * only moves and zooms the graph, wherever a person presses.
 */
export const GRAPH_INPUT_MODES: Readonly<
  Record<'select' | 'hand', GraphInputPolicy>
> = Object.freeze({
  select: Object.freeze({
    regionSelection: Object.freeze({ activation: 'background' }),
    middleButtonPan: true
  }),
  hand: Object.freeze({
    click: false,
    selection: false,
    drag: false,
    dragGroups: false,
    regionSelection: false
  })
})

export interface GraphInputModesOptions<Mode extends string> {
  /** What each mode changes. Defaults to `GRAPH_INPUT_MODES`. */
  readonly modes?: Readonly<Record<Mode, GraphInputPolicy>>
  /** Defaults to the first mode. */
  readonly initial?: Mode
  /** Applies in every mode, unless the mode says something else. */
  readonly base?: GraphInputPolicy
}

/** Keys such as `'v'` or `'Space'`, without Ctrl, Alt or Command. */
export interface GraphInputModeKeys<Mode extends string> {
  /** Switches to a mode. */
  readonly press?: Readonly<Record<string, Mode>>
  /** Uses a mode only while the key is held. */
  readonly hold?: Readonly<Record<string, Mode>>
}

export interface GraphInputModes<Mode extends string> {
  /** The mode in use, which can be a held one. */
  getMode(): Mode
  setMode(mode: Mode): void
  /** Uses a mode until the returned function runs. The last one wins. */
  hold(mode: Mode): () => void
  /** The policy of the mode in use, for `policy` or `interactive`. */
  policy(): GraphInputPolicy
  onChange(listener: (mode: Mode) => void): () => void
  /**
   * Listens for keys on an element that contains the graph. Text fields keep
   * their keys, and buttons keep Space and Enter. A key that arrives during a
   * press waits for its end, so that no drag stops halfway.
   */
  bindKeys(target: HTMLElement, keys: GraphInputModeKeys<Mode>): () => void
  /** Removes the listeners and keys. */
  dispose(): void
}

const FIELDS =
  'input,textarea,select,[contenteditable]:not([contenteditable="false"])'
const BUTTONS = 'button,a[href],summary,[role="button"]'

/**
 * Tools that people switch between, such as selecting and moving the graph. Pass
 * `modes.policy` to `attachGraphInput`, or the result of `modes.policy()` to a
 * graph component and set it again in `onChange`.
 */
export function createGraphInputModes<
  Mode extends string = keyof typeof GRAPH_INPUT_MODES
>(options: GraphInputModesOptions<Mode> = {}): GraphInputModes<Mode> {
  const modes = (options.modes ?? GRAPH_INPUT_MODES) as Readonly<
    Record<Mode, GraphInputPolicy>
  >
  const check = (mode: Mode): Mode => {
    if (!Object.hasOwn(modes, mode))
      throw new TypeError(`Unknown graph input mode: ${String(mode)}.`)
    return mode
  }
  // One object per mode, so that a component sees when nothing has changed.
  const policies = Object.fromEntries(
    Object.entries<GraphInputPolicy>(modes).map(([mode, policy]) => [
      mode,
      Object.freeze({ ...options.base, ...policy })
    ])
  ) as Record<Mode, GraphInputPolicy>
  let chosen = check(options.initial ?? (Object.keys(modes)[0] as Mode))
  const held: { readonly mode: Mode }[] = []
  const listeners = new Set<(mode: Mode) => void>()
  const bound = new Set<() => void>()
  const getMode = (): Mode => held.at(-1)?.mode ?? chosen
  const change = (apply: () => void): void => {
    const before = getMode()
    apply()
    const after = getMode()
    if (after !== before) for (const listener of [...listeners]) listener(after)
  }
  const setMode = (mode: Mode): void => {
    check(mode)
    change(() => (chosen = mode))
  }
  const hold = (mode: Mode): (() => void) => {
    const entry = { mode: check(mode) }
    change(() => held.push(entry))
    return () => {
      const index = held.indexOf(entry)
      if (index >= 0) change(() => held.splice(index, 1))
    }
  }

  return Object.freeze({
    getMode,
    setMode,
    hold,
    policy: () => policies[getMode()],
    onChange(listener: (mode: Mode) => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    bindKeys(target: HTMLElement, keys: GraphInputModeKeys<Mode>) {
      const named = (of: Readonly<Record<string, Mode>> = {}) =>
        new Map(
          Object.entries<Mode>(of).map(([key, mode]) => [
            key === 'Space' ? ' ' : key.toLowerCase(),
            check(mode)
          ])
        )
      const press = named(keys.press)
      const holds = named(keys.hold)
      const releases = new Map<string, () => void>()
      const pointers = new Set<number>()
      let waiting: (() => void)[] = []
      const whenFree = (action: () => void): void => {
        if (pointers.size > 0) waiting.push(action)
        else action()
      }
      const runWaiting = (): void => {
        if (pointers.size > 0) return
        const actions = waiting
        waiting = []
        for (const action of actions) action()
      }
      const releaseAll = (): void => {
        for (const release of releases.values()) whenFree(release)
        releases.clear()
      }
      const onKeyDown = (event: KeyboardEvent): void => {
        const key = event.key.toLowerCase()
        const [origin] = event.composedPath?.() ?? []
        const inside = (selector: string) =>
          [event.target, origin].some((element) =>
            Boolean((element as Element | null)?.closest?.(selector))
          )
        if (
          event.defaultPrevented ||
          event.isComposing ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          inside(FIELDS) ||
          ((key === ' ' || key === 'enter') && inside(BUTTONS))
        )
          return
        const holdMode = holds.get(key)
        const pressMode = press.get(key)
        if (holdMode === undefined && pressMode === undefined) return
        // Space would scroll the page.
        event.preventDefault()
        if (event.repeat) return
        if (holdMode === undefined) whenFree(() => setMode(pressMode!))
        else if (!releases.has(key)) {
          let release: (() => void) | undefined
          let released = false
          whenFree(() => {
            if (!released) release = hold(holdMode)
          })
          releases.set(key, () => {
            released = true
            release?.()
          })
        }
      }
      const onKeyUp = (event: KeyboardEvent): void => {
        const key = event.key.toLowerCase()
        const release = releases.get(key)
        if (!release) return
        releases.delete(key)
        whenFree(release)
      }
      const onPointerDown = ({ pointerId }: PointerEvent): void => {
        // On a busy page, the next press can come before the timer below.
        runWaiting()
        pointers.add(pointerId)
      }
      const onPointerEnd = ({ pointerId }: PointerEvent): void => {
        if (!pointers.delete(pointerId)) return
        // The graph handles the end of the press first.
        setTimeout(runWaiting)
      }
      // Without a tab index, a click would leave the focus where it was.
      const makesFocusable =
        target !== target.ownerDocument.body && !target.hasAttribute('tabindex')
      if (makesFocusable) target.tabIndex = -1
      const view = target.ownerDocument.defaultView!
      const controller = new AbortController()
      const { signal } = controller
      target.addEventListener('keydown', onKeyDown, { signal })
      target.addEventListener('pointerdown', onPointerDown, {
        capture: true,
        signal
      })
      // The key and the pointer can be let go of anywhere on the page.
      view.addEventListener('keyup', onKeyUp, { capture: true, signal })
      view.addEventListener('blur', releaseAll, { signal })
      for (const type of ['pointerup', 'pointercancel'] as const)
        view.addEventListener(type, onPointerEnd, { capture: true, signal })
      const stop = (): void => {
        controller.abort()
        if (makesFocusable) target.removeAttribute('tabindex')
        pointers.clear()
        releaseAll()
        waiting = []
        bound.delete(stop)
      }
      bound.add(stop)
      return stop
    },
    dispose() {
      for (const stop of [...bound]) stop()
      listeners.clear()
    }
  })
}
