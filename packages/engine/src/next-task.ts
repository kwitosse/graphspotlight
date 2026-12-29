/** With more nodes than this, work is split where that costs a moment. */
export const MANY_NODES = 1000

/** Lets the page do something else, such as react to a click. */
export const nextTask = (): Promise<void> =>
  new Promise((resolve) => {
    // Browsers slow timers down in background tabs, but not messages.
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => resolve(port1.close())
    port2.postMessage(null)
  })
