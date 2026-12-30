import { NODE_SHAPE_OUTLINES } from '@graphspotlight/renderer'
import { FULL_OUTLINE_SIZE } from '@graphspotlight/renderer/internal'

import type { SceneRuns } from './active-items.js'
import type { CameraPlacement, PixelArea } from './camera-frames.js'
import { linkProgram, required, type GlProgram } from './gl-program.js'
import type { NodePictures } from './node-pictures.js'
import { instancesIn, type PageArea } from './page-areas.js'
import {
  NODE_INSTANCE_FLOATS,
  NODE_SHAPE_CODES,
  PART_CODE,
  PICTURE_CODE,
  PICTURE_PAGE,
  TABLE_WIDTH,
  UNPACK_OPACITY
} from './scene.js'
import {
  EDGE_INSTANCE_BYTES,
  EDGE_INSTANCE_FLOATS,
  EDGE_KIND,
  TRIM_RANGE,
  TRIM_STEPS,
  TURN_STEPS,
  mergeRanges,
  type InstanceRange,
  type WorldScene,
  type WorldSceneUpdate
} from './world-scene.js'

/** Place, width, height and length of a picture. The place counts all pixels. */
const UNPACK_PICTURE = `
vec4 pictureOf(highp sampler2D table, int picture) {
  return texelFetch(table, ivec2(
    picture % ${TABLE_WIDTH}, picture / ${TABLE_WIDTH}), 0);
}`
const SAMPLE_PICTURE = `
uniform highp sampler2DArray uAtlas;
vec4 texel(vec4 picture, vec2 at) {
  // Pictures have neighbors.
  at = clamp(at, vec2(0.5), picture.yz - 0.5);
  float row = floor(picture.x / ${PICTURE_PAGE}.0);
  at += vec2(mod(picture.x, ${PICTURE_PAGE}.0), mod(row, ${PICTURE_PAGE}.0));
  return texture(uAtlas, vec3(at / ${PICTURE_PAGE}.0,
    floor(row / ${PICTURE_PAGE}.0)));
}`

