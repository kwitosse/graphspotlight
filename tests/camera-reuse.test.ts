import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  CanvasGraphRenderer,
  DEFAULT_RENDER_THEME,
  createViewport,
  freezeRenderSnapshot,
  resolveNodeStyle,
  resolveEdgeStyle,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  loadLargeGraphTools,
  prepareNode,
  replaceRecords
} from '@graphspotlight/renderer/internal'

const COLUMNS = 40
const NODES = 520

// Until they are loaded, every frame resolves all edges.
beforeAll(loadLargeGraphTools)

interface Matrix {
  scale: number
  x: number
  y: number
}

interface Painted {
  readonly style: string
  readonly numbers: readonly number[]
  /** Whether any of it can show on the 900 by 600 page. */
  readonly visible: boolean
}

/** Whether a straight line, `reach` wide on each side, touches the page. */
function crossesPage(line: readonly number[], reach: number): boolean {
  const [x1, y1, x2, y2] = line
  let from = 0,
    to = 1
  for (const [start, delta, size] of [
    [x1, x2 - x1, 900],
    [y1, y2 - y1, 600]
  ]) {
    if (delta === 0) continue
    const a = (-reach - start) / delta,
      b = (size + reach - start) / delta
    from = Math.max(from, Math.min(a, b))
    to = Math.min(to, Math.max(a, b))
  }
  return from <= to
}

/** Records every stroke and fill where it ends up on the page. */
class RecordingContext {
  painted: Painted[] = []
  moves = 0
  fillStyle = '#000'
  strokeStyle = '#000'
  globalAlpha = 1
  lineWidth = 1
  lineCap = 'butt'
  lineJoin = 'miter'
  lineDashOffset = 0
  font = ''
  textAlign = 'start'
  textBaseline = 'alphabetic'
  private dash: number[] = []
  private matrix: Matrix = { scale: 1, x: 0, y: 0 }
  private path: number[] = []
  /** The paths before the last `moveTo`. One stroke can paint many lines. */
  private earlier: number[][] = []
  private readonly stack: Record<string, unknown>[] = []

  save(): void {
    const { fillStyle, strokeStyle, globalAlpha, lineWidth, lineCap } = this
    const { lineDashOffset, dash, matrix } = this
    this.stack.push({
      ...{ fillStyle, strokeStyle, globalAlpha, lineWidth, lineCap },
      ...{ lineDashOffset, dash, matrix }
    })
  }
  restore(): void {
    Object.assign(this, this.stack.pop())
  }
  setTransform(a: number, _b: number, _c: number, _d: number, x = 0, y = 0) {
    this.matrix = { scale: a, x, y }
  }
  transform(a: number, _b: number, _c: number, _d: number, e: number, f = 0) {
    this.moves++
    const { scale, x, y } = this.matrix
    this.matrix = { scale: scale * a, x: x + scale * e, y: y + scale * f }
  }
  translate(x: number, y: number): void {
    this.transform(1, 0, 0, 1, x, y)
  }
  scale(x: number): void {
    this.transform(x, 0, 0, x, 0, 0)
  }
  setLineDash(dash: number[]): void {
    this.dash = dash
  }
  beginPath(): void {
    this.path = []
    this.earlier = []
  }
  moveTo(x: number, y: number): void {
    if (this.path.length > 0) this.earlier.push(this.path)
    this.path = []
    this.point(x, y)
  }
  lineTo(x: number, y: number): void {
    this.point(x, y)
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.point(cx, cy)
    this.point(x, y)
  }
  bezierCurveTo(...values: number[]): void {
    for (let i = 0; i < values.length; i += 2)
      this.point(values[i], values[i + 1])
  }
  arc(x: number, y: number, radius: number): void {
    this.point(x - radius, y - radius)
    this.point(x + radius, y + radius)
  }
  closePath(): void {}
  rect(): void {}
  clip(): void {}
  clearRect(): void {}
  fillRect(): void {}
  fillText(): void {}
  strokeText(): void {}
  measureText(text: string): { width: number } {
    return { width: text.length * 7 }
  }
  stroke(): void {
    const { scale } = this.matrix
    this.record('stroke', [
      this.lineWidth * scale,
      this.lineDashOffset * (this.dash.length > 0 ? scale : 0),
      ...this.dash.map((length) => length * scale)
    ])
  }
  fill(): void {
    this.record('fill', [])
  }
  private point(x: number, y: number): void {
    const { matrix } = this
    this.path.push(x * matrix.scale + matrix.x, y * matrix.scale + matrix.y)
  }
  private record(kind: 'stroke' | 'fill', values: number[]): void {
    for (const path of [...this.earlier, this.path])
      this.recordPath(kind, values, path)
  }
  private recordPath(
    kind: 'stroke' | 'fill',
    values: number[],
    path: number[]
  ): void {
    const xs = path.filter((_, index) => index % 2 === 0),
      ys = path.filter((_, index) => index % 2 === 1)
    const reach = kind === 'stroke' ? values[0] / 2 : 0
    this.painted.push({
      style: [
        kind,
        kind === 'fill' ? this.fillStyle : this.strokeStyle,
        this.globalAlpha,
        kind === 'stroke' ? this.lineCap : ''
      ].join(' '),
      numbers: [...values, ...path],
      visible:
        Math.max(...xs) + reach > 0 &&
        Math.min(...xs) - reach < 900 &&
        Math.max(...ys) + reach > 0 &&
        Math.min(...ys) - reach < 600 &&
        (path.length !== 4 || crossesPage(path, reach))
    })
  }
}

