import { expect, it } from 'vitest'
import {
  DEFAULT_RENDER_THEME,
  layoutLabelText,
  type PositionedRenderLabel
} from '@graphspotlight/renderer'
import { LabelSprites } from '../packages/renderer-webgl/src/label-sprites.js'

/** Accepts every call. Returns 1, which is truthy like any WebGL object. */
const anything = (own: object) =>
  new Proxy(own, {
    get: (target, key) => Reflect.get(target, key) ?? (() => 1),
    set: () => true
  })

const style = { ...DEFAULT_RENDER_THEME.label, visible: true }

function label(
  id: string,
  changes: Partial<PositionedRenderLabel> = {}
): PositionedRenderLabel {
  return {
    id,
    ownerType: 'node',
    ownerId: id,
    ownerKey: id,
    text: 'same',
    position: { x: 0, y: 0 },
    style,
    screenPoint: { x: 50, y: 50 },
    textLayout: layoutLabelText('same', style, () => ({ width: 30 })),
    haloWidth: 4,
    ...changes
  } as PositionedRenderLabel
}

it('shares a picture only between labels that look the same', () => {
  let drawn: number[] = []
  const gl = anything({
    ARRAY_BUFFER: 0,
    getAttribLocation: () => 1,
    bufferData(_: number, data: unknown, __: number, ___?: number, length = 0) {
      if (data instanceof Int16Array) drawn = [...data.subarray(0, length)]
    }
  }) as WebGL2RenderingContext
  const canvas = { getContext: () => anything({ canvas: {} }) }
  const document = { createElement: () => canvas } as unknown as Document
  const sprites = new LabelSprites(gl, document)
  const labels = [
    label('node'),
    label('other node'),
    // Its text is centered, while the one of a node hangs from the top.
    label('edge', { ownerType: 'edge' }),
    label('placed node', { layoutCenter: { x: 0, y: 0 } }),
    label('turned edge', { ownerType: 'edge', rotation: 1 }),
    label('halo', { haloWidth: 6 }),
    label('red', { style: { ...style, fill: '#ff0000' } })
  ]
  const pictures = () => {
    expect(sprites.paint(labels, 1, '#ffffff')).toBe(true)
    return labels.map((_, at) => drawn.slice(at * 6 + 2, at * 6 + 4).join())
  }
  const first = pictures()
  expect(first[1]).toBe(first[0])
  expect(first[3]).toBe(first[2])
  expect(new Set(first).size).toBe(5)
  // The second frame finds the same ones again.
  expect(pictures()).toEqual(first)

  // A label that becomes one of an edge keeps its layout.
  labels[0] = { ...labels[0], ownerType: 'edge' }
  expect(pictures()[0]).toBe(first[2])
})
