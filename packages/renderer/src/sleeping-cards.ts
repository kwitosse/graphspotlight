/** Cards that fall asleep in one step. */
const STEP = 128

export interface SleepingCards {
  has(key: string): boolean
  readonly size: number
  /**
   * The browser skips the content of these cards from now on, at most `STEP` of
   * them. False once there is nothing left to do.
   */
  sleep(cards: Iterable<readonly [string, HTMLElement | undefined]>): boolean
  /** The next frame shows the content again. False if it was awake. */
  wake(key: string): boolean
}

/**
 * Cards far outside of the view stay in the document, but the browser lays
 * out, paints and hits none of them. `display: none` would do that too. Then
 * animations would start again each time, and a chart in a card would see that
 * it has no width.
 */
export function createSleepingCards(): SleepingCards {
  const asleep = new Map<string, HTMLElement>()
  return {
    has: (key) => asleep.has(key),
    get size() {
      return asleep.size
    },
    sleep(cards) {
      const next: [string, HTMLElement, number, number][] = []
      // All reads come before the writes, so the page is laid out once.
      for (const [key, element] of cards) {
        if (!element || asleep.has(key)) continue
        const { offsetWidth, offsetHeight } = element
        if (
          offsetWidth === 0 ||
          offsetHeight === 0 ||
          // The focus would jump to the start of the page.
          element.contains(element.ownerDocument.activeElement)
        )
          continue
        next.push([key, element, offsetWidth, offsetHeight])
        if (next.length === STEP) break
      }
      for (const [key, element, width, height] of next) {
        asleep.set(key, element)
        const { style } = element
        style.setProperty('contain-intrinsic-size', `${width}px ${height}px`)
        style.setProperty('content-visibility', 'hidden')
        style.visibility = 'hidden'
      }
      return next.length === STEP
    },
    wake(key) {
      const style = asleep.get(key)?.style
      style?.removeProperty('content-visibility')
      style?.removeProperty('contain-intrinsic-size')
      return asleep.delete(key)
    }
  }
}
