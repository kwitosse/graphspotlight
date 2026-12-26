import {
  AppBridge,
  PostMessageTransport
} from '@modelcontextprotocol/ext-apps/app-bridge'
import type { CallToolResult } from '@modelcontextprotocol/client'

declare global {
  interface Window {
    callTool: (params: unknown) => Promise<CallToolResult>
    chat: typeof chat
  }
}

/** What an assistant does with a view, reduced to what the check needs. */
const chat = {
  messages: [] as unknown[],
  contexts: [] as { content?: unknown[] }[],
  files: [] as unknown[],
  bridge: undefined as AppBridge | undefined,

  async open(html: string, context: Record<string, unknown>) {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts')
    const size = (width: string, height: string) =>
      Object.assign(frame.style, { width, height, border: '0' })
    size('100%', '0')
    const ready = new Promise((resolve) => (frame.onload = resolve))
    document.body.replaceChildren(frame)
    const bridge = new AppBridge(
      null,
      { name: 'check', version: '1' },
      {
        serverTools: {},
        message: {},
        updateModelContext: { text: {} },
        downloadFile: {}
      },
      { hostContext: context }
    )
    this.bridge = bridge
    bridge.oncalltool = (params) => window.callTool(params)
    // Like VS Code, which takes no question while something is attached.
    bridge.onmessage = async (params) => {
      if (this.contexts.at(-1)?.content?.length) return { isError: true }
      this.messages.push(params)
      return {}
    }
    bridge.onupdatemodelcontext = async (params) => (
      this.contexts.push(params),
      {}
    )
    bridge.ondownloadfile = async (params) => (this.files.push(params), {})
    bridge.onsizechange = ({ height }) => size('100%', `${height}px`)
    bridge.onrequestdisplaymode = async ({ mode }) => {
      size('100%', mode === 'fullscreen' ? '100vh' : '0')
      bridge.setHostContext({ ...context, displayMode: mode })
      return { mode }
    }
    const initialized = new Promise<void>(
      (resolve) => (bridge.oninitialized = () => resolve())
    )
    // The same rules as the reference host: no network, inline code only.
    const rules =
      "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; worker-src blob:; connect-src 'none'"
    await bridge.connect(
      new PostMessageTransport(frame.contentWindow!, frame.contentWindow!)
    )
    frame.srcdoc = html.replace(
      '<head>',
      () =>
        `<head><meta http-equiv="Content-Security-Policy" content="${rules}">`
    )
    await Promise.all([ready, initialized])
  }
}
window.chat = chat
