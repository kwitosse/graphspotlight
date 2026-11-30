/** The query must match the current screen resolution each time it is armed. */
export function observeDevicePixelRatio(
  view: Window | null | undefined,
  onChange: () => void
): () => void {
  let query: MediaQueryList | undefined
  let active = true

  const remove = () => {
    query?.removeEventListener?.('change', update)
    query = undefined
  }
  const watch = () => {
    query = view?.matchMedia?.(`(resolution: ${view.devicePixelRatio}dppx)`)
    query?.addEventListener?.('change', update)
  }
  const update = () => {
    if (!active) return
    remove()
    watch()
    onChange()
  }

  watch()
  return () => {
    active = false
    remove()
  }
}
