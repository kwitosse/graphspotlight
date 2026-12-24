import type { GraphBounds, Point } from '@graphspotlight/core'
import {
  createForceLayout,
  createLayoutAbortError,
  type ForceLayoutBaseOptions,
  type GraphLayout,
  type LayoutCapabilities,
  type LayoutInput,
  type LayoutNodePosition,
  type LayoutResult,
  type LayoutRunContext,
  type ResolvedForceLayoutOptions
} from '@graphspotlight/layouts'

import { QUAD_VERTEX, TICK_FRAGMENT } from './shaders.js'

/** d3-force defaults used by the CPU force layout. */
const ALPHA_DECAY = 1 - Math.pow(0.001, 1 / 300)
const VELOCITY_DECAY = 0.6
const NEIGHBOR_TEXTURE_WIDTH = 2048
const ABORT_CHECK_TICKS = 10

/** @experimental */
export type WebGLForceBackend = 'webgl' | 'cpu'

/**
 * Why a run used the CPU force layout instead of the GPU solver.
 *
 * @experimental
 */
export type WebGLForceFallbackReason =
  | 'no-document'
  | 'webgl-unavailable'
  | 'float-render-targets-unavailable'
  | 'graph-too-large'
  | 'trivial-graph'
  | 'initialization-failed'
  | 'context-lost'
  | 'non-finite-result'

/** @experimental */
export interface WebGLForceTimings {
  /** Context, program and texture setup. */
  readonly setupMs: number
  /** CPU packing plus texture upload of state and adjacency. */
  readonly uploadMs: number
  /** All ticks including the wait for the GPU to finish. */
  readonly computeMs: number
  /** Float readback and result construction. */
  readonly readbackMs: number
  readonly totalMs: number
}

/** @experimental */
export interface WebGLForceReport {
  readonly backend: WebGLForceBackend
  readonly fallbackReason?: WebGLForceFallbackReason
  readonly nodeCount: number
  readonly edgeCount: number
  readonly iterations: number
  readonly timings: WebGLForceTimings
  readonly renderer?: string
}

/** @experimental */
export interface WebGLForceLayoutOptions extends ForceLayoutBaseOptions {
  /** `cpu` (default) runs the existing force layout when the GPU cannot; `error` throws. */
  readonly fallback?: 'cpu' | 'error'
  /** Largest node count sent to the O(n²) GPU pass; larger graphs use the CPU. */
  readonly maxNodes?: number
  readonly document?: Document
  readonly onReport?: (report: WebGLForceReport) => void
}

/** @experimental */
export const DEFAULT_WEBGL_FORCE_MAX_NODES = 50_000

/**
 * Force layout with the CPU layout's forces and options, solved on the GPU
 * (WebGL2 float render targets). Same contract as `createForceLayout`; results
 * match within a tolerance, not bit for bit (exact many-body sum instead of
 * Barnes-Hut, Jacobi instead of sequential force application).
 *
 * @experimental
 */
