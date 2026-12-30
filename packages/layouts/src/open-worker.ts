/** The local worker for each file. */
const started = new Map<string, string>()

/** Whether a file is on another address than the page, as with a CDN. */
function isForeign(url: string): boolean {
  return (
    /^https?:/.test(url) &&
    typeof globalThis.origin === 'string' &&
    new URL(url).origin !== globalThis.origin
  )
}

/**
 * Starts a worker of this package. Browsers start workers only from the address
 * of the page. When the package comes from another one, a tiny local worker
 * imports the file, which is allowed.
 *
 * `open` keeps the `new Worker(new URL(…))` that bundlers look for.
 */
export function openWorker(
  file: string,
  name: string,
  open: () => Worker
): Worker {
  // Not `new URL(file, import.meta.url)`, so that bundlers do not copy the file
  // a second time.
  const base = import.meta.url
  if (!isForeign(base)) return open()
  const { href } = new URL(file, base)
  let local = started.get(href)
  if (local === undefined) {
    const code = `import ${JSON.stringify(href)}`
    // A file opened with a double click has no address of its own, and Chrome
    // runs no module from a blob there. Elsewhere a blob keeps the address of
    // the page, which the other server may check.
    local =
      globalThis.origin === 'null'
        ? `data:text/javascript,${encodeURIComponent(code)}`
        : URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
    started.set(href, local)
  }
  const worker = new Worker(local, { type: 'module', name })
  // A file that does not load reports no reason, so say what can be wrong.
  const explain = (event: Event): void => {
    if ((event as ErrorEvent).message) return
    event.stopImmediatePropagation()
    worker.removeEventListener('error', explain)
    worker.dispatchEvent(
      new ErrorEvent('error', {
        message:
          `Could not start the layout worker from ${href}. Check that this file loads. ` +
          'A Content-Security-Policy needs `worker-src blob:` when the library comes from another address. ' +
          'If your build moved the file, pass your own worker to the layout.'
      })
    )
  }
  worker.addEventListener('error', explain)
  return worker
}
