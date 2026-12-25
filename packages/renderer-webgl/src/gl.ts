import { NODE_SHAPE_OUTLINES } from '@graphspotlight/renderer'

import type { CameraPlacement } from './camera-frames.js'
import { linkProgram, required, type GlProgram } from './gl-program.js'
import { NODE_INSTANCE_FLOATS, NODE_SHAPE_CODES } from './scene.js'
import {
  EDGE_INSTANCE_BYTES,
  EDGE_KIND,
  TRIM_RANGE,
  TRIM_STEPS,
  type InstanceRange,
  type WorldScene
} from './world-scene.js'

// Positions are world units relative to the scene origin. uScale is the zoom
// and uOffset the origin in CSS pixels; widths and markers are CSS pixels.
const EDGE_VERTEX = `#version 300 es
in vec2 aCorner;
in vec2 aFrom;
in vec2 aTo;
in vec2 aShape;
in vec4 aColor;
uniform vec2 uSize;
uniform vec2 uOffset;
uniform float uScale;
uniform float uWorldStroke;
uniform float uMinStroke;
out vec4 vColor;
vec2 circlePoint(float index, float sides) {
  float angle = 6.283185307179586 * min(index, sides - 1.0) / sides;
  return vec2(cos(angle), sin(angle));
}
void main() {
  int kind = int(aShape.y);
  vec2 p = aFrom * uScale;
  if (kind < ${EDGE_KIND.triangle}) {
    vec2 delta = aTo - aFrom;
    float extent = max(abs(delta.x), abs(delta.y));
    vec2 along = extent > 0.0 ? normalize(delta / extent) : vec2(0.0);
    bool world = uWorldStroke > 0.0 && (kind & ${EDGE_KIND.fixedWidth}) == 0;
    float halfWidth =
      0.5 * (world ? max(uMinStroke, aShape.x * uScale) : aShape.x);
    float cap = aCorner.x < 0.0
      ? ((kind & ${EDGE_KIND.capStart}) != 0 ? -1.0
        : (kind & ${EDGE_KIND.trimStart}) != 0 ? 1.4 : 0.0)
      : ((kind & ${EDGE_KIND.capEnd}) != 0 ? 1.0
        : (kind & ${EDGE_KIND.trimEnd}) != 0 ? -1.4 : 0.0);
    float trims = fract(aShape.y) * ${TRIM_RANGE}.0;
    float trim = aCorner.x < 0.0
      ? floor(trims) : floor(fract(trims) * ${TRIM_RANGE}.0 + 0.5);
    if (trim > 0.0 && abs(cap) > 1.0 && halfWidth > 0.0)
      cap = sign(cap) * min(trim / ${TRIM_STEPS}.0, length(delta) * uScale)
        / halfWidth;
    if (aCorner.x > 0.0) p = aTo * uScale;
    p += (along * cap + vec2(-along.y, along.x) * aCorner.y) * halfWidth;
  } else {
    // Local marker frame: x runs backwards from the tip, y to its side.
    vec2 local;
    if (kind == ${EDGE_KIND.triangle}) {
      local = aCorner.x < 0.0
        ? vec2(0.0)
        : vec2(0.9009688679024191, 0.4338837391175581 * aCorner.y);
    } else if (kind == ${EDGE_KIND.diamond}) {
      local = aCorner.x * aCorner.y > 0.0
        ? vec2(aCorner.x < 0.0 ? 0.0 : 1.0, 0.0)
        : vec2(0.5, 0.5 * aCorner.y);
    } else {
      float sides = clamp(ceil(aShape.x), 8.0, 48.0);
      float first = float(kind - ${EDGE_KIND.circle}) * 2.0 + 1.0;
      vec2 rim = aCorner.x < 0.0
        ? (aCorner.y < 0.0 ? circlePoint(first, sides) : circlePoint(0.0, sides))
        : circlePoint(aCorner.y < 0.0 ? first + 1.0 : first + 2.0, sides);
      local = vec2(0.5) * rim + vec2(0.5, 0.0);
    }
    p += (-aTo * local.x + vec2(-aTo.y, aTo.x) * local.y) * aShape.x;
  }
  p = (p + uOffset) / uSize * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vColor = vec4(aColor.rgb * aColor.a, aColor.a);
}`

const EDGE_FRAGMENT = `#version 300 es
precision mediump float;
in vec4 vColor;
out vec4 outColor;
void main() { outColor = vColor; }`