// Positions are world units relative to the scene origin. uScale is the zoom
// and uOffset the origin in CSS pixels; widths and markers are CSS pixels.
/** `PATTERNS` adds dashes and repeated drawings, for scenes that have them. */
const edgeVertex = (patterns: boolean) => `#version 300 es
${patterns ? '#define PATTERNS' : ''}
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
uniform float uLongest;
uniform int uFirst;
out vec4 vColor;
/** The length of the part of a line that is in view. */
float visibleLength(vec2 from, vec2 to) {
  vec2 delta = to - from;
  delta += vec2(equal(delta, vec2(0.0))) * 1e-6;
  vec2 low = -from / delta, high = (uSize - from) / delta;
  vec2 enter = min(low, high), leave = max(low, high);
  return length(delta) * max(0.0,
    min(1.0, min(leave.x, leave.y)) - max(0.0, max(enter.x, enter.y)));
}
/** The same number from 0 to 1 for a line in every frame. */
float chance() {
  uint seed = uint(gl_InstanceID + uFirst) * 2654435769u;
  seed = (seed ^ (seed >> 15)) * 2246822519u;
  seed = (seed ^ (seed >> 13)) * 3266489917u;
  return float((seed ^ (seed >> 16)) >> 8) / 16777216.0;
}
/** See-through lines cover as much as the ones they stand for. */
float opaque(float alpha, float kept) {
  return kept < 1.0 ? 1.0 - pow(1.0 - alpha, 1.0 / kept) : alpha;
}
#ifdef PATTERNS
uniform highp sampler2D uTable;
flat out vec4 vPicture;
/** Along the path in CSS pixels, and across from 0 to 1. */
out highp vec2 vAlong;
flat out float vOpacity;
${UNPACK_PICTURE}
#endif
vec2 circlePoint(float index, float sides) {
  float angle = 6.283185307179586 * min(index, sides - 1.0) / sides;
  return vec2(cos(angle), sin(angle));
}
void main() {
  int kind = int(aShape.y);
  vec2 p = aFrom * uScale;
  // Negative kinds are triangles of a marker with any shape.
  bool pattern = kind >= 0 && (kind & ${EDGE_KIND.pattern}) != 0;
  bool joined = kind >= ${EDGE_KIND.joined};
  bool line = kind >= 0 && kind < ${EDGE_KIND.triangle} || pattern || joined;
  float distance = 0.0;
  float kept = 1.0;
  if (uLongest > 0.0 && line) {
    kept = min(1.0, uLongest / max(1e-6,
      visibleLength(p + uOffset, aTo * uScale + uOffset)));
    if (chance() >= kept) {
      gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
      return;
    }
  }
  if (line) {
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
    if (trim > 0.0 && !joined && abs(cap) > 1.0 && halfWidth > 0.0)
      cap = sign(cap) * min(trim / ${TRIM_STEPS}.0, length(delta) * uScale)
        / halfWidth;
    if (aCorner.x > 0.0) {
      p = aTo * uScale;
      distance = length(delta) * uScale;
    }
    if (joined && cap == 0.0) {
      float turns = fract(aShape.y) * 128.0;
      float turn = aCorner.x < 0.0 ? floor(turns) : fract(turns) * 128.0;
      cap = (turn - ${TURN_STEPS + 1}.0) / ${TURN_STEPS}.0 * aCorner.y * -aCorner.x;
    }
    distance += cap * halfWidth;
    p += (along * cap + vec2(-along.y, along.x) * aCorner.y) * halfWidth;
  } else {
    // Local marker frame: x runs backwards from the tip, y to its side.
    vec2 local;
    vec2 back = aTo;
    if (kind < 0) {
      int first = int(aTo.y);
      int second = -1 - kind;
      int corner = aCorner.x < 0.0 ? 0 : aCorner.y < 0.0 ? 1 : 2;
      ivec2 at = corner == 0 ? ivec2(first >> 16, first >> 8)
        : corner == 1 ? ivec2(first, second >> 16)
        : ivec2(second >> 8, second);
      local = (vec2(at & 255) - 128.0) / 127.0;
      back = vec2(cos(aTo.x), sin(aTo.x));
    } else if (kind == ${EDGE_KIND.triangle}) {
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
    p += (-back * local.x + vec2(-back.y, back.x) * local.y) * aShape.x;
  }
  p = (p + uOffset) / uSize * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  float alpha = opaque(aColor.a, kept);
  vColor = vec4(aColor.rgb * alpha, alpha);
#ifdef PATTERNS
  vPicture = vec4(0.0);
  vOpacity = opaque(aColor.g, kept);
  if (pattern) {
    vec4 data = floor(aColor * 65535.0 + 0.5);
    vPicture = pictureOf(uTable, int(data.x));
    vAlong = vec2(
      distance + (data.z + data.w / 256.0) * uScale, aCorner.y * 0.5 + 0.5);
  }
#endif
}`

const edgeFragment = (patterns: boolean) => `#version 300 es
${patterns ? '#define PATTERNS\nprecision highp float;' : 'precision mediump float;'}
in vec4 vColor;
out vec4 outColor;
#ifdef PATTERNS
uniform float uRatio;
flat in vec4 vPicture;
in highp vec2 vAlong;
flat in float vOpacity;
${SAMPLE_PICTURE}
#endif
void main() {
  outColor = vColor;
#ifdef PATTERNS
  if (vPicture.w > 0.0) {
    // The last value of a picture is its length in CSS pixels.
    vec2 size = vPicture.yz;
    vec2 at = vec2(vAlong.x / vPicture.w * size.x, vAlong.y * size.y);
    vec2 d = vec2(size.x / vPicture.w * 0.25 / uRatio);
    vec4 color = vec4(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 p = at + d * vec2(i % 2 * 2 - 1, i / 2 * 2 - 1);
      color += texel(vPicture, vec2(mod(p.x, size.x), p.y));
    }
    outColor = color * 0.25 * vOpacity;
  }
#endif
}`

