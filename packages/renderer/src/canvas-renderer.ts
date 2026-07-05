import type {
  GraphRenderer,
  PickResult,
  RenderEdge,
  RenderLabel,
  RenderNode,
  RenderSnapshot
} from './contract.js'
import {
  screenToWorld,
  worldToScreen,
  type ScreenPoint,
  type ViewportSize
} from './viewport.js'

const DEFAULT_SIZE: ViewportSize = Object.freeze({ width: 1, height: 1 })

export class CanvasGraphRenderer<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphRenderer<NodeData, EdgeData> {
  private container: HTMLElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private context: CanvasRenderingContext2D | null = null
  private size: ViewportSize = DEFAULT_SIZE
  private readonly pixelRatio: () => number
  private lastSnapshot: RenderSnapshot<NodeData, EdgeData> | null = null
  private destroyed = false

  constructor(options: CanvasGraphRendererOptions = {}) {
    this.pixelRatio = options.pixelRatio ?? defaultPixelRatio
  }

  mount(container: HTMLElement): void {
    this.assertActive()

    if (this.container === container && this.canvas !== null) {
      return
    }

    this.unmount()

    const canvas = createCanvas(container)
    const context = canvas.getContext('2d')

    if (context === null) {
      throw new Error('CanvasGraphRenderer requires a 2D canvas context.')
    }

    canvas.style.display = 'block'
    canvas.style.width = `${this.size.width}px`
    canvas.style.height = `${this.size.height}px`
    canvas.setAttribute('data-graphora-renderer', 'canvas-2d')
    container.appendChild(canvas)

    this.container = container
    this.canvas = canvas
    this.context = context
    this.applyCanvasSize()
  }

  unmount(): void {
    if (this.canvas?.parentNode != null) {
      this.canvas.parentNode.removeChild(this.canvas)
    }

    this.container = null
    this.canvas = null
    this.context = null
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    this.unmount()
    this.lastSnapshot = null
    this.destroyed = true
  }

  resize(size: ViewportSize): void {
    this.assertActive()
    validateSize(size)

    this.size = { width: size.width, height: size.height }
    this.applyCanvasSize()
  }

  render(snapshot: RenderSnapshot<NodeData, EdgeData>): void {
    this.assertActive()
    this.lastSnapshot = snapshot

    if (this.context === null || this.canvas === null) {
      return
    }

    const context = this.context
    const width = snapshot.viewport.width
    const height = snapshot.viewport.height

    context.save()
    context.setTransform(
      this.effectivePixelRatio(),
      0,
      0,
      this.effectivePixelRatio(),
      0,
      0
    )
    context.clearRect(0, 0, width, height)
    context.globalAlpha = 1
    context.fillStyle = snapshot.theme.backgroundColor
    context.fillRect(0, 0, width, height)

    for (const edge of snapshot.edges) {
      this.drawEdge(context, snapshot, edge)
    }

    for (const node of snapshot.nodes) {
      this.drawNode(context, snapshot, node)
    }

    for (const label of snapshot.labels) {
      this.drawLabel(context, snapshot, label)
    }

    context.restore()
  }

  pick(
    point: ScreenPoint,
    snapshot: RenderSnapshot<NodeData, EdgeData> | undefined = this
      .lastSnapshot ?? undefined
  ): PickResult<NodeData, EdgeData> {
    const worldPoint =
      snapshot === undefined
        ? { x: point.x, y: point.y }
        : screenToWorld(snapshot.viewport, point)

    if (snapshot !== undefined) {
      const node = findPickedNode(snapshot.nodes, worldPoint)

      if (node !== null) {
        return {
          type: 'node',
          screenPoint: point,
          worldPoint,
          distance: node.distance,
          nodeId: node.node.id,
          node: node.node
        }
      }
    }

    return {
      type: 'canvas',
      screenPoint: point,
      worldPoint
    }
  }

  private drawEdge(
    context: CanvasRenderingContext2D,
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    edge: RenderEdge<EdgeData>
  ): void {
    if (!edge.style.visible || edge.style.opacity <= 0) {
      return
    }

    const source = worldToScreen(snapshot.viewport, edge.sourcePoint)
    const target = worldToScreen(snapshot.viewport, edge.targetPoint)

    context.save()
    context.globalAlpha = edge.style.opacity
    context.strokeStyle = edge.style.stroke
    context.lineWidth = edge.style.strokeWidth
    context.lineCap = 'round'
    context.beginPath()
    context.moveTo(source.x, source.y)

    if (edge.style.curved) {
      const control = curveControlPoint(source, target)
      context.quadraticCurveTo(control.x, control.y, target.x, target.y)
    } else {
      context.lineTo(target.x, target.y)
    }

    context.stroke()

    if (edge.directed && edge.style.arrow.end) {
      this.drawArrowhead(
        context,
        source,
        target,
        edge.style.arrow.size,
        edge.style.stroke
      )
    }

    context.restore()
  }

