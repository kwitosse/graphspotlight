import {
  EDGE_VERTEX_FLOATS,
  NODE_INSTANCE_FLOATS,
  type WebGLSceneBuffers
} from './scene.js'

const EDGE_VERTEX = `#version 300 es
in vec2 aPosition;
in vec4 aColor;
uniform vec2 uSize;
uniform vec2 uOffset;
out vec4 vColor;
void main() {
  vec2 p = (aPosition + uOffset) / uSize * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vColor = aColor;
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
uniform float uRatio;
out vec2 vLocal;
out vec2 vHalf;
flat out float vShape;
out float vStroke;
out vec4 vFill;
out vec4 vStrokeColor;
void main() {
  float pad = aShape.y * 0.5 + 1.5 / uRatio;
  vec2 extent = aBody.zw + vec2(pad);
  vLocal = aCorner * extent;
  vec2 p = (aBody.xy + vLocal + uOffset) / uSize * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vHalf = aBody.zw;
  vShape = aShape.x;
  vStroke = aShape.y;
  vFill = aFill;
  vStrokeColor = aStroke;
}`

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
float body(vec2 p, vec2 b) {
  if (vShape < 0.5) return length(p) - b.x;
  if (vShape < 1.5) return box(p, b);
  if (vShape < 2.5) {
    vec2 a = abs(p);
    return (a.x * b.y + a.y * b.x - b.x * b.y) / length(b);
  }
  float r = min(b.x, b.y) * 0.25;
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

interface Program {
  readonly program: WebGLProgram
  readonly uniforms: Record<string, WebGLUniformLocation | null>
  readonly attributes: Record<string, number>
}

/** GPU resources for one context; recreated after context restoration. */
export class WebGLSceneProgram {
  private readonly edgeProgram: Program
  private readonly nodeProgram: Program
  private readonly edgeVao: WebGLVertexArrayObject
  private readonly nodeVao: WebGLVertexArrayObject
  private readonly edgeBuffer: WebGLBuffer
  private readonly nodeBuffer: WebGLBuffer
  private readonly cornerBuffer: WebGLBuffer
  private edgeVertices = 0
  private nodeInstances = 0
  private edgeCapacity = 0
  private nodeCapacity = 0

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.edgeProgram = link(
      gl,
      EDGE_VERTEX,
      EDGE_FRAGMENT,
      ['uSize', 'uOffset'],
      ['aPosition', 'aColor']
    )
    this.nodeProgram = link(
      gl,
      NODE_VERTEX,
      NODE_FRAGMENT,
      ['uSize', 'uOffset', 'uRatio'],
      ['aCorner', 'aBody', 'aShape', 'aFill', 'aStroke']
    )
    this.edgeBuffer = required(gl.createBuffer(), 'edge buffer')
    this.nodeBuffer = required(gl.createBuffer(), 'node buffer')
    this.cornerBuffer = required(gl.createBuffer(), 'corner buffer')

    this.edgeVao = required(gl.createVertexArray(), 'edge vertex array')
    gl.bindVertexArray(this.edgeVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeBuffer)
    const edgeStride = EDGE_VERTEX_FLOATS * 4
    attribute(gl, this.edgeProgram.attributes.aPosition, 2, edgeStride, 0)
    attribute(gl, this.edgeProgram.attributes.aColor, 4, edgeStride, 8)

    this.nodeVao = required(gl.createVertexArray(), 'node vertex array')
    gl.bindVertexArray(this.nodeVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    )
    attribute(gl, this.nodeProgram.attributes.aCorner, 2, 8, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nodeBuffer)
    const nodeStride = NODE_INSTANCE_FLOATS * 4
    const a = this.nodeProgram.attributes
    for (const [name, size, offset] of [
      ['aBody', 4, 0],
      ['aShape', 2, 16],
      ['aFill', 4, 24],
      ['aStroke', 4, 40]
    ] as const) {
      attribute(gl, a[name], size, nodeStride, offset)
      if (a[name] >= 0) gl.vertexAttribDivisor(a[name], 1)
    }
    gl.bindVertexArray(null)
  }

  upload(scene: WebGLSceneBuffers): void {
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeBuffer)
    if (scene.edges.byteLength > this.edgeCapacity) {
      this.edgeCapacity = scene.edges.byteLength * 1.5
      gl.bufferData(gl.ARRAY_BUFFER, this.edgeCapacity, gl.DYNAMIC_DRAW)
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, scene.edges)
    this.edgeVertices = scene.edgeVertexCount
    const nodes = scene.nodes.subarray(
      0,
      scene.nodeCount * NODE_INSTANCE_FLOATS
    )
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nodeBuffer)
    if (nodes.byteLength > this.nodeCapacity) {
      this.nodeCapacity = nodes.byteLength * 1.5
      gl.bufferData(gl.ARRAY_BUFFER, this.nodeCapacity, gl.DYNAMIC_DRAW)
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, nodes)
    this.nodeInstances = scene.nodeCount
  }

  draw(options: {
    readonly width: number
    readonly height: number
    readonly ratio: number
    readonly offsetX: number
    readonly offsetY: number
    readonly background: readonly [number, number, number, number]
  }): void {
    const gl = this.gl
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    const [r, g, b, a] = options.background
    gl.clearColor(r * a, g * a, b * a, a)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    if (this.edgeVertices > 0) {
      gl.useProgram(this.edgeProgram.program)
      gl.uniform2f(
        this.edgeProgram.uniforms.uSize,
        options.width,
        options.height
      )
      gl.uniform2f(
        this.edgeProgram.uniforms.uOffset,
        options.offsetX,
        options.offsetY
      )
      gl.bindVertexArray(this.edgeVao)
      gl.drawArrays(gl.TRIANGLES, 0, this.edgeVertices)
    }
    if (this.nodeInstances > 0) {
      gl.useProgram(this.nodeProgram.program)
      gl.uniform2f(
        this.nodeProgram.uniforms.uSize,
        options.width,
        options.height
      )
      gl.uniform2f(
        this.nodeProgram.uniforms.uOffset,
        options.offsetX,
        options.offsetY
      )
      gl.uniform1f(this.nodeProgram.uniforms.uRatio, options.ratio)
      gl.bindVertexArray(this.nodeVao)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.nodeInstances)
    }
    gl.bindVertexArray(null)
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

function link(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
  uniforms: readonly string[],
  attributes: readonly string[]
): Program {
  const program = required(gl.createProgram(), 'program')
  const shaders = [
    compile(gl, gl.VERTEX_SHADER, vertexSource),
    compile(gl, gl.FRAGMENT_SHADER, fragmentSource)
  ]
  for (const shader of shaders) gl.attachShader(program, shader)
  gl.linkProgram(program)
  for (const shader of shaders) gl.deleteShader(shader)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(
      `WebGL program failed to link: ${gl.getProgramInfoLog(program) ?? ''}`
    )
  return {
    program,
    uniforms: Object.fromEntries(
      uniforms.map((name) => [name, gl.getUniformLocation(program, name)])
    ),
    attributes: Object.fromEntries(
      attributes.map((name) => [name, gl.getAttribLocation(program, name)])
    )
  }
}

function compile(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader {
  const shader = required(gl.createShader(type), 'shader')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? ''
    gl.deleteShader(shader)
    throw new Error(`WebGL shader failed to compile: ${log}`)
  }
  return shader
}

function required<T>(value: T | null, what: string): T {
  if (value === null) throw new Error(`WebGL could not create a ${what}.`)
  return value
}