const linkEdges = (gl: WebGL2RenderingContext, patterns: boolean) =>
  linkProgram(
    gl,
    edgeVertex(patterns),
    edgeFragment(patterns),
    [
      ...['uSize', 'uOffset', 'uScale', 'uWorldStroke', 'uMinStroke'],
      ...['uLongest', 'uFirst', 'uRatio', 'uAtlas', 'uTable']
    ],
    ['aCorner', 'aFrom', 'aTo', 'aShape', 'aColor']
  )

/** `PICTURES` adds icons, images and badges, for scenes that have them. */
const nodeVertex = (pictures: boolean) => `#version 300 es
${pictures ? '#define PICTURES' : ''}
in vec2 aCorner;
in vec4 aBody;
in vec2 aShape;
in vec4 aFill;
in vec4 aStroke;
in vec2 aSizes;
uniform vec2 uSize;
uniform vec2 uOffset;
uniform float uScale;
uniform float uRatio;
uniform float uCrowd;
out vec2 vLocal;
out vec2 vHalf;
flat out float vShape;
out float vStroke;
out vec4 vFill;
out vec4 vStrokeColor;
#ifdef PICTURES
uniform highp sampler2D uTable;
uniform float uPictures;
flat out vec4 vPicture;
flat out float vOpacity;
${UNPACK_OPACITY}
${UNPACK_PICTURE}
#endif
void main() {
  float shape = aShape.x;
  float stroke = aShape.y;
  vec2 longest = aBody.zw;
  vec2 place = vec2(0.0);
#ifdef PICTURES
  int code = int(shape + 0.5);
  int picture = code / ${PICTURE_CODE};
  bool part = (code & ${PART_CODE}) != 0;
  shape = float(code & ${PART_CODE - 1});
  if (part) {
    longest = aStroke.zz;
    place = aStroke.xy;
    stroke = 0.0;
  }
#endif
  // Sharp polygon corners reach farther than the stroke is wide.
  float reach = shape > ${NODE_SHAPE_CODES.triangle}.0 - 0.5 ? 2.0 : 0.5;
  longest *= uScale;
  // Highlighted nodes have a glow and stay easy to see in a crowd.
  float least = aSizes.x > 0.0 ? aSizes.x * uCrowd : -aSizes.x;
  float bodyHalf = max(1e-6, max(longest.x, longest.y));
  float grow = max(1.0, 0.5 * least / bodyHalf);
  if (aSizes.y > 0.0)
    grow = min(grow, 0.5 * aSizes.y / bodyHalf);
  vec2 body = aBody.zw * uScale * grow;
  if (aSizes.x > 0.0)
    stroke *= min(1.0, 2.0 * min(body.x, body.y) / ${FULL_OUTLINE_SIZE}.0);
  float pad = stroke * reach + 1.5 / uRatio;
  vec2 extent = body + vec2(pad);
  vLocal = aCorner * extent;
  vec2 p = ((aBody.xy + place * grow) * uScale + vLocal + uOffset) / uSize
    * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vHalf = body;
  vShape = shape;
  vStroke = stroke;
  vFill = aFill;
  vStrokeColor = aStroke;
#ifdef PICTURES
  bool shown =
    uPictures > 0.0 && max(longest.x, longest.y) * grow >= 2.0;
  vPicture = vec4(0.0);
  vOpacity = aFill.a;
  if (picture > 0) {
    if (shown)
      vPicture = pictureOf(uTable, picture);
    if (part) vFill = vec4(0.0);
    else {
      vOpacity = opacityOf(aFill.r);
      vFill.r = channelOf(aFill.r);
    }
  }
  // Nothing is left of a part that is too small.
  if (part && (!shown || 2.0 * body.y < aShape.y))
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
#endif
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

const nodeFragment = (pictures: boolean) => `#version 300 es
${pictures ? '#define PICTURES' : ''}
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
#ifdef PICTURES
flat in vec4 vPicture;
flat in float vOpacity;
${SAMPLE_PICTURE}
vec4 pictureColor() {
  if (vPicture.y < 0.5) return vec4(0.0);
  vec2 at = (vLocal / vHalf * 0.5 + 0.5) * vPicture.yz;
  // Four samples, because a picture has up to four pixels for one on screen.
  vec2 d = vPicture.yz / vHalf * 0.125 / uRatio;
  return (texel(vPicture, at - d) + texel(vPicture, at + d)
    + texel(vPicture, at + vec2(d.x, -d.y))
    + texel(vPicture, at + vec2(-d.x, d.y))) * 0.25 * vOpacity;
}
#endif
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
  float bodyHalfstroke = vStroke * 0.5;
  float fillCoverage = clamp(0.5 - d * uRatio, 0.0, 1.0);
  float strokeCoverage = vStroke > 0.0
    ? clamp(0.5 - (abs(d) - bodyHalfstroke) * uRatio, 0.0, 1.0)
    : 0.0;
  vec4 fill = vec4(vFill.rgb * vFill.a, vFill.a);
