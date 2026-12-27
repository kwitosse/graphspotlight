import type { GraphLayerContext } from '@graphspotlight/renderer'
import { expect, it } from 'vitest'

import { createClusterNames } from '../apps/storybook/src/recipes/cluster-names'

const node = (x: number, team: string, visible = true) => ({
  position: { x, y: 0 },
  data: { team },
  style: { visible }
})

/** The names in an SVG export at a zoom level. */
function namesAt(zoom: number, nodes: ReturnType<typeof node>[]) {
  const layer = createClusterNames<{ team: string }>({
    nameOf: ({ data }) => data?.team,
    belowZoom: 1
  })
  const context = {
    snapshot: {
      nodes,
      theme: { label: { fontFamily: 'sans-serif', fill: '#000' } }
    },
    viewport: { zoom }
  } as unknown as GraphLayerContext<{ team: string }>
  return layer.svg!(context).map((text) =>
    text.type === 'text'
      ? [text.text, text.x, text.fontSize, text.opacity]
      : text.type
  )
}

it('names each cluster at the middle of its nodes, only from far away', () => {
  const nodes = [
    node(-400, 'North'),
    node(-200, 'North'),
    node(300, 'South'),
    node(9000, 'South', false)
  ]
  expect(namesAt(0.5, nodes)).toEqual([
    ['North', -300, 48, 1],
    ['South', 300, 48, 1]
  ])
  expect(namesAt(0.9, nodes)[0]![3]).toBeCloseTo(0.5)
  expect(namesAt(1, nodes)).toEqual([])
})

it('keeps the name of the larger cluster where two would overlap', () => {
  const nodes = [node(0, 'Small'), node(20, 'Large'), node(40, 'Large')]
  expect(namesAt(0.5, nodes).map(([text]) => text)).toEqual(['Large'])
})
