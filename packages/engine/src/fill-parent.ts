const SIZING_STYLES = [
  'width',
  'height',
  'minWidth',
  'minHeight',
  'flex',
  'position',
  'inset',
  'aspectRatio',
  'display'
] as const

export interface ParentFill {
  /** Call it after the class or the style of the host may have changed. */
  update(): void
  dispose(): void
}

/**
 * Lets a graph fill its parent as long as the app gives it no size of its own.
 * An empty `div` is as tall as its content, so a graph would otherwise be 1 px
 * tall in a parent that has a height.
 *
 * A size from a class, a style or the layout around the host always wins. A
 * parent without a height gives the graph none either.
 */
export function fillParent(host: HTMLElement): ParentFill {
  const view = host.ownerDocument?.defaultView
  const parent = host.parentElement
  if (!view?.getComputedStyle || !host.style || !parent)
    return { update() {}, dispose() {} }

  const { style } = host
  const own = new Map<string, string>()
  const set = (name: string, value: string) => {
    if (style.getPropertyValue(name) !== '') return
    style.setProperty(name, value)
    own.set(name, style.getPropertyValue(name))
  }
  const undo = () => {
    for (const [name, value] of own)
      if (style.getPropertyValue(name) === value) style.removeProperty(name)
    own.clear()
  }

  /** Reads something with a style that is never painted. */
  const probe = <T>(name: string, value: string, read: () => T): T => {
    const before = style.getPropertyValue(name)
    style.setProperty(name, value)
    try {
      return read()
    } finally {
      if (before === '') style.removeProperty(name)
      else style.setProperty(name, before)
    }
  }
  /** The axes on which the host has no room. Its content does not count. */
  const emptyAxes = () =>
    probe('contain', 'size', () => {
      const css = view.getComputedStyle(host)
      const px = (value: string) => parseFloat(value) || 0
      const width =
        host.clientWidth - px(css.paddingLeft) - px(css.paddingRight)
      const height =
        host.clientHeight - px(css.paddingTop) - px(css.paddingBottom)
      return (['width', 'height'] as const).filter(
        (axis) => (axis === 'width' ? width : height) < 1
      )
    })
  /** Without a box, the computed size is the declared one and not in pixels. */
  const isUndeclared = (axis: 'width' | 'height') =>
    probe('display', 'none', () => view.getComputedStyle(host)[axis] === 'auto')

  let observer: ResizeObserver | undefined
  const stopWaiting = () => {
    observer?.disconnect()
    observer = undefined
  }
  const sizing = () =>
    [host.className, ...SIZING_STYLES.map((name) => style[name])].join('|')
  let seen = ''
  const fill = () => {
    arrange()
    seen = sizing()
  }
  const arrange = () => {
    undo()
    const empty = emptyAxes()
    if (empty.length > 0) {
      for (const axis of empty.filter(isUndeclared)) {
        set(axis, '100%')
        set(`min-${axis}`, '0px')
        set('box-sizing', 'border-box')
      }
      if (emptyAxes().length > 0) {
        // Styles that load later, or a tab that opens, can still give a size.
        undo()
        if (!observer && typeof view.ResizeObserver === 'function') {
          observer = new view.ResizeObserver(fill)
          observer.observe(parent)
        }
        return
      }
    }
    stopWaiting()
  }

  fill()
  return {
    update() {
      if (sizing() !== seen) fill()
    },
    dispose() {
      stopWaiting()
      undo()
    }
  }
}
