/** Application scheduling only; cancellation also releases a frame in a hidden document. */
export function waitForAnimationFrame(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let handle: number | undefined
    let settled = false
    const stop = () => {
      if (settled) return
      settled = true
      if (handle !== undefined) cancelAnimationFrame(handle)
      signal.removeEventListener('abort', stop)
      reject(new DOMException('Dependency operation aborted.', 'AbortError'))
    }
    if (signal.aborted) {
      stop()
      return
    }
    signal.addEventListener('abort', stop, { once: true })
    try {
      handle = requestAnimationFrame(() => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', stop)
        resolve()
      })
    } catch (error) {
      settled = true
      signal.removeEventListener('abort', stop)
      reject(error)
    }
  })
}