const NODE_VERTEX = `#version 300 es
in vec2 aCorner;
in vec4 aBody;
in vec2 aShape;
in vec4 aFill;
in vec4 aStroke;
uniform vec2 uSize;
uniform vec2 uOffset;
uniform float uScale;
uniform float uRatio;
out vec2 vLocal;
out vec2 vHalf;
flat out float vShape;
out float vStroke;
out vec4 vFill;
out vec4 vStrokeColor;
void main() {
  // Sharp polygon corners reach farther than the stroke is wide.
  float reach = aShape.x > ${NODE_SHAPE_CODES.triangle}.0 - 0.5 ? 2.0 : 0.5;
  float pad = aShape.y * reach + 1.5 / uRatio;
  vec2 body = aBody.zw * uScale;
  vec2 extent = body + vec2(pad);
  vLocal = aCorner * extent;
  vec2 p = (aBody.xy * uScale + vLocal + uOffset) / uSize * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vHalf = body;
  vShape = aShape.x;
  vStroke = aShape.y;
  vFill = aFill;
  vStrokeColor = aStroke;
}`

/** Distance to a convex outline: the farthest of its sides. */
function polygonSource(): string {
  const shapes = ['triangle', 'pentagon', 'hexagon', 'octagon'] as const
  const points = shapes.flatMap((shape) => NODE_SHAPE_OUTLINES[shape])
  let first = 0
  const ranges = shapes.map((shape) => {
    const count = NODE_SHAPE_OUTLINES[shape].length
    const range = `ivec2(${first}, ${count})`
    first += count
    return range
  })
  return `const vec2 POINTS[${points.length}] = vec2[${points.length}](${points
    .map(({ x, y }) => `vec2(${x.toFixed(4)}, ${y.toFixed(4)})`)
    .join(', ')});
const ivec2 RANGES[${ranges.length}] = ivec2[${ranges.length}](${ranges.join(', ')});
float polygon(vec2 p, vec2 b) {
  ivec2 range = RANGES[int(vShape + 0.5) - ${NODE_SHAPE_CODES.triangle}];
  float d = -1e9;
  for (int i = 0; i < range.y; i++) {
    vec2 from = POINTS[range.x + i] * b;
    vec2 side = POINTS[range.x + (i + 1) % range.y] * b - from;
    d = max(d, dot(p - from, normalize(vec2(side.y, -side.x))));
  }
  return d;
}`
}