  private drawNode(
    context: CanvasRenderingContext2D,
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    node: RenderNode<NodeData>
  ): void {
    if (!node.style.visible || node.style.opacity <= 0) {
      return
    }

    const center = worldToScreen(snapshot.viewport, node.position)
    const radius = Math.max(0, node.radius * snapshot.viewport.zoom)

    context.save()
    context.globalAlpha = node.style.opacity
    context.fillStyle = node.style.fill
    context.strokeStyle = node.style.stroke
    context.lineWidth = node.style.strokeWidth
    context.beginPath()
    context.arc(center.x, center.y, radius, 0, Math.PI * 2)
    context.fill()

    if (node.style.strokeWidth > 0) {
      context.stroke()
    }

    context.restore()
  }

  private drawLabel(
    context: CanvasRenderingContext2D,
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    label: RenderLabel
  ): void {
    if (!label.style.visible || label.text.length === 0) {
      return
    }

    const point = worldToScreen(snapshot.viewport, label.position)

    context.save()
    context.fillStyle = label.style.fill
    context.font = `${label.style.fontWeight} ${label.style.fontSize}px ${label.style.fontFamily}`
    context.textAlign = 'center'
    context.textBaseline = label.ownerType === 'node' ? 'top' : 'middle'
    context.fillText(
      label.text,
      point.x,
      label.ownerType === 'node' ? point.y + label.style.fontSize : point.y
    )
    context.restore()
  }

  private drawArrowhead(
    context: CanvasRenderingContext2D,
    source: ScreenPoint,
    target: ScreenPoint,
    size: number,
    fill: string
  ): void {
    if (size <= 0) {
      return
    }

    const angle = Math.atan2(target.y - source.y, target.x - source.x)
    const left = angle - Math.PI / 7
    const right = angle + Math.PI / 7

    context.beginPath()
    context.moveTo(target.x, target.y)
    context.lineTo(
      target.x - Math.cos(left) * size,
      target.y - Math.sin(left) * size
    )
    context.lineTo(
      target.x - Math.cos(right) * size,
      target.y - Math.sin(right) * size
    )
    context.closePath()
    context.fillStyle = fill
    context.fill()
  }

  private applyCanvasSize(): void {
    if (this.canvas === null || this.context === null) {
      return
    }

    const ratio = this.effectivePixelRatio()
    const width = Math.max(1, Math.round(this.size.width * ratio))
    const height = Math.max(1, Math.round(this.size.height * ratio))

    this.canvas.width = width
    this.canvas.height = height
    this.canvas.style.width = `${this.size.width}px`
    this.canvas.style.height = `${this.size.height}px`
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0)
  }

  private effectivePixelRatio(): number {
    const ratio = this.pixelRatio()

    return Number.isFinite(ratio) && ratio > 0 ? ratio : 1
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('CanvasGraphRenderer has been destroyed.')
    }
  }
}

export interface CanvasGraphRendererOptions {
  readonly pixelRatio?: () => number
}

function createCanvas(container: HTMLElement): HTMLCanvasElement {
  const document = container.ownerDocument ?? globalThis.document

  if (document === undefined) {
    throw new Error(
      'CanvasGraphRenderer requires a document to create a canvas.'
    )
  }

  return document.createElement('canvas')
}

function defaultPixelRatio(): number {
  return globalThis.devicePixelRatio ?? 1
}

function validateSize(size: ViewportSize): void {
  if (
    typeof size.width !== 'number' ||
    typeof size.height !== 'number' ||
    !Number.isFinite(size.width) ||
    !Number.isFinite(size.height) ||
    size.width <= 0 ||
    size.height <= 0
  ) {
    throw new Error(
      'CanvasGraphRenderer size must have positive finite width and height.'
    )
  }
}

function findPickedNode<NodeData>(
  nodes: readonly RenderNode<NodeData>[],
  worldPoint: ScreenPoint
): { readonly node: RenderNode<NodeData>; readonly distance: number } | null {
  let pickedNode: RenderNode<NodeData> | null = null
  let pickedDistance = Number.POSITIVE_INFINITY

  for (const node of nodes) {
    if (!node.style.visible || node.style.opacity <= 0 || node.radius <= 0) {
      continue
    }

    const distance = Math.hypot(
      worldPoint.x - node.position.x,
      worldPoint.y - node.position.y
    )

    if (distance <= node.radius && distance <= pickedDistance) {
      pickedNode = node
      pickedDistance = distance
    }
  }

  if (pickedNode === null) {
    return null
  }

  return {
    node: pickedNode,
    distance: pickedDistance
  }
}

function curveControlPoint(
  source: ScreenPoint,
  target: ScreenPoint
): ScreenPoint {
  const midpoint = {
    x: (source.x + target.x) / 2,
    y: (source.y + target.y) / 2
  }
  const dx = target.x - source.x
  const dy = target.y - source.y
  const length = Math.hypot(dx, dy)

  if (length === 0) {
    return midpoint
  }

  const offset = Math.min(40, length / 4)

  return {
    x: midpoint.x - (dy / length) * offset,
    y: midpoint.y + (dx / length) * offset
  }
}
