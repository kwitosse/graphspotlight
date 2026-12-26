import { expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import type { RenderSnapshot } from '@graphspotlight/renderer'
import {
  createCircularLayout,
  createConcentricLayout,
  createConstrainedDagLayout,
  createForceLayout,
  createGridLayout,
  createHierarchicalLayout,
  createRadialLayout,
  createTreeLayout,
  isSameLayoutConfiguration
} from '@graphspotlight/layouts'

it('compares built-in layouts by their options', () => {
  const pairs = [
    [() => createGridLayout(), createGridLayout({ cellWidth: 7 })],
    [() => createCircularLayout(), createCircularLayout({ radius: 7 })],
    [() => createForceLayout(), createForceLayout({ seed: 7 })],
    [
      () => createHierarchicalLayout(),
      createHierarchicalLayout({ rankSpacing: 7 })
    ],
    [() => createTreeLayout(), createTreeLayout({ levelGap: 7 })],
    [
      () => createRadialLayout({ rootId: 'a' }),
      createRadialLayout({ rootId: 'b' })
    ],
    [() => createConcentricLayout(), createConcentricLayout({ nodeGap: 7 })],
    [
      () => createConstrainedDagLayout(),
      createConstrainedDagLayout({ constraints: { roots: ['a'] } })
    ]
  ] as const
  for (const [create, other] of pairs) {
    expect(isSameLayoutConfiguration(create(), create())).toBe(true)
    expect(isSameLayoutConfiguration(create(), other)).toBe(false)
  }
  expect(isSameLayoutConfiguration(null, undefined)).toBe(false)
  expect(
    isSameLayoutConfiguration(createGridLayout(), createCircularLayout())
  ).toBe(false)
})

it('treats layouts with callbacks as different', () => {
  const create = () => createForceLayout({ accessors: { nodeMass: () => 1 } })
  const layout = create()
  expect(isSameLayoutConfiguration(layout, layout)).toBe(true)
  expect(isSameLayoutConfiguration(layout, create())).toBe(false)
})

it('replaces the theme and layout of a running engine', async () => {
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
    layout: createGridLayout({ cellWidth: 10 })
  })
  expect(engine.setTheme({})).toBe(false)
  expect(engine.setTheme({ backgroundColor: '#000000' })).toBe(true)
  expect(engine.setTheme({ backgroundColor: '#000000' })).toBe(false)
  engine.setLayout(createGridLayout({ cellWidth: 90 }))
  await engine.runLayout()
  const [a, b] = engine.snapshot().nodes.map((node) => node.position!)
  expect(b!.x - a!.x).toBe(90)
  engine.destroy()
  expect(() => engine.setTheme()).toThrow()
})

it('draws known nodes and edges with a new theme', () => {
  let drawn: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 90, y: 40 } }
      ],
      edges: [{ id: 'e', source: 'a', target: 'b' }]
    },
    renderer: {
      mount: () => {},
      render: (snapshot) => {
        drawn = snapshot
      },
      resize: () => {},
      unmount: () => {},
      destroy: () => {}
    }
  })
  engine.mount({
    getBoundingClientRect: () => ({ width: 200, height: 200 })
  } as HTMLElement)
  for (const [fill, shape] of [
    ['#111111', 'line'],
    ['#222222', 'curve-vertical']
  ] as const) {
    engine.setTheme({ node: { fill }, edge: { stroke: fill, shape } })
    engine.render()
    expect(drawn!.nodes[0]!.style.fill).toBe(fill)
    expect(drawn!.edges[0]!.style).toMatchObject({ stroke: fill, shape })
  }
  engine.destroy()
})

it('measures nodes again when a theme changes their size', () => {
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }] }
  })
  const node = () => engine.createLayoutGeometry().nodes[0]
  const before = node()
  engine.setTheme({ backgroundColor: '#000000' })
  expect(node()).toEqual(before)
  engine.setTheme({ node: { radius: 90 } })
  expect(node()).not.toEqual(before)
})