const NODE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vLocal;
in vec2 vHalf;
flat in float vShape;
in float vStroke;
in vec4 vFill;
in vec4 vStrokeColor;
uniform float uRatio;
out vec4 outColor;
float box(vec2 p, vec2 b) {
  vec2 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
${polygonSource()}
float body(vec2 p, vec2 b) {
  if (vShape < 0.5) return length(p) - b.x;
  if (vShape < 1.5) return box(p, b);
  if (vShape < 2.5) {
    vec2 a = abs(p);
    return (a.x * b.y + a.y * b.x - b.x * b.y) / length(b);
  }
  if (vShape < 3.5) {
    float corner = min(b.x, b.y) * 0.25;
    return box(p, b - vec2(corner)) - corner;
  }
  if (vShape < 4.5) {
    float k = length(p / b);
    float slope = length(p / (b * b));
    return slope > 0.0 ? k * (k - 1.0) / slope : -min(b.x, b.y);
  }
  if (vShape > 5.5) return polygon(p, b);
  float r = min(b.x, b.y);
  return box(p, b - vec2(r)) - r;
}
void main() {
  float d = body(vLocal, vHalf);
  float half_stroke = vStroke * 0.5;
  float fillCoverage = clamp(0.5 - d * uRatio, 0.0, 1.0);
  float strokeCoverage = vStroke > 0.0
    ? clamp(0.5 - (abs(d) - half_stroke) * uRatio, 0.0, 1.0)
    : 0.0;
  vec4 fill = vec4(vFill.rgb * vFill.a, vFill.a) * fillCoverage;
  vec4 stroke = vec4(vStrokeColor.rgb * vStrokeColor.a, vStrokeColor.a) * strokeCoverage;
  vec4 color = stroke + fill * (1.0 - stroke.a);
  if (color.a <= 0.0) discard;
  outColor = color;
}`

/** GPU resources for one context; recreated after context restoration. */
export class WebGLSceneProgram {
  private readonly edgeProgram: GlProgram
  private readonly nodeProgram: GlProgram
  private readonly edgeVao: WebGLVertexArrayObject
  private readonly nodeVao: WebGLVertexArrayObject
  private readonly edgeBuffer: WebGLBuffer
  private readonly nodeBuffer: WebGLBuffer
  private readonly cornerBuffer: WebGLBuffer
  private edgeRuns: readonly InstanceRange[] = []
  private nodeRuns: readonly InstanceRange[] = []
  private edgeCapacity = 0
  private nodeCapacity = 0

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.edgeProgram = linkProgram(
      gl,
      EDGE_VERTEX,
      EDGE_FRAGMENT,
      ['uSize', 'uOffset', 'uScale', 'uWorldStroke', 'uMinStroke'],
      ['aCorner', 'aFrom', 'aTo', 'aShape', 'aColor']
    )
    this.nodeProgram = linkProgram(
      gl,
      NODE_VERTEX,
      NODE_FRAGMENT,
      ['uSize', 'uOffset', 'uScale', 'uRatio'],
      ['aCorner', 'aBody', 'aShape', 'aFill', 'aStroke']
    )
    this.edgeBuffer = required(gl.createBuffer(), 'edge buffer')
    this.nodeBuffer = required(gl.createBuffer(), 'node buffer')
    this.cornerBuffer = required(gl.createBuffer(), 'corner buffer')

    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    )

    this.edgeVao = required(gl.createVertexArray(), 'edge vertex array')
    gl.bindVertexArray(this.edgeVao)
    const e = this.edgeProgram.attributes
    attribute(gl, e.aCorner, 2, 8, 0)
    this.pointEdges(0)
    for (const name of ['aFrom', 'aTo', 'aShape', 'aColor'])
      gl.vertexAttribDivisor(e[name], 1)

    this.nodeVao = required(gl.createVertexArray(), 'node vertex array')
    gl.bindVertexArray(this.nodeVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuffer)
    attribute(gl, this.nodeProgram.attributes.aCorner, 2, 8, 0)
    this.pointNodes(0)
    for (const name of ['aBody', 'aShape', 'aFill', 'aStroke']) {
      const location = this.nodeProgram.attributes[name]
      if (location >= 0) gl.vertexAttribDivisor(location, 1)
    }
    gl.bindVertexArray(null)
  }

  /** WebGL2 cannot start at an instance, so the attributes move there. */
  private pointEdges(first: number): void {
    const { gl } = this
    const { attributes } = this.edgeProgram
    const start = first * EDGE_INSTANCE_BYTES
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeBuffer)
    for (const [name, offset] of [
      ['aFrom', 0],
      ['aTo', 8],
      ['aShape', 16]
    ] as const)
      attribute(gl, attributes[name], 2, EDGE_INSTANCE_BYTES, start + offset)
    gl.enableVertexAttribArray(attributes.aColor)
    gl.vertexAttribPointer(
      attributes.aColor,
      4,
      gl.UNSIGNED_SHORT,
      true,
      EDGE_INSTANCE_BYTES,
      start + 24
    )
  }

  private pointNodes(first: number): void {
    const { gl } = this
    const stride = NODE_INSTANCE_FLOATS * 4
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nodeBuffer)
    for (const [name, size, offset] of [
      ['aBody', 4, 0],
      ['aShape', 2, 16],
      ['aFill', 4, 24],
      ['aStroke', 4, 40]
    ] as const)
      attribute(
        gl,
        this.nodeProgram.attributes[name],
        size,
        stride,
        first * stride + offset
      )
  }

  /** Without `ranges` everything is new. */
  uploadNodes(scene: WorldScene, ranges?: readonly InstanceRange[]): void {
    const floats = NODE_INSTANCE_FLOATS
    this.nodeCapacity = this.write(
      this.nodeBuffer,
      scene.nodes.subarray(0, scene.nodeCount * floats),
      this.nodeCapacity,
      ranges?.map(([from, to]) => [from * floats, to * floats])
    )
    this.nodeRuns = scene.nodeRuns
  }

  uploadEdges(scene: WorldScene, ranges?: readonly InstanceRange[]): void {
    const bytes = EDGE_INSTANCE_BYTES
    this.edgeCapacity = this.write(
      this.edgeBuffer,
      scene.edges,
      this.edgeCapacity,
      ranges?.map(([from, to]) => [from * bytes, to * bytes])
    )
    this.edgeRuns = scene.edgeRuns
  }

  get instances(): number {
    return total(this.edgeRuns) + total(this.nodeRuns)
  }

  /** Paints into the bound framebuffer, all or only a share from 0 to 1. */
  draw(
    options: CameraPlacement & {
      readonly width: number
      readonly height: number
      readonly ratio: number
      /** CSS-pixel minimum when stroke widths scale with zoom, else null. */
      readonly minWorldStroke: number | null
      readonly background: readonly [number, number, number, number]
    },
    { from, to }: { readonly from: number; readonly to: number } = {
      from: 0,
      to: 1
    }
  ): void {
    const gl = this.gl
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    if (from === 0) {
      const [r, g, b, a] = options.background
      gl.clearColor(r * a, g * a, b * a, a)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const camera = ({ program, uniforms }: GlProgram) => {
      gl.useProgram(program)
      gl.uniform2f(uniforms.uSize, options.width, options.height)
      gl.uniform2f(uniforms.uOffset, options.offsetX, options.offsetY)
      gl.uniform1f(uniforms.uScale, options.scale)
    }
    // Edges come first, so that nodes cover them.
    const { instances } = this
    const edgeInstances = total(this.edgeRuns)
    const first = Math.round(from * instances)
    const end = Math.round(to * instances)
    const edges = share(this.edgeRuns, first, end)
    const nodes = share(
      this.nodeRuns,
      first - edgeInstances,
      end - edgeInstances
    )
    if (edges.length > 0) {
      camera(this.edgeProgram)
      const { uWorldStroke, uMinStroke } = this.edgeProgram.uniforms
      gl.uniform1f(uWorldStroke, options.minWorldStroke === null ? 0 : 1)
      gl.uniform1f(uMinStroke, options.minWorldStroke ?? 0)
      gl.bindVertexArray(this.edgeVao)
      for (const [start, stop] of edges) {
        this.pointEdges(start)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stop - start)
      }
    }
    if (nodes.length > 0) {
      camera(this.nodeProgram)
      gl.uniform1f(this.nodeProgram.uniforms.uRatio, options.ratio)
      gl.bindVertexArray(this.nodeVao)
      for (const [start, stop] of nodes) {
        this.pointNodes(start)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stop - start)
      }
    }
    gl.bindVertexArray(null)
  }

  private write(
    buffer: WebGLBuffer,
    data: Float32Array | Uint8Array,
    capacity: number,
    ranges: readonly InstanceRange[] = [[0, data.length]]
  ): number {
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    if (data.byteLength > capacity) {
      capacity = Math.ceil(data.byteLength * 1.5)
      gl.bufferData(gl.ARRAY_BUFFER, capacity, gl.DYNAMIC_DRAW)
      ranges = [[0, data.length]]
    }
    for (const [from, to] of ranges)
      // A length of 0 would mean everything after `from`.
      if (to > from)
        gl.bufferSubData(
          gl.ARRAY_BUFFER,
          from * data.BYTES_PER_ELEMENT,
          data,
          from,
          to - from
        )
    return capacity
  }

  dispose(): void {
    const gl = this.gl
    if (gl.isContextLost()) return
    gl.deleteBuffer(this.edgeBuffer)
    gl.deleteBuffer(this.nodeBuffer)
    gl.deleteBuffer(this.cornerBuffer)
    gl.deleteVertexArray(this.edgeVao)
    gl.deleteVertexArray(this.nodeVao)
    gl.deleteProgram(this.edgeProgram.program)
    gl.deleteProgram(this.nodeProgram.program)
  }
}

function total(runs: readonly InstanceRange[]): number {
  let count = 0
  for (const [from, to] of runs) count += to - from
  return count
}

/** The instances from `first` to `end`, counted in paint order. */
function share(
  runs: readonly InstanceRange[],
  first: number,
  end: number
): InstanceRange[] {
  const result: InstanceRange[] = []
  let before = 0
  for (const [from, to] of runs) {
    const start = Math.max(from, from + first - before)
    const stop = Math.min(to, from + end - before)
    if (start < stop) result.push([start, stop])
    before += to - from
  }
  return result
}

function attribute(
  gl: WebGL2RenderingContext,
  location: number,
  size: number,
  stride: number,
  offset: number
): void {
  if (location < 0) return
  gl.enableVertexAttribArray(location)
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset)
}