export class WebGLForceLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'force-webgl'
  readonly capabilities: LayoutCapabilities = Object.freeze({
    abortSignal: true
  })
  readonly options: ResolvedForceLayoutOptions
  private readonly cpu: GraphLayout<NodeData, EdgeData>
  private readonly settings: WebGLForceLayoutOptions
  private lastReport: WebGLForceReport | null = null

  constructor(options: WebGLForceLayoutOptions = {}) {
    if (
      'accessors' in options &&
      typeof options.accessors === 'object' &&
      options.accessors !== null &&
      'nodeMass' in options.accessors &&
      options.accessors.nodeMass !== undefined
    )
      throw new TypeError(
        'WebGL force does not support nodeMass. Choose the CPU or browser Worker force layout.'
      )
    const cpu = createForceLayout<NodeData, EdgeData>(baseOptions(options))
    this.cpu = cpu
    this.options = cpu.options
    this.settings = options
    const maxNodes = options.maxNodes ?? DEFAULT_WEBGL_FORCE_MAX_NODES
    if (!Number.isInteger(maxNodes) || maxNodes < 2)
      throw new RangeError('maxNodes must be an integer of at least 2.')
  }

  getLastReport(): WebGLForceReport | null {
    return this.lastReport
  }

  async run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): Promise<LayoutResult> {
    throwIfAborted(context)
    const started = performance.now()
    const nodeCount = snapshot.nodes.length
    const maxNodes = this.settings.maxNodes ?? DEFAULT_WEBGL_FORCE_MAX_NODES
    let reason: WebGLForceFallbackReason | null =
      nodeCount < 2 || this.options.iterations === 0
        ? 'trivial-graph'
        : nodeCount > maxNodes
          ? 'graph-too-large'
          : null
    if (reason === null) {
      const document = this.settings.document ?? globalThis.document
      if (document === undefined) reason = 'no-document'
      else {
        const outcome = await solveOnGpu(
          document,
          snapshot,
          this.options,
          context
        )
        if ('result' in outcome) {
          this.publish({
            backend: 'webgl',
            nodeCount,
            edgeCount: outcome.edgeCount,
            iterations: this.options.iterations,
            timings: outcome.timings,
            renderer: outcome.renderer
          })
          return outcome.result
        }
        reason = outcome.reason
      }
    }
    if (this.settings.fallback === 'error')
      throw new Error(`GPU force layout unavailable: ${reason}.`)
    const result = await this.cpu.run(snapshot, context)
    const totalMs = performance.now() - started
    this.publish({
      backend: 'cpu',
      fallbackReason: reason,
      nodeCount,
      edgeCount: snapshot.edges.length,
      iterations: this.options.iterations,
      timings: {
        setupMs: 0,
        uploadMs: 0,
        computeMs: totalMs,
        readbackMs: 0,
        totalMs
      }
    })
    return result
  }

  private publish(report: WebGLForceReport): void {
    this.lastReport = Object.freeze(report)
    this.settings.onReport?.(this.lastReport)
  }
}

/** @experimental */
export function createWebGLForceLayout<NodeData = unknown, EdgeData = unknown>(
  options: WebGLForceLayoutOptions = {}
): WebGLForceLayout<NodeData, EdgeData> {
  return new WebGLForceLayout<NodeData, EdgeData>(options)
}

function baseOptions(options: WebGLForceLayoutOptions): ForceLayoutBaseOptions {
  return {
    iterations: options.iterations,
    center: options.center,
    spacing: options.spacing,
    linkDistance: options.linkDistance,
    chargeStrength: options.chargeStrength,
    centerStrength: options.centerStrength,
    collisionRadius: options.collisionRadius,
    seed: options.seed
  }
}

type GpuOutcome =
  | {
      readonly result: LayoutResult
      readonly timings: WebGLForceTimings
      readonly edgeCount: number
      readonly renderer: string
    }
  | { readonly reason: WebGLForceFallbackReason }

/**
 * Pack positions and degree-weighted CSR adjacency exactly like d3 forceLink.
 *
 * @internal
 */
export function packForceInput(
  snapshot: Pick<LayoutInput, 'nodes' | 'edges'>,
  options: ResolvedForceLayoutOptions
): {
  readonly state: Float32Array
  readonly offsets: Int32Array
  readonly neighbors: Float32Array
  readonly width: number
  readonly neighborRows: number
  readonly edgeCount: number
} {
  const nodes = snapshot.nodes
  const count = nodes.length
  const width = Math.max(1, Math.ceil(Math.sqrt(count)))
  const index = new Map<string, number>()
  nodes.forEach((node, position) => index.set(node.key, position))
  const links: [number, number][] = []
  const degree = new Uint32Array(count)
  for (const edge of snapshot.edges) {
    const source = index.get(edge.sourceKey)
    const target = index.get(edge.targetKey)
    if (source === undefined || target === undefined) continue
    links.push([source, target])
    degree[source]++
    degree[target]++
  }
  const state = new Float32Array(width * width * 4)
  const random = seededRandom(options.seed)
  const angleOffset = random() * Math.PI * 2
  const radius = options.linkDistance * Math.max(1, count / (Math.PI * 2))
  nodes.forEach((node, i) => {
    const point =
      node.position !== null &&
      Number.isFinite(node.position.x) &&
      Number.isFinite(node.position.y)
        ? node.position
        : {
            x:
              options.center.x +
              Math.cos(angleOffset + (i / count) * Math.PI * 2) * radius,
            y:
              options.center.y +
              Math.sin(angleOffset + (i / count) * Math.PI * 2) * radius
          }
    state[i * 4] = point.x
    state[i * 4 + 1] = point.y
  })
  // CSR: each link appears once per endpoint. Strength 1/min(degree) and the
  // endpoint's bias share are folded into one weight (d3 forceLink defaults).
  const offsets = new Int32Array(width * width * 2)
  let cursor = 0
  for (let i = 0; i < count; i++) {
    offsets[i * 2] = cursor
    offsets[i * 2 + 1] = degree[i]
    cursor += degree[i]
  }
  const neighborRows = Math.max(1, Math.ceil(cursor / NEIGHBOR_TEXTURE_WIDTH))
  const neighbors = new Float32Array(neighborRows * NEIGHBOR_TEXTURE_WIDTH * 4)
  const fill = new Uint32Array(count)
  for (const [source, target] of links) {
    const strength = 1 / Math.min(degree[source], degree[target])
    const total = degree[source] + degree[target]
    for (const [self, other] of [
      [source, target],
      [target, source]
    ]) {
      const slot = offsets[self * 2] + fill[self]++
      neighbors[slot * 4] = other
      neighbors[slot * 4 + 1] = (strength * degree[other]) / total
    }
  }
  return {
    state,
    offsets,
    neighbors,
    width,
    neighborRows,
    edgeCount: links.length
  }
}

