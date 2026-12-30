import { expect, it } from 'vitest'
import {
  createViewport,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  OnDemandCanvasGraphRenderer,
  type CanvasNodeVisual,
  type RenderNode,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'

/** What the engine draws below an element of the page: nothing. */
const CARD: CanvasNodeVisual & { isCard: true } = {
  isCard: true,
  bounds: () => ({ minX: -40, minY: -20, maxX: 40, maxY: 20 }),
  draw() {},
  hitTest: () => true
}

const node = (
  id: string,
  x: number,
  changes: Partial<RenderNode> = {}
): RenderNode =>
  ({
    id,
    key: id,
    label: `Name of ${id}`,
    position: { x, y: 0 },
    radius: 40,
    size: { width: 80, height: 40 },
    boundary: 'rectangle',
    attributes: {},
    needsLayout: false,
    style: DEFAULT_RENDER_THEME.node,
    ...changes
  }) as RenderNode

const snapshot = (
  nodes: RenderNode[],
  theme = DEFAULT_RENDER_THEME
): RenderSnapshot => ({
  viewport: createViewport({ width: 600, height: 200 }),
  theme,
  interaction: DEFAULT_INTERACTION_RENDER_STATE,
  nodes,
  edges: [],
  labels: []
})

async function rendererOf(isCard: (id: unknown) => boolean = () => true) {
  await loadLargeGraphTools()
  const context = new Proxy({} as Record<PropertyKey, unknown>, {
    get: (own, key) =>
      own[key] ??
      (key === 'measureText'
        ? (text: string) => ({ width: text.length * 5 })
        : () => undefined)
  })
  const canvas = () => ({
    style: {},
    setAttribute() {},
    getContext: () => context
  })
  const renderer = new OnDemandCanvasGraphRenderer({
    visuals: { node: ({ id }) => (isCard(id) ? CARD : null) }
  })
  renderer.mount({
    ownerDocument: { createElement: canvas },
    appendChild() {},
    removeChild() {}
  } as unknown as HTMLElement)
  renderer.resize({ width: 600, height: 200 })
  return renderer
}

it('draws a box in the color of the node and of the page', async () => {
  const renderer = await rendererOf()
  const dark = { ...DEFAULT_RENDER_THEME, backgroundColor: '#0b1220' }
  const { fill } = dark.node
  renderer.render(snapshot([node('a', 0)], dark))
  const { svg } = renderer.exportSvg({ scope: 'graph' })
  expect(svg).toContain('>Name of a<')
  expect(svg).toContain(`stroke="${fill}"`)
  expect(svg).not.toContain(`fill="${fill}"`)
})

it('leaves other nodes, hidden ones and the screen alone', async () => {
  const renderer = await rendererOf((id) => id !== 'plain')
  const hidden = { ...DEFAULT_RENDER_THEME.node, visible: false }
  const shown = snapshot([
    node('card', -100),
    node('plain', 0),
    node('hidden', 100, { style: hidden })
  ])
  renderer.render(shown)
  const names = () =>
    renderer.exportSvg().svg.match(/>[^<>]*Name of [^<]*</g) ?? []
  expect(names()).toEqual(['>Name of card<'])
  expect(shown.nodes[0].style).toBe(DEFAULT_RENDER_THEME.node)
  expect(shown.labels).toEqual([])
  expect(names()).toEqual(['>Name of card<'])
})

it('shows only the selected ones when asked to', async () => {
  const renderer = await rendererOf()
  renderer.render(snapshot([node('a', -100), node('b', 100)]))
  const { svg } = renderer.exportSvg({
    scope: 'selection',
    nodeIds: ['b']
  })
  expect(svg).toContain('>Name of b<')
  expect(svg).not.toContain('>Name of a<')
})

it('keeps the name of a dimmed node readable', async () => {
  const renderer = await rendererOf()
  const dimmed = { ...DEFAULT_RENDER_THEME.node, opacity: 0.2 }
  renderer.render(snapshot([node('a', 0, { style: dimmed })]))
  const text = renderer.exportSvg().svg.match(/<text[^>]*fill="([^"]+)"/)![1]!
  const [red] = text.match(/\d+/g)!.map(Number)
  // Between the text color of the theme and the white page.
  expect(red).toBeGreaterThan(60)
  expect(red).toBeLessThan(140)
})

it('names a node that nobody has measured', async () => {
  const renderer = await rendererOf()
  renderer.render(
    snapshot([
      node('a', 0, {
        label: undefined,
        boundary: undefined,
        size: { width: 16, height: 16 }
      } as never)
    ])
  )
  expect(renderer.exportSvg({ scope: 'graph' }).svg).toContain('>a<')
})
