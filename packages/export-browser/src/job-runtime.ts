import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import type {
  Browser,
  BrowserContext,
  BrowserServer,
  BrowserType,
  Page
} from 'playwright'
import {
  GRAPH_EXPORT_LIMITS as L,
  GraphExportJobError,
  type GraphExportRequest,
  type GraphExportOptions,
  type GraphExportResult,
  type GraphExportArtifact,
  type GraphExportPhase,
  type NormalizedExportRequest,
  type ExportPageResult
} from './types.js'
import { validateExportRequest } from './validate.js'

let active = false
const hash = (bytes: Uint8Array | string): string =>
  createHash('sha256').update(bytes).digest('hex')

class Deadline {
  private readonly end: number
  private reason: GraphExportJobError | null = null
  private readonly timer: ReturnType<typeof setTimeout>
  private readonly failure: Promise<never>
  private readonly abort: () => void
  constructor(
    private readonly signal: AbortSignal | undefined,
    milliseconds: number
  ) {
    this.end = Date.now() + milliseconds
    let reject!: (error: unknown) => void
    this.failure = new Promise((_, fail) => {
      reject = fail
    })
    void this.failure.catch(() => {})
    const stop = (error: GraphExportJobError) => {
      if (!this.reason) {
        this.reason = error
        reject(error)
      }
    }
    this.abort = () =>
      stop(
        new GraphExportJobError('ABORTED', 'Graph export was aborted', {
          cause: signal?.reason
        })
      )
    this.timer = setTimeout(
      () =>
        stop(
          new GraphExportJobError(
            'TIMEOUT',
            'Graph export exceeded its job deadline'
          )
        ),
      milliseconds
    )
    try {
      signal?.addEventListener('abort', this.abort, { once: true })
    } catch (cause) {
      clearTimeout(this.timer)
      try {
        signal?.removeEventListener('abort', this.abort)
      } catch (cleanupError) {
        throw new GraphExportJobError(
          'EXPORT_FAILED',
          'Deadline initialization failed',
          {
            cause,
            cleanupErrors: [cleanupError]
          }
        )
      }
      throw cause
    }
    if (signal?.aborted) this.abort()
  }
  check(): void {
    if (this.reason) throw this.reason
  }
  remaining(): number {
    this.check()
    return Math.max(1, Math.min(L.timeoutMs, this.end - Date.now()))
  }
  async wait<T>(promise: Promise<T>): Promise<T> {
    if (this.reason) {
      void promise.catch(() => {})
      throw this.reason
    }
    const result = await Promise.race([promise, this.failure])
    this.check()
    return result
  }
  dispose(): void {
    clearTimeout(this.timer)
    this.signal?.removeEventListener('abort', this.abort)
  }
}

async function boundedCleanup(
  action: () => Promise<unknown>,
  milliseconds: number
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      action(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Export cleanup operation timed out')),
          milliseconds
        )
      })
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** Internal positive-control seam; production uses the normal public Playwright BrowserType. */
export interface ExportBrowserDriver {
  launchServer: BrowserType['launchServer']
  connect: BrowserType['connect']
  /** Internal test seam; no caller JSON or public job option can replace code. */
  loadBundle?: () => Promise<string>
}

/** Default deny for page traffic; the explicit Node→loopback browser control is separate. */
export async function installExportNetworkGuard(
  context: BrowserContext,
  denied: () => void
): Promise<void> {
  await context.route('**/*', async (route) => {
    denied()
    await route.abort('blockedbyclient')
  })
  await context.routeWebSocket('**/*', (socket) => {
    denied()
    return socket.close({
      code: 1008,
      reason: 'Network disabled for graph export'
    })
  })
}