#ifdef PICTURES
  vec4 picture = pictureColor();
  fill = picture + fill * (1.0 - picture.a);
#endif
  fill *= fillCoverage;
  vec4 stroke = vec4(vStrokeColor.rgb * vStrokeColor.a, vStrokeColor.a) * strokeCoverage;
  vec4 color = stroke + fill * (1.0 - stroke.a);
  if (color.a <= 0.0) discard;
  outColor = color;
}`

export interface DrawOptions extends CameraPlacement {
  readonly width: number
  readonly height: number
  readonly ratio: number
  /** CSS-pixel minimum when stroke widths scale with zoom, else null. */
  readonly minWorldStroke: number | null
  /** Whether nodes show their icons, images and badges. */
  readonly nodePictures: boolean
  /** Changes with the pictures, so that an older image is of no use. */
  readonly pictureVersion: number
  readonly background: readonly [number, number, number, number]
  /**
   * Leaves out some of the lines that are longer than this many CSS pixels, see
   * `EdgeLengths`. Without it, or with 0, all lines are drawn.
   */
  readonly longest?: number
  /** Of an image that is larger than the page. */
  readonly pixels?: readonly [number, number]
  /** Factor for the smallest size of nodes. Omitted: 1. */
  readonly crowd?: number
}

/** Texture units behind those of labels and of the last image. */
const PICTURE_UNIT = 4

const linkNodes = (gl: WebGL2RenderingContext, pictures: boolean) =>
  linkProgram(
    gl,
    nodeVertex(pictures),
    nodeFragment(pictures),
    [
      'uSize',
      'uOffset',
      'uScale',
      'uRatio',
      'uCrowd',
      'uPictures',
      'uAtlas',
      'uTable'
    ],
    ['aCorner', 'aBody', 'aShape', 'aFill', 'aStroke', 'aSizes']
  )

/** GPU resources for one context; recreated after context restoration. */
export class WebGLSceneProgram {
  private edgeProgram: GlProgram
  private patterns = false
  private nodeProgram: GlProgram
  private pictures: NodePictures | null = null
  private edgeVao: WebGLVertexArrayObject
  private nodeVao: WebGLVertexArrayObject
  private readonly edgeBuffer: WebGLBuffer
  private readonly nodeBuffer: WebGLBuffer
  private readonly cornerBuffer: WebGLBuffer
  /** Buffers for the few items painted over an image. */
  private readonly activeEdgeBuffer: WebGLBuffer
  private readonly activeNodeBuffer: WebGLBuffer
  private scene: WorldScene | null = null
  /** What the GPU does not have yet. Without ranges, everything. */
  private pending: { nodes?: InstanceRange[]; edges?: InstanceRange[] } = {}
  private edgeCapacity = 0
  private nodeCapacity = 0

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.edgeProgram = linkEdges(gl, false)
    this.nodeProgram = linkNodes(gl, false)
    this.edgeBuffer = required(gl.createBuffer(), 'edge buffer')
    this.nodeBuffer = required(gl.createBuffer(), 'node buffer')
    this.activeEdgeBuffer = required(gl.createBuffer(), 'active edge buffer')
    this.activeNodeBuffer = required(gl.createBuffer(), 'active node buffer')
    this.cornerBuffer = required(gl.createBuffer(), 'corner buffer')

    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    )

    this.edgeVao = this.createEdgeVao()
    this.nodeVao = this.createNodeVao()
  }

  private createEdgeVao(): WebGLVertexArrayObject {
    const { gl } = this
    const vao = required(gl.createVertexArray(), 'edge vertex array')
    gl.bindVertexArray(vao)
    const { attributes } = this.edgeProgram
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuffer)
    attribute(gl, attributes.aCorner, 2, 8, 0)
    this.pointEdges(0)
    for (const name of ['aFrom', 'aTo', 'aShape', 'aColor'])
      gl.vertexAttribDivisor(attributes[name], 1)
    gl.bindVertexArray(null)
    return vao
  }

  private createNodeVao(): WebGLVertexArrayObject {
    const { gl } = this
    const vao = required(gl.createVertexArray(), 'node vertex array')
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuffer)
    attribute(gl, this.nodeProgram.attributes.aCorner, 2, 8, 0)
    this.pointNodes(0)
    for (const name of ['aBody', 'aShape', 'aFill', 'aStroke', 'aSizes']) {
      const location = this.nodeProgram.attributes[name]
      if (location >= 0) gl.vertexAttribDivisor(location, 1)
    }
    gl.bindVertexArray(null)
    return vao
  }

  /**
   * From now on, nodes can have icons, images and badges. The program disposes
   * the pictures, because it uses their textures until it gets others.
   */
  setPictures(pictures: NodePictures): void {
    const { gl } = this
    this.pictures?.dispose()
    const { program } = this.nodeProgram
    this.nodeProgram = linkNodes(gl, true)
    this.pictures = pictures
    gl.deleteProgram(program)
    gl.deleteVertexArray(this.nodeVao)
    this.nodeVao = this.createNodeVao()
  }

  /** From now on, edges can have dashes and patterns. */
  drawPatterns(): void {
    if (this.patterns) return
    const { gl } = this
    const { program } = this.edgeProgram
    this.edgeProgram = linkEdges(gl, true)
    this.patterns = true
    gl.deleteProgram(program)
    gl.deleteVertexArray(this.edgeVao)
    this.edgeVao = this.createEdgeVao()
  }

  private bindPictures({ uniforms }: GlProgram): void {
    const { gl } = this
    gl.uniform1i(uniforms.uAtlas, PICTURE_UNIT)
    gl.uniform1i(uniforms.uTable, PICTURE_UNIT + 1)
    this.pictures!.bind(PICTURE_UNIT)
  }

  /** WebGL2 cannot start at an instance, so the attributes move there. */
  private pointEdges(first: number, buffer = this.edgeBuffer): void {
    const { gl } = this
    const { attributes } = this.edgeProgram
    const start = first * EDGE_INSTANCE_BYTES
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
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

  private pointNodes(first: number, buffer = this.nodeBuffer): void {
    const { gl } = this
    const stride = NODE_INSTANCE_FLOATS * 4
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    for (const [name, size, offset] of [
      ['aBody', 4, 0],
      ['aShape', 2, 16],
      ['aFill', 4, 24],
      ['aStroke', 4, 40],
      ['aSizes', 2, 56]
    ] as const)
      attribute(
        gl,
        this.nodeProgram.attributes[name],
        size,
        stride,
        first * stride + offset
      )
  }

  /**
   * Notes what changed in the scene, or a new scene without `update`. It is
   * uploaded before the next draw, because painting over an image
   * can do without it.
   */
  setScene(scene: WorldScene, update?: WorldSceneUpdate): void {
    if (!update) this.pending = {}
    else {
      this.pending.nodes = addRanges(this.pending.nodes, update.nodes)
      this.pending.edges = addRanges(this.pending.edges, update.edges)
    }
    this.scene = scene
  }

  private upload(scene: WorldScene): void {
    const { nodes, edges } = this.pending
    const scaled = (ranges: InstanceRange[], unit: number, count: number) =>
      mergeRanges(ranges).map(([from, to]): InstanceRange => [
        Math.min(from, count) * unit,
        Math.min(to, count) * unit
      ])
    const floats = NODE_INSTANCE_FLOATS
    this.nodeCapacity = this.write(
      this.nodeBuffer,
      scene.nodes.subarray(0, scene.nodeCount * floats),
      this.nodeCapacity,
      nodes && scaled(nodes, floats, scene.nodeCount)
    )
    this.edgeCapacity = this.write(
      this.edgeBuffer,
      scene.edges,
      this.edgeCapacity,
      edges && scaled(edges, EDGE_INSTANCE_BYTES, scene.edgeCount)
    )
    this.pending = { nodes: [], edges: [] }
  }

  get instances(): number {
    return this.scene
      ? total(this.scene.edgeRuns) + total(this.scene.nodeRuns)
      : 0
  }

  /** Paints into the bound framebuffer, all or only a share from 0 to 1. */
  draw(
    options: DrawOptions,
    { from, to }: { readonly from: number; readonly to: number } = {
      from: 0,
      to: 1
    },
    runs?: {
      readonly nodes: readonly InstanceRange[]
      readonly edges: readonly InstanceRange[]
    }
  ): void {
    const { gl, scene } = this
    if (!scene) return
    const { nodes, edges } = runs ?? {
      nodes: scene.nodeRuns,
      edges: scene.edgeRuns
    }
    this.upload(scene)
    const { pixels = [gl.drawingBufferWidth, gl.drawingBufferHeight] } = options
    gl.viewport(0, 0, ...pixels)
    if (from === 0) this.clear(options)
    // Edges come first, so that nodes cover them.
    const edgeInstances = total(edges)
    const instances = edgeInstances + total(nodes)
    const first = Math.round(from * instances)
    const end = Math.round(to * instances)
    this.drawEdges(options, share(edges, first, end))
    this.drawNodes(
      options,
      share(nodes, first - edgeInstances, end - edgeInstances)
    )
    gl.bindVertexArray(null)
  }

  /**
   * Paints these instances in one area of the page again. Returns the area in
   * device pixels, or null if it is outside.
   */
  drawArea(
    options: DrawOptions,
    runs: SceneRuns,
    area: PageArea
  ): PixelArea | null {
    const { gl, scene } = this
    const [width, height] = [gl.drawingBufferWidth, gl.drawingBufferHeight]
    const scaleX = width / options.width,
      scaleY = height / options.height
    const left = Math.max(0, Math.floor(area.left * scaleX)),
      right = Math.min(width, Math.ceil(area.right * scaleX)),
      bottom = Math.max(0, Math.floor(height - area.bottom * scaleY)),
      top = Math.min(height, Math.ceil(height - area.top * scaleY))
    if (!scene || right <= left || top <= bottom) return null
    const pixels = [left, bottom, right - left, top - bottom] as const
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(...pixels)
    this.clear(options)
    const { nodes, edges } = instancesIn(scene, runs, area, options)
    this.drawOver(options, nodes, edges)
    gl.disable(gl.SCISSOR_TEST)
    return pixels
  }

  /** Paints a few instances over what the bound framebuffer shows. */
  drawOver(options: DrawOptions, nodes: Float32Array, edges: Float32Array) {
    const { gl, activeEdgeBuffer, activeNodeBuffer } = this
    gl.bindBuffer(gl.ARRAY_BUFFER, activeEdgeBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, edges, gl.STREAM_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, activeNodeBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, nodes, gl.STREAM_DRAW)
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    const count = edges.length / EDGE_INSTANCE_FLOATS
    this.drawEdges(options, [[0, count]], activeEdgeBuffer)
    this.drawNodes(
      options,
      [[0, nodes.length / NODE_INSTANCE_FLOATS]],
      activeNodeBuffer
    )
    gl.bindVertexArray(null)
  }

  private clear({ background: [r, g, b, a] }: DrawOptions): void {
    const { gl } = this
    gl.clearColor(r * a, g * a, b * a, a)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }

  private use({ program, uniforms }: GlProgram, options: DrawOptions): void {
    const { gl } = this
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(program)
    gl.uniform2f(uniforms.uSize, options.width, options.height)
    gl.uniform2f(uniforms.uOffset, options.offsetX, options.offsetY)
    gl.uniform1f(uniforms.uScale, options.scale)
  }

  private drawEdges(
    options: DrawOptions,
    ranges: readonly InstanceRange[],
    buffer?: WebGLBuffer
  ): void {
    if (total(ranges) === 0) return
    const { gl } = this
    this.use(this.edgeProgram, options)
    const { uWorldStroke, uMinStroke, uLongest, uFirst } =
      this.edgeProgram.uniforms
    gl.uniform1f(uWorldStroke, options.minWorldStroke === null ? 0 : 1)
    gl.uniform1f(uMinStroke, options.minWorldStroke ?? 0)
    gl.uniform1f(uLongest, options.longest ?? 0)
    if (this.patterns) {
      gl.uniform1f(this.edgeProgram.uniforms.uRatio, options.ratio)
      this.bindPictures(this.edgeProgram)
    }
    gl.bindVertexArray(this.edgeVao)
    for (const [from, to] of ranges) {
      this.pointEdges(from, buffer)
      gl.uniform1i(uFirst, from)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from)
    }
  }

  private drawNodes(
    options: DrawOptions,
    ranges: readonly InstanceRange[],
    buffer?: WebGLBuffer
  ): void {
    if (total(ranges) === 0) return
    const { gl } = this
    this.use(this.nodeProgram, options)
    const { uRatio, uCrowd, uPictures } = this.nodeProgram.uniforms
    gl.uniform1f(uRatio, options.ratio)
    gl.uniform1f(uCrowd, options.crowd ?? 1)
    if (this.pictures) {
      gl.uniform1f(uPictures, options.nodePictures ? 1 : 0)
      this.bindPictures(this.nodeProgram)
    }
    gl.bindVertexArray(this.nodeVao)
    for (const [from, to] of ranges) {
      this.pointNodes(from, buffer)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from)
    }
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
    this.pictures?.dispose()
    gl.deleteBuffer(this.edgeBuffer)
    gl.deleteBuffer(this.nodeBuffer)
    gl.deleteBuffer(this.activeEdgeBuffer)
    gl.deleteBuffer(this.activeNodeBuffer)
    gl.deleteBuffer(this.cornerBuffer)
    gl.deleteVertexArray(this.edgeVao)
    gl.deleteVertexArray(this.nodeVao)
    gl.deleteProgram(this.edgeProgram.program)
    gl.deleteProgram(this.nodeProgram.program)
  }
}

/** Keeps the list short when many repaints follow each other. */
function addRanges(
  ranges: InstanceRange[] | undefined,
  added: readonly InstanceRange[]
): InstanceRange[] | undefined {
  if (!ranges) return undefined
  const all = [...ranges, ...added]
  return all.length > 1_000 ? mergeRanges(all) : all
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