function mount() {
  const context = new RecordingContext()
  const surface = {
    style: {},
    getContext: () => context,
    setAttribute() {},
    remove() {}
  }
  const container = {
    ownerDocument: { createElement: () => surface },
    appendChild: () => surface,
    removeChild: () => surface
  }
  const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
  renderer.mount(container as unknown as HTMLElement)
  return {
    render(snapshot: RenderSnapshot) {
      context.painted = []
      renderer.render(snapshot)
      return context.painted
    },
    /** How often an edge drawing was moved instead of resolved again. */
    moves: () => context.moves
  }
}

/** Straight, curved, parallel, dashed and looping edges with every marker. */
function scene(): RenderSnapshot {
  const markers = ['none', 'triangle', 'circle', 'diamond', 'bar'] as const
  const nodes = Array.from({ length: NODES }, (_, index) => ({
    id: `n${index}`,
    key: `n${index}`,
    position: {
      x: (index % COLUMNS) * 60 + (index % 7),
      y: Math.floor(index / COLUMNS) * 70 + (index % 5)
    },
    radius: 9,
    size: { width: 18, height: 18 },
    attributes: {},
    needsLayout: false,
    style: { ...DEFAULT_RENDER_THEME.node, radius: 9 }
  }))
  const edges = nodes.flatMap((source, index) =>
    [1, COLUMNS, index % 90 === 0 ? 0 : COLUMNS + 1].map((step, slot) => {
      const target = nodes[(index + step) % NODES]
      const number = index * 3 + slot
      return {
        id: `e${number}`,
        key: `e${number}`,
        sourceId: source.id,
        targetId: target.id,
        sourceKey: source.key,
        targetKey: target.key,
        sourcePoint: source.position,
        targetPoint: target.position,
        attributes: {},
        directed: number % 2 === 0,
        style: resolveEdgeStyle({
          id: 'item',
          style: {
            stroke: number % 3 === 0 ? '#444444' : '#64748b',
            strokeWidth: 1 + (number % 4),
            opacity: number % 5 === 0 ? 0.5 : 1,
            ...(number % 11 === 0 ? { curved: true } : {}),
            ...(number % 13 === 0
              ? { strokeDash: [6, 4], strokeDashOffset: 3 }
              : {}),
            ...(number % 4 === 1
              ? {
                  startMarker: { shape: markers[number % 5], size: 9 },
                  endMarker: { shape: markers[(number + 2) % 5], size: 12 }
                }
              : {})
          }
        })
      }
    })
  )
  return freezeRenderSnapshot({
    viewport: camera(1200, 450, 1),
    nodes,
    edges,
    labels: [],
    interaction: { selectedNodeIds: [], selectedEdgeIds: [] },
    theme: DEFAULT_RENDER_THEME
  } as unknown as RenderSnapshot)
}