function options(
  input: GraphExportOptions
): Required<Pick<GraphExportOptions, 'timeoutMs'>> & GraphExportOptions {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new GraphExportJobError(
      'INVALID_INPUT',
      'Invalid graph export job options'
    )
  const allowed = ['signal', 'timeoutMs', 'executablePath', 'onPhase']
  for (const key of Reflect.ownKeys(input))
    if (!allowed.includes(String(key)))
      throw new GraphExportJobError(
        'INVALID_INPUT',
        `Unknown job option ${JSON.stringify(String(key))}. Allowed: ${allowed.join(', ')}.`
      )
  const { signal, executablePath, onPhase, timeoutMs: requestedTimeout } = input
  const timeoutMs = requestedTimeout ?? 10000
  if (signal !== undefined && !(signal instanceof AbortSignal))
    throw new GraphExportJobError(
      'INVALID_INPUT',
      'signal must be an AbortSignal'
    )
  if (
    !Number.isFinite(timeoutMs) ||
    timeoutMs < 1000 ||
    timeoutMs > L.timeoutMs ||
    (executablePath !== undefined && typeof executablePath !== 'string') ||
    (onPhase !== undefined && typeof onPhase !== 'function')
  )
    throw new GraphExportJobError(
      'INVALID_INPUT',
      'Invalid deadline, executable or phase callback'
    )
  return { signal, executablePath, onPhase, timeoutMs }
}

/** No browser import or launch occurs until this explicit, prevalidated call. */
export async function runGraphExportJob(
  request: GraphExportRequest,
  inputOptions: GraphExportOptions = {}
): Promise<GraphExportResult> {
  const startedAt = Date.now()
  const normalized = validateExportRequest(request)
  const settings = options(inputOptions)
  if (settings.signal?.aborted)
    throw new GraphExportJobError('ABORTED', 'Graph export was aborted', {
      cause: settings.signal.reason
    })
  if (active)
    throw new GraphExportJobError(
      'BUSY',
      'One graph export job may run at a time in this module instance'
    )
  active = true
  try {
    let chromium: BrowserType
    try {
      chromium = (await import('playwright')).chromium
    } catch (cause) {
      throw new GraphExportJobError(
        'BROWSER_UNAVAILABLE',
        'Install the optional Playwright peer and matching Chromium before running an export job',
        { cause }
      )
    }
    const timeoutMs = settings.timeoutMs - (Date.now() - startedAt)
    if (timeoutMs <= 0)
      throw new GraphExportJobError(
        'TIMEOUT',
        'Graph export exceeded its job deadline during initialization'
      )
    return await runExportWithDriver(
      normalized,
      { ...settings, timeoutMs },
      {
        launchServer: chromium.launchServer.bind(chromium),
        connect: chromium.connect.bind(chromium)
      }
    )
  } finally {
    active = false
  }
}

