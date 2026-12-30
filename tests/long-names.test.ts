import { createGraphEngine } from '@graphspotlight/engine'
import {
  createViewport,
  type RenderLabel,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { describe, expect, it } from 'vitest'

const LONG =
  'International Holding Company for Agricultural Machines and Spare Parts Ltd.'

/** The style of the first name as a renderer gets it. */
function styleOf(
  label: string,
  style: Partial<RenderLabel['style']> = {}
): RenderLabel['style'] {
  let latest: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label, position: { x: 0, y: 0 } },
        { id: 'b', label, position: { x: 0, y: 200 } }
      ],
      edges: []
    },
    styleRules: { nodes: [{ id: 'all', appearance: { label: style } }] },
    viewport: createViewport({ width: 600, height: 400 }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => void (latest = snapshot),
      pick: () => null
    }
  })
  engine.render()
  engine.destroy()
  const [first, second] = latest!.labels
  // Equal names share a style, so that renderers can reuse their work.
  expect(second!.style).toBe(first!.style)
  return first!.style
}

describe('long names of nodes', () => {
  it('continue on the next line', () => {
    const { fontSize, maxLines, maxWidth } = styleOf(LONG)
    expect(maxLines).toBe(3)
    expect(maxWidth).toBe(fontSize * 18)
    expect(styleOf(LONG, { fontSize: 20 }).maxWidth).toBe(360)
  })

  it('leave names of usual length alone', () => {
    expect(styleOf('x'.repeat(48)).maxWidth).toBeUndefined()
    expect(styleOf('x'.repeat(49)).maxWidth).toBeDefined()
  })

  it('leave it to a style or text that says how', () => {
    expect(styleOf(LONG, { maxWidth: 500 })).toMatchObject({ maxWidth: 500 })
    expect(styleOf(LONG, { maxWidth: 500 }).maxLines).toBeUndefined()
    expect(styleOf(LONG, { maxLines: 1 }).maxWidth).toBeUndefined()
    expect(styleOf(LONG, { placement: 'inside' }).maxWidth).toBeUndefined()
    expect(styleOf(`${LONG}\n1\n2\n3`).maxWidth).toBeUndefined()
  })
})