function camera(x: number, y: number, zoom: number) {
  return createViewport({
    width: 900,
    height: 600,
    center: { x, y },
    zoom,
    minZoom: 0.01,
    maxZoom: 50
  })
}

function at(
  base: RenderSnapshot,
  viewport: RenderSnapshot['viewport']
): RenderSnapshot {
  return freezeRenderSnapshot({ ...base, viewport })
}

/**
 * Layers of one color and opacity blend the same in any order, so a renderer
 * may reorder them. Everything else has to keep its order.
 */
function runsOfOnePaint(items: Painted[]): Painted[][] {
  const runs: Painted[][] = []
  let previous = ''
  for (const item of items) {
    if (!item.visible) continue
    const paint = item.style.split(' ').slice(1, 3).join(' ')
    if (paint !== previous) runs.push([])
    previous = paint
    runs.at(-1)!.push(item)
  }
  return runs
}

function expectSamePaint(actual: Painted[], expected: Painted[]): void {
  // Culling may keep a few more items outside the page, never fewer inside.
  const left = runsOfOnePaint(actual),
    right = runsOfOnePaint(expected)
  expect(right.flat().length).toBeGreaterThan(10)
  expect(left.map((run) => run.length)).toEqual(right.map((run) => run.length))
  right.forEach((run, index) => {
    const open = new Set(left[index])
    for (const item of run) {
      const match = [...open].find(
        (other) =>
          other.style === item.style &&
          other.numbers.length === item.numbers.length &&
          other.numbers.every(
            (value, position) =>
              Math.abs(value - item.numbers[position]) < 0.001
          )
      )
      expect(match, `${item.style} at ${item.numbers.join(' ')}`).toBeDefined()
      open.delete(match!)
    }
  })
}

describe('camera changes over an unchanged graph', () => {
  it.each([
    ['a pan', camera(1260, 410, 1), true],
    ['a zoom in', camera(1190, 455, 1.9), true],
    ['a zoom in that holds back all nodes', camera(1190, 455, 2.6), false],
    ['a zoom out', camera(1210, 440, 0.4), true],
    ['a zoom beyond the reuse limit', camera(1200, 450, 11), false]
  ])(
    'paints %s like a renderer that starts there',
    (_name, viewport, reuses) => {
      const base = scene()
      const moved = mount(),
        fresh = mount()
      moved.render(base)
      const actual = moved.render(at(base, viewport))
      const expected = fresh.render(at(base, viewport))
      expectSamePaint(actual, expected)
      expect(moved.moves() > 0).toBe(reuses)
      expect(fresh.moves()).toBe(0)
    }
  )

  it('keeps loops that reach into the page from nodes outside it', () => {
    const wide = scene()
    // Without markers, the page margin is smaller than a loop.
    const base = freezeRenderSnapshot({
      ...wide,
      edges: wide.edges.map((edge) => ({
        ...edge,
        style: resolveEdgeStyle({
          id: 'item',
          style: {
            stroke: edge.sourceKey === edge.targetKey ? '#ff0000' : '#000000',
            strokeWidth: 1,
            startMarker: { shape: 'none' },
            endMarker: { shape: 'none' }
          }
        })
      }))
    })
    const moved = mount()
    moved.render(base)
    // Loops keep their size on screen, so the last row's now cross the edge.
    const viewport = camera(1210, -880, 0.2)
    const loops = (items: Painted[]) =>
      items.filter(({ style, visible }) => visible && style.includes('#ff0000'))
    const expected = loops(mount().render(at(base, viewport)))
    expect(expected.length).toBeGreaterThan(0)
    expect(loops(moved.render(at(base, viewport)))).toHaveLength(
      expected.length
    )
  })

  it('stays exact over many small steps', () => {
    // A slow computer would move a picture instead.
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
    const base = scene()
    const moved = mount()
    moved.render(base)
    let viewport = base.viewport
    let last: Painted[] = []
    for (let step = 1; step <= 40; step++) {
      viewport = camera(1200 + step * 9, 450 - step * 4, 1.04 ** step)
      last = moved.render(at(base, viewport))
    }
    clock.mockRestore()
    expectSamePaint(last, mount().render(at(base, viewport)))
  })

  it('paints changed edges instead of the remembered ones', () => {
    const base = scene()
    const moved = mount()
    moved.render(base)
    const next = freezeRenderSnapshot({
      ...base,
      viewport: camera(1230, 450, 1),
      edges: base.edges.map((edge, index) =>
        index % 2 === 0
          ? edge
          : { ...edge, style: { ...edge.style, stroke: '#ff0000' } }
      )
    })
    const actual = moved.render(next)
    expect(actual.some((item) => item.style.includes('#ff0000'))).toBe(true)
    expectSamePaint(actual, mount().render(next))
  })
})