async function solveOnGpu(
  document: Document,
  snapshot: LayoutInput,
  options: ResolvedForceLayoutOptions,
  context: LayoutRunContext | undefined
): Promise<GpuOutcome> {
  const setupStarted = performance.now()
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false
  })
  if (gl === null) return { reason: 'webgl-unavailable' }
  const resources: (() => void)[] = []
  try {
    if (gl.getExtension('EXT_color_buffer_float') === null)
      return { reason: 'float-render-targets-unavailable' }
    const program = buildProgram(gl)
    if (program === null) return { reason: 'initialization-failed' }
    resources.push(() => gl.deleteProgram(program))
    const setupMs = performance.now() - setupStarted

    const uploadStarted = performance.now()
    const packed = packForceInput(snapshot, options)
    const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
    if (packed.width > maxSize || packed.neighborRows > maxSize)
      return { reason: 'graph-too-large' }
    const states = [0, 1].map(() => {
      const texture = floatTexture(gl, packed.width, packed.width, packed.state)
      const framebuffer = gl.createFramebuffer()!
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        texture,
        0
      )
      resources.push(() => {
        gl.deleteFramebuffer(framebuffer)
        gl.deleteTexture(texture)
      })
      return { texture, framebuffer }
    })
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      return { reason: 'float-render-targets-unavailable' }
    const offsets = gl.createTexture()!
    resources.push(() => gl.deleteTexture(offsets))
    gl.bindTexture(gl.TEXTURE_2D, offsets)
    nearest(gl)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RG32I,
      packed.width,
      packed.width,
      0,
      gl.RG_INTEGER,
      gl.INT,
      packed.offsets
    )
    const neighbors = floatTexture(
      gl,
      NEIGHBOR_TEXTURE_WIDTH,
      packed.neighborRows,
      packed.neighbors
    )
    resources.push(() => gl.deleteTexture(neighbors))
    const vao = gl.createVertexArray()!
    resources.push(() => gl.deleteVertexArray(vao))
    gl.useProgram(program)
    const uniform = (name: string) => gl.getUniformLocation(program, name)
    gl.uniform1i(uniform('uState'), 0)
    gl.uniform1i(uniform('uOffsets'), 1)
    gl.uniform1i(uniform('uNeighbors'), 2)
    gl.uniform1i(uniform('uCount'), snapshot.nodes.length)
    gl.uniform1i(uniform('uWidth'), packed.width)
    gl.uniform1i(uniform('uNeighborWidth'), NEIGHBOR_TEXTURE_WIDTH)
    gl.uniform1f(uniform('uCharge'), options.chargeStrength)
    gl.uniform1f(uniform('uLinkDistance'), options.linkDistance)
    gl.uniform2f(uniform('uCenter'), options.center.x, options.center.y)
    gl.uniform1f(uniform('uCenterStrength'), options.centerStrength)
    gl.uniform1f(uniform('uCollisionRadius'), options.collisionRadius)
    gl.uniform1f(uniform('uVelocityDecay'), VELOCITY_DECAY)
    const alphaLocation = uniform('uAlpha')
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, offsets)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, neighbors)
    gl.bindVertexArray(vao)
    gl.viewport(0, 0, packed.width, packed.width)
    gl.disable(gl.BLEND)
    const uploadMs = performance.now() - uploadStarted

    const computeStarted = performance.now()
    let alpha = 1
    let current = 0
    for (let tick = 0; tick < options.iterations; tick++) {
      alpha += -alpha * ALPHA_DECAY
      gl.uniform1f(alphaLocation, alpha)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, states[current].texture)
      gl.bindFramebuffer(gl.FRAMEBUFFER, states[1 - current].framebuffer)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      current = 1 - current
      if ((tick + 1) % ABORT_CHECK_TICKS === 0) {
        await settle(gl)
        if (gl.isContextLost()) return { reason: 'context-lost' }
        throwIfAborted(context)
      }
    }
    await settle(gl)
    if (gl.isContextLost()) return { reason: 'context-lost' }
    throwIfAborted(context)
    const computeMs = performance.now() - computeStarted

    const readStarted = performance.now()
    const output = new Float32Array(packed.width * packed.width * 4)
    gl.bindFramebuffer(gl.FRAMEBUFFER, states[current].framebuffer)
    gl.readPixels(0, 0, packed.width, packed.width, gl.RGBA, gl.FLOAT, output)
    const positions: LayoutNodePosition[] = []
    for (let i = 0; i < snapshot.nodes.length; i++) {
      const x = output[i * 4],
        y = output[i * 4 + 1]
      if (!Number.isFinite(x) || !Number.isFinite(y))
        return { reason: 'non-finite-result' }
      const node = snapshot.nodes[i]
      positions.push(
        Object.freeze({
          id: node.id,
          key: node.key,
          position: Object.freeze({ x, y })
        })
      )
    }
    const result: LayoutResult = Object.freeze({
      positions: Object.freeze(positions),
      bounds: boundsOf(positions.map((entry) => entry.position))
    })
    const readbackMs = performance.now() - readStarted
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      result,
      edgeCount: packed.edgeCount,
      renderer: String(
        gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
      ),
      timings: {
        setupMs,
        uploadMs,
        computeMs,
        readbackMs,
        totalMs: performance.now() - setupStarted
      }
    }
  } finally {
    if (!gl.isContextLost()) for (const release of resources) release()
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

/** Wait for queued GPU work without a full pipeline-stalling readback. */
async function settle(gl: WebGL2RenderingContext): Promise<void> {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (fence === null) {
    gl.finish()
    return
  }
  gl.flush()
  try {
    for (;;) {
      const status = gl.clientWaitSync(fence, 0, 0)
      if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED)
        return
      if (status === gl.WAIT_FAILED || gl.isContextLost()) return
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  } finally {
    gl.deleteSync(fence)
  }
}

function buildProgram(gl: WebGL2RenderingContext): WebGLProgram | null {
  const program = gl.createProgram()
  if (program === null) return null
  for (const [type, source] of [
    [gl.VERTEX_SHADER, QUAD_VERTEX],
    [gl.FRAGMENT_SHADER, TICK_FRAGMENT]
  ] as const) {
    const shader = gl.createShader(type)
    if (shader === null) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader)
      gl.deleteProgram(program)
      return null
    }
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  return program
}

function floatTexture(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  data: Float32Array
): WebGLTexture {
  const texture = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, texture)
  nearest(gl)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA32F,
    width,
    height,
    0,
    gl.RGBA,
    gl.FLOAT,
    data
  )
  return texture
}

function nearest(gl: WebGL2RenderingContext): void {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
}

function throwIfAborted(context: LayoutRunContext | undefined): void {
  const signal = context?.signal
  if (!signal?.aborted) return
  const { reason } = signal
  // An application that aborts with its own error gets that error back.
  if (reason !== undefined && reason?.name !== 'AbortError') throw reason
  throw createLayoutAbortError(
    reason?.message || 'Layout aborted.',
    'cancelled',
    { cause: reason }
  )
}

function boundsOf(points: readonly Point[]): GraphBounds | null {
  if (points.length === 0) return null
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  return Object.freeze({
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  }) as GraphBounds
}

/** Same generator as the CPU layout's seeded fallback positions. */
function seededRandom(seed: number): () => number {
  let state = Math.trunc(seed) >>> 0
  if (state === 0) state = 1
  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