/** Internal driver seam for deterministic launch/connect/cleanup failure tests. */
export async function runExportWithDriver(
  request: NormalizedExportRequest,
  settings: Required<Pick<GraphExportOptions, 'timeoutMs'>> &
    GraphExportOptions,
  driver: ExportBrowserDriver
): Promise<GraphExportResult> {
  const deadline = new Deadline(settings.signal, settings.timeoutMs)
  let server: BrowserServer | null = null,
    browser: Browser | null = null,
    context: BrowserContext | null = null
  let original: unknown,
    failed = false,
    result: GraphExportResult | null = null,
    deniedRequests = 0
  const phase = (value: GraphExportPhase) => {
    deadline.check()
    const returned: unknown = settings.onPhase?.(value)
    if (returned && typeof returned === 'object' && 'then' in returned) {
      void Promise.resolve(returned).catch(() => {})
      throw new GraphExportJobError(
        'INVALID_INPUT',
        'Phase callbacks must return void synchronously'
      )
    }
    deadline.check()
  }
  try {
    phase('launching')
    // Await the public launch timeout itself: never abandon an in-flight launch
    // via Promise.race before receiving the only public owned-process handle.
    server = await driver.launchServer({
      host: '127.0.0.1',
      port: 0,
      timeout: deadline.remaining(),
      executablePath: settings.executablePath,
      headless: true,
      args: ['--disable-background-networking', '--disable-component-update']
    })
    deadline.check()
    phase('connecting')
    const endpoint = new URL(server.wsEndpoint())
    if (
      endpoint.hostname !== '127.0.0.1' &&
      endpoint.hostname !== 'localhost' &&
      endpoint.hostname !== '[::1]'
    )
      throw new GraphExportJobError(
        'EXPORT_FAILED',
        'Browser control endpoint must be loopback'
      )
    browser = await deadline.wait(
      driver.connect(server.wsEndpoint(), { timeout: deadline.remaining() })
    )
    context = await deadline.wait(
      browser.newContext({
        viewport: { width: 1200, height: 800 },
        deviceScaleFactor: 1,
        serviceWorkers: 'block',
        acceptDownloads: false
      })
    )
    await deadline.wait(
      installExportNetworkGuard(context, () => {
        deniedRequests++
      })
    )
    const page = await deadline.wait(context.newPage())
    phase('rendering')
    await deadline.wait(
      page.setContent(
        '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; script-src &#39;unsafe-inline&#39;; style-src &#39;unsafe-inline&#39;; img-src data:; font-src &#39;none&#39;; connect-src &#39;none&#39;; worker-src &#39;none&#39;"></head><body></body></html>'
      )
    )
    const bundle = await deadline.wait(
      driver.loadBundle
        ? driver.loadBundle()
        : readFile(new URL('./browser-bundle.js', import.meta.url), 'utf8')
    )
    await deadline.wait(page.addScriptTag({ content: bundle }))
    const scene = await deadline.wait(
      page.evaluate(async (input: string) => {
        const run = (
          globalThis as unknown as {
            __graphoraExportScene: (
              request: NormalizedExportRequest
            ) => Promise<ExportPageResult>
          }
        ).__graphoraExportScene
        return run(JSON.parse(input) as NormalizedExportRequest)
      }, JSON.stringify(request))
    )
    if (deniedRequests)
      throw new GraphExportJobError(
        'NETWORK_BLOCKED',
        'Graph export attempted prohibited page traffic'
      )
    const artifacts: GraphExportArtifact[] = []
    const add = (format: GraphExportArtifact['format'], bytes: Uint8Array) => {
      if (
        bytes.byteLength > L.fileBytes ||
        bytes.byteLength +
          artifacts.reduce((sum, item) => sum + item.bytes.byteLength, 0) >
          L.totalBytes
      )
        throw new GraphExportJobError(
          'OUTPUT_LIMIT',
          'Graph export exceeded encoded output bounds'
        )
      artifacts.push(Object.freeze({ format, bytes, sha256: hash(bytes) }))
    }
    if (request.formats.includes('png')) {
      if (!scene.pngDataUrl?.startsWith('data:image/png;base64,'))
        throw new GraphExportJobError(
          'EXPORT_FAILED',
          'Renderer did not produce a PNG'
        )
      add(
        'png',
        Buffer.from(
          scene.pngDataUrl.slice('data:image/png;base64,'.length),
          'base64'
        )
      )
    }
    if (request.formats.includes('svg')) {
      if (!scene.svgMarkup)
        throw new GraphExportJobError(
          'EXPORT_FAILED',
          'Renderer did not produce SVG'
        )
      add('svg', Buffer.from(scene.svgMarkup))
    }
    if (request.formats.includes('pdf')) {
      phase('printing')
      if (!scene.svgMarkup)
        throw new GraphExportJobError(
          'EXPORT_FAILED',
          'PDF requires the rendered SVG scene'
        )
      await deadline.wait(
        preparePrintPage(page, scene.svgMarkup, request.paper)
      )
      add(
        'pdf',
        await deadline.wait(
          page.pdf({
            printBackground: true,
            preferCSSPageSize: true,
            displayHeaderFooter: false,
            tagged: true
          })
        )
      )
    }
    deadline.check()
    if (deniedRequests)
      throw new GraphExportJobError(
        'NETWORK_BLOCKED',
        'Graph export attempted prohibited page traffic'
      )
    result = Object.freeze({
      artifacts: Object.freeze(artifacts),
      manifest: Object.freeze({
        schemaVersion: 1 as const,
        inputSha256: request.inputSha256,
        browserVersion: browser.version(),
        nodeCount: request.graph.nodes.length,
        edgeCount: request.graph.edges?.length ?? 0,
        networkRequests: deniedRequests,
        fonts: Object.freeze({
          policy: 'system-sans' as const,
          requested: Object.freeze([...scene.fontFamilies]),
          readiness: 'loaded' as const
        }),
        png: scene.png === null ? null : Object.freeze({ ...scene.png }),
        svg:
          scene.svg === null
            ? null
            : Object.freeze({
                ...scene.svg,
                viewBox: Object.freeze([...scene.svg.viewBox]),
                omittedLayerIds: Object.freeze([...scene.svg.omittedLayerIds])
              }),
        pdf: request.formats.includes('pdf')
          ? Object.freeze({
              ...request.paper,
              pagination: 'single-page-fit' as const,
              sourceSvgSha256: hash(scene.svgMarkup!)
            })
          : null,
        files: Object.freeze(
          artifacts.map((item) =>
            Object.freeze({
              format: item.format,
              bytes: item.bytes.byteLength,
              sha256: item.sha256
            })
          )
        )
      })
    })
  } catch (error) {
    failed = true
    original = error
  }
  deadline.dispose()
  const cleanupErrors: unknown[] = []
  for (const [resource, milliseconds] of [
    [context, 500],
    [browser, 500],
    [server, 1000]
  ] as const) {
    if (resource !== null)
      try {
        await boundedCleanup(() => resource.close(), milliseconds)
      } catch (error) {
        cleanupErrors.push(error)
      }
  }
  if (server !== null)
    try {
      if (
        server.process().exitCode === null &&
        server.process().signalCode === null
      )
        await boundedCleanup(() => server!.kill(), 500)
    } catch (error) {
      cleanupErrors.push(error)
    }
  if (!failed && settings.signal?.aborted) {
    failed = true
    original = new GraphExportJobError('ABORTED', 'Graph export was aborted', {
      cause: settings.signal.reason
    })
  }
  if (failed) {
    throw new GraphExportJobError(
      original instanceof GraphExportJobError ? original.code : 'EXPORT_FAILED',
      original instanceof GraphExportJobError
        ? original.message
        : 'Graph export failed',
      { cause: original, cleanupErrors }
    )
  }
  if (cleanupErrors.length)
    throw new GraphExportJobError(
      'CLEANUP_FAILED',
      'Graph export cleanup failed',
      { cleanupErrors }
    )
  if (!result)
    throw new GraphExportJobError(
      'EXPORT_FAILED',
      'Graph export produced no result'
    )
  const returned: unknown = settings.onPhase?.('complete')
  if (returned && typeof returned === 'object' && 'then' in returned) {
    void Promise.resolve(returned).catch(() => {})
    throw new GraphExportJobError(
      'INVALID_INPUT',
      'Phase callbacks must return void synchronously'
    )
  }
  if (settings.signal?.aborted)
    throw new GraphExportJobError('ABORTED', 'Graph export was aborted', {
      cause: settings.signal.reason
    })
  return result
}

async function preparePrintPage(
  page: Page,
  svg: string,
  paper: NormalizedExportRequest['paper']
): Promise<void> {
  const width = paper.widthMm - 2 * paper.marginMm,
    height = paper.heightMm - 2 * paper.marginMm
  await page.setContent(
    `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'"><style>@page{size:${paper.widthMm}mm ${paper.heightMm}mm;margin:${paper.marginMm}mm}html,body{margin:0;padding:0;width:${width}mm;height:${height}mm;overflow:hidden}#scene{width:100%;height:100%;overflow:hidden}svg{display:block;width:100%;height:100%}</style></head><body><div id="scene"></div></body></html>`
  )
  await page.evaluate(async (markup) => {
    const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml')
    if (parsed.querySelector('parsererror,script,foreignObject,image'))
      throw new Error('Unsupported SVG content for print')
    const root = document.importNode(parsed.documentElement, true)
    root.setAttribute('preserveAspectRatio', 'xMidYMid meet')
    document.querySelector('#scene')!.replaceChildren(root)
    await document.fonts.ready
  }, svg)
}