describe('changes of a few items', () => {
  const recolored = (base: RenderSnapshot, fill: string) =>
    freezeRenderSnapshot({
      ...base,
      nodes: replaceRecords(
        base.nodes,
        new Map([
          [
            260,
            prepareNode({
              ...base.nodes[260],
              style: { ...base.nodes[260].style, fill }
            })
          ]
        ])
      )
    })

  it('paint only what is close to them', () => {
    const base = scene()
    const renderer = mount()
    const all = renderer.render(base)
    const part = renderer.render(recolored(base, '#ff0000'))
    expect(part.some(({ style }) => style.includes('#ff0000'))).toBe(true)
    expect(part.length).toBeLessThan(all.length / 5)
  })

  it.each([
    ['arrows', { displayDetail: { arrows: false } }],
    ['parallel edges', { theme: { parallelEdges: 'symmetric' } }]
  ])(
    'paint everything when %s changed since the last frame',
    (_name, { displayDetail, theme }: Record<string, object | undefined>) => {
      const base = scene()
      const renderer = mount()
      renderer.render(base)
      // Edge labels need all edges, so this frame leaves the kept ones behind.
      renderer.render(
        freezeRenderSnapshot({
          ...base,
          ...(displayDetail && { displayDetail }),
          theme: { ...base.theme, ...theme },
          labels: [
            {
              id: 'edge:e1:label',
              ownerType: 'edge',
              ownerId: 'e1',
              ownerKey: 'e1',
              text: 'Label',
              position: base.edges[1].sourcePoint,
              style: DEFAULT_RENDER_THEME.label
            }
          ]
        } as unknown as RenderSnapshot)
      )
      const next = recolored(base, '#ff0000')
      expectSamePaint(renderer.render(next), mount().render(next))
    }
  )
})

describe('style layers', () => {
  it('keeps the precedence of theme, attributes and item styles', () => {
    const node = resolveNodeStyle({
      id: 'item',
      attributes: { 'graphora:style': { fill: '#111111', radius: 20 } },
      style: { fill: '#222222', opacity: Number.NaN }
    })
    expect(node).toMatchObject({
      fill: '#222222',
      radius: 20,
      opacity: DEFAULT_RENDER_THEME.node.opacity,
      stroke: DEFAULT_RENDER_THEME.node.stroke
    })
  })

  it('completes an attribute marker from the defaults, not from the theme', () => {
    const theme = {
      ...DEFAULT_RENDER_THEME,
      edge: {
        ...DEFAULT_RENDER_THEME.edge,
        endMarker: { shape: 'diamond' as const, size: 31 }
      }
    }
    const authored = resolveEdgeStyle({
      id: 'item',
      theme,
      attributes: { 'graphora:style': { endMarker: { shape: 'circle' } } }
    })
    const styled = resolveEdgeStyle({
      id: 'item',
      theme,
      style: { endMarker: { shape: 'circle' } }
    })
    expect(authored.endMarker).toMatchObject({ shape: 'circle' })
    expect(authored.endMarker!.size).not.toBe(31)
    expect(styled.endMarker).toMatchObject({ shape: 'circle', size: 31 })
  })

  it('does not write into the theme or the given styles', () => {
    const style = Object.freeze({ stroke: '#333333' })
    const before = JSON.stringify(DEFAULT_RENDER_THEME)
    const first = resolveEdgeStyle({ id: 'item', style })
    const second = resolveEdgeStyle({ id: 'second' })
    expect(first.stroke).toBe('#333333')
    expect(second.stroke).toBe(DEFAULT_RENDER_THEME.edge.stroke)
    expect(JSON.stringify(DEFAULT_RENDER_THEME)).toBe(before)
  })
})
