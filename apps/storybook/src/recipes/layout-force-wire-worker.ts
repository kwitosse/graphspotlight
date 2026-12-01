import { createForceLayout } from '@graphspotlight/layouts'
import type {
  BrowserForceLayoutRequest,
  BrowserForceLayoutResponse
} from '@graphspotlight/layouts/browser'

const host = self as unknown as {
  addEventListener(
    event: 'message',
    listener: (event: MessageEvent<BrowserForceLayoutRequest>) => void
  ): void
  postMessage(message: BrowserForceLayoutResponse): void
}
host.addEventListener('message', ({ data }) => {
  const { runId, options, snapshot } = data
  try {
    const result = createForceLayout(options).run(snapshot)
    host.postMessage({ type: 'result', runId, result })
  } catch (error) {
    host.postMessage({ type: 'error', runId, message: String(error) })
  }
})
