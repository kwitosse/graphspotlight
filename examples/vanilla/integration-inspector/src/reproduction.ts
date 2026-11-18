/** App-owned async boundary: no error objects or updates survive disposal. */
export function createReproductionGate<T>(
  initialRunner: () => Promise<T>,
  initialPublish: (
    state: { status: 'pending' | 'failed' } | { status: 'completed'; value: T }
  ) => void
) {
  let runner: (() => Promise<T>) | null = initialRunner
  let publish: typeof initialPublish | null = initialPublish
  let pending = false
  return {
    async run() {
      if (!runner || pending) return
      pending = true
      publish?.({ status: 'pending' })
      try {
        const value = await runner()
        publish?.({ status: 'completed', value })
      } catch {
        publish?.({ status: 'failed' })
      } finally {
        pending = false
      }
    },
    dispose() {
      runner = null
      publish = null
    }
  }
}
