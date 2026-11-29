import { describe, expect, it, vi } from 'vitest'
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
  mkdir
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  runGraphExportJob,
  GRAPH_EXPORT_LIMITS as L,
  type GraphExportRequest,
  type GraphExportResult
} from '@graphspotlight/export-browser'
import { validateExportRequest } from '../packages/export-browser/src/validate.js'
import {
  runExportWithDriver,
  type ExportBrowserDriver
} from '../packages/export-browser/src/job-runtime.js'
import {
  publishGraphExport,
  readGraphFile
} from '../packages/export-browser/src/publication.js'

const graph = JSON.stringify({
  nodes: [
    { id: 'a', label: 'Alpha', position: { x: -50, y: 0 } },
    { id: 'b', label: 'Beta', position: { x: 50, y: 0 } }
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b' }]
})
const request = { graphJson: graph }
function fakeDriver() {
  let exited = false
  const server = {
    wsEndpoint: () => 'ws://127.0.0.1:12345/owned',
    process: () => ({ exitCode: exited ? 0 : null, signalCode: null }),
    close: vi.fn(async () => {
      exited = true
    }),
    kill: vi.fn(async () => {
      exited = true
    })
  }
  const scene = {
    pngDataUrl: 'data:image/png;base64,AQID',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>',
    png: { width: 1, height: 1, pixelRatio: 1, scope: 'graph', empty: false },
    svg: {
      width: 10,
      height: 10,
      viewBox: [0, 0, 10, 10],
      scope: 'graph',
      empty: false,
      omittedLayerIds: [],
      containsRasterImages: false
    },
    fontFamilies: ['Arial']
  }
  const page = {
    setContent: vi.fn(async () => {}),
    addScriptTag: vi.fn(async () => {}),
    evaluate: vi.fn(async () => scene),
    pdf: vi.fn(async () => new Uint8Array([1, 2, 3]))
  }
  const context = {
    route: vi.fn(async () => {}),
    routeWebSocket: vi.fn(async () => {}),
    newPage: vi.fn(async () => page),
    close: vi.fn(async () => {})
  }
  const browser = {
    newContext: vi.fn(async () => context),
    close: vi.fn(async () => {}),
    version: () => 'controlled-unit-driver'
  }
  const driver = {
    launchServer: vi.fn(async () => server),
    connect: vi.fn(async () => browser),
    loadBundle: async () => '// controlled fixture; never an actual browser'
  }
  return {
    driver,
    server,
    browser,
    context,
    page,
    asDriver: driver as unknown as ExportBrowserDriver
  }
}
const runFake = (fixture: ReturnType<typeof fakeDriver>, settings = {}) =>
  runExportWithDriver(
    validateExportRequest(request),
    { timeoutMs: 1000, ...settings },
    fixture.asDriver
  )

describe('headless export preflight, without a browser', () => {
  it('captures graph text once for parsing and provenance', () => {
    let reads = 0
    const captured = validateExportRequest({
      get graphJson() {
        reads++
        return reads === 1 ? graph : 'invalid second read'
      }
    })
    expect(reads).toBe(1)
    expect(captured.inputSha256).toMatch(/^[a-f0-9]{64}$/)
  })
  it('releases the deadline timer when signal registration throws', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const failure = new Error('registration failed')
    vi.spyOn(controller.signal, 'addEventListener').mockImplementation(() => {
      throw failure
    })
    try {
      await expect(
        runFake(fakeDriver(), { signal: controller.signal })
      ).rejects.toBe(failure)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.restoreAllMocks()
      vi.useRealTimers()
    }
  })
  it('preserves JSON graph and requires explicit layout for missing positions', () => {
    const normalized = validateExportRequest(request)
    expect(normalized.graph).toEqual(JSON.parse(graph))
    expect(normalized.formats).toEqual(['png', 'svg', 'pdf'])
    expect(() =>
      validateExportRequest({ graphJson: '{"nodes":[{"id":"a"}]}' })
    ).toThrow('positioned')
    expect(
      validateExportRequest({
        graphJson: '{"nodes":[{"id":"a"}]}',
        layout: 'circular'
      }).layout
    ).toBe('circular')
  })
  it.each([
    { ...request, graphJson: 'not JSON' },
    { ...request, formats: ['pdf', 'pdf'] },
    { ...request, style: { nodeFill: 'url(https://example.invalid)' } },
    { ...request, style: { fontFamily: 'remote' } },
    { ...request, paper: { preset: 'a4', widthMm: 100, heightMm: 100 } },
    { ...request, paper: { widthMm: 0, heightMm: 100 } },
    { ...request, pixelRatio: Infinity },
    { ...request, images: ['https://example.invalid'] }
  ])(
    'rejects invalid or unsupported request before browser loading: %o',
    async (input) => {
      await expect(
        runGraphExportJob(input as GraphExportRequest)
      ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    }
  )
  it('enforces byte, depth, topology and aggregate text limits', () => {
    expect(() =>
      validateExportRequest({ graphJson: ' '.repeat(L.inputBytes + 1) })
    ).toThrow('MiB')
    expect(() =>
      validateExportRequest({
        graphJson: JSON.stringify({
          nodes: [{ id: 'a', label: 'é'.repeat(600000) }]
        })
      })
    ).toThrow('MiB')
    expect(() =>
      validateExportRequest({
        graphJson: JSON.stringify({
          nodes: Array.from({ length: L.nodes + 1 }, (_, id) => ({ id }))
        }),
        layout: 'circular'
      })
    ).toThrow('node/edge')
    expect(() =>
      validateExportRequest({
        graphJson: JSON.stringify({
          nodes: Array.from({ length: 33 }, (_, id) => ({
            id,
            label: 'x'.repeat(4096)
          }))
        }),
        layout: 'circular'
      })
    ).toThrow('total label')
    let data: unknown = 'leaf'
    for (let i = 0; i < 40; i++) data = { nested: data }
    expect(() =>
      validateExportRequest({
        graphJson: JSON.stringify({ nodes: [{ id: 'a', data }] }),
        layout: 'circular'
      })
    ).toThrow('nesting')
  })
  it('validates paper and selection bounds without changing the supplied graph', () => {
    expect(() =>
      validateExportRequest({
        graphJson: JSON.stringify({
          nodes: [
            {
              id: 'a',
              position: { x: 0, y: 0 },
              attributes: {
                'graphora:style': {
                  radius: 1e9,
                  label: { fontFamily: 'external' }
                }
              }
            }
          ]
        })
      })
    ).toThrow('Per-item style')
    expect(
      validateExportRequest({
        ...request,
        paper: { preset: 'letter', marginMm: 5 }
      }).paper
    ).toEqual({ widthMm: 215.9, heightMm: 279.4, marginMm: 5 })
    expect(() =>
      validateExportRequest({
        ...request,
        scope: 'selection',
        nodeIds: ['x'.repeat(4097)]
      })
    ).toThrow('selection')
    expect(() => validateExportRequest({ ...request, nodeIds: ['a'] })).toThrow(
      'selection scope'
    )
    expect(request.graphJson).toBe(graph)
  })
})

describe('job ownership with controlled non-browser drivers', () => {
  it('cleans all resources after successful format generation', async () => {
    const fixture = fakeDriver()
    const result = await runFake(fixture)
    expect(result.artifacts.map((item) => item.format)).toEqual([
      'png',
      'svg',
      'pdf'
    ])
    expect(result.manifest.pdf?.pagination).toBe('single-page-fit')
    expect(fixture.context.close).toHaveBeenCalledOnce()
    expect(fixture.browser.close).toHaveBeenCalledOnce()
    expect(fixture.server.close).toHaveBeenCalledOnce()
    expect(fixture.server.process().exitCode).toBe(0)
  })
  it('preserves launch failure and does not pretend to own an unavailable server', async () => {
    const fixture = fakeDriver(),
      original = new Error('launch failed')
    fixture.driver.launchServer.mockRejectedValue(original)
    await expect(runFake(fixture)).rejects.toMatchObject({
      cause: original,
      cleanupErrors: []
    })
    expect(fixture.driver.connect).not.toHaveBeenCalled()
    expect(fixture.server.close).not.toHaveBeenCalled()
  })
  it('cleans the known server after connect failure while preserving the original error', async () => {
    const fixture = fakeDriver(),
      original = new Error('connect failed')
    fixture.driver.connect.mockRejectedValue(original)
    await expect(runFake(fixture)).rejects.toMatchObject({ cause: original })
    expect(fixture.server.close).toHaveBeenCalledOnce()
  })
  it('does not abandon a late launch handle after cancellation', async () => {
    const fixture = fakeDriver(),
      abort = new AbortController()
    let resolve!: (server: typeof fixture.server) => void
    fixture.driver.launchServer.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done
        })
    )
    const running = runFake(fixture, { signal: abort.signal }).catch(
      (error) => error
    )
    abort.abort(new Error('cancel during launch'))
    resolve(fixture.server)
    const error = await running
    expect(error.code).toBe('ABORTED')
    expect(fixture.driver.connect).not.toHaveBeenCalled()
    expect(fixture.server.process().exitCode).toBe(0)
  })
  it.each(['connecting', 'rendering', 'printing'])(
    'cleans on synchronous cancellation at %s',
    async (phase) => {
      const fixture = fakeDriver(),
        abort = new AbortController()
      await expect(
        runFake(fixture, {
          signal: abort.signal,
          onPhase(value: string) {
            if (value === phase) abort.abort()
          }
        })
      ).rejects.toMatchObject({ code: 'ABORTED' })
      expect(fixture.server.process().exitCode).toBe(0)
    }
  )
  it('retains primary failure when close hangs and force-kill is needed', async () => {
    vi.useFakeTimers()
    try {
      const fixture = fakeDriver(),
        original = new Error('connect failure')
      fixture.driver.connect.mockRejectedValue(original)
      fixture.server.close.mockImplementation(() => new Promise(() => {}))
      const outcome = runFake(fixture).catch((error) => error)
      await vi.advanceTimersByTimeAsync(1001)
      const error = await outcome
      expect(error.cause).toBe(original)
      expect(error.cleanupErrors).toHaveLength(1)
      expect(fixture.server.kill).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
  it('bounds a pending connect operation and clears job timers after cleanup', async () => {
    vi.useFakeTimers()
    try {
      const fixture = fakeDriver()
      fixture.driver.connect.mockImplementation(() => new Promise(() => {}))
      const outcome = runFake(fixture).catch((error) => error)
      await vi.advanceTimersByTimeAsync(1001)
      expect((await outcome).code).toBe('TIMEOUT')
      expect(fixture.server.process().exitCode).toBe(0)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
  it('does not mask an error with failed process inspection', async () => {
    const fixture = fakeDriver(),
      original = new Error('connect failed')
    fixture.driver.connect.mockRejectedValue(original)
    fixture.server.process = () => {
      throw new Error('inspection failed')
    }
    const error = await runFake(fixture).catch((error) => error)
    expect(error.cause).toBe(original)
    expect(error.cleanupErrors).toHaveLength(1)
  })
})

describe('bounded input and atomic publication', () => {
  const result = {
    artifacts: [
      {
        format: 'svg',
        bytes: new TextEncoder().encode('<svg/>'),
        sha256: 'fixture'
      }
    ],
    manifest: { schemaVersion: 1 }
  } as unknown as GraphExportResult
  it('publishes complete fixed files and refuses an existing directory unchanged', async () => {
    const directory = await mkdtemp(
      path.join(tmpdir(), 'graphora-publication-test-')
    )
    try {
      const target = path.join(directory, 'result')
      await publishGraphExport(result, target)
      expect((await readdir(target)).sort()).toEqual([
        'graph.svg',
        'manifest.json'
      ])
      expect(await readFile(path.join(target, 'graph.svg'), 'utf8')).toBe(
        '<svg/>'
      )
      await expect(publishGraphExport(result, target)).rejects.toThrow(
        'already exists'
      )
      expect(await readFile(path.join(target, 'graph.svg'), 'utf8')).toBe(
        '<svg/>'
      )
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
  it('removes staging and leaves no final directory on an abort during writes', async () => {
    const directory = await mkdtemp(
        path.join(tmpdir(), 'graphora-publication-test-')
      ),
      abort = new AbortController()
    try {
      const interrupted = {
        ...result,
        artifacts: [
          {
            format: 'svg',
            get bytes() {
              abort.abort()
              return new Uint8Array([1])
            }
          },
          { format: 'png', bytes: new Uint8Array([2]) }
        ]
      } as GraphExportResult
      await expect(
        publishGraphExport(
          interrupted,
          path.join(directory, 'result'),
          abort.signal
        )
      ).rejects.toMatchObject({ code: 'ABORTED' })
      expect(await readdir(directory)).toEqual([])
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
  it('rejects oversized and invalid UTF-8 input files with bounded reads', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'graphora-input-test-'))
    try {
      await mkdir(path.join(directory, 'files'))
      const file = path.join(directory, 'files/input.json')
      await writeFile(file, new Uint8Array(L.inputBytes + 1))
      await expect(readGraphFile(file)).rejects.toThrow('byte')
      await writeFile(file, new Uint8Array([0xc3]))
      await expect(readGraphFile(file)).rejects.toThrow('UTF-8')
      await writeFile(file, graph)
      expect(await readGraphFile(file)).toBe(graph)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
