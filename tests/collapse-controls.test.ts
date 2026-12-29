// @vitest-environment happy-dom
import { createGroupControlLayer } from '@graphspotlight/engine'
import { describe, expect, it } from 'vitest'

/** The button of the closed group `b`, next to the open group `a`. */
function closedButton(x: number, y: number, size = 20): string {
  const node = (key: string, at: { x: number; y: number }, size = 20) => ({
    key,
    position: at,
    size: { width: size, height: size },
    style: { visible: true, opacity: 1, shape: 'ellipse' }
  })
  const group = (id: string, collapsed: boolean, key: string) => ({
    id,
    label: id,
    collapsed,
    sourceNodeKeys: ['one', 'two'],
    visibleNodeKeys: [key]
  })
  const closed = JSON.stringify(['graphora', 'group', 'b'])
  const layer = createGroupControlLayer({
    snapshot: () =>
      ({
        groups: [group('a', false, 'one'), group('b', true, closed)],
        provenance: { nodes: [] }
      }) as never,
    onToggle: () => undefined
  })
  const root = document.createElement('div')
  layer.mount(root, {
    viewport: { width: 400, height: 400, zoom: 1 },
    snapshot: {
      nodes: [node('one', { x: 100, y: 100 }), node(closed, { x, y }, size)],
      theme: { label: {}, edge: {}, backgroundColor: 'white' }
    },
    worldToScreen: (point: object) => point
  } as never)
  // The button of the open group covers 78 to 102 and 62 to 86.
  expect(root.children).toHaveLength(2)
  return root.querySelector<HTMLElement>('[aria-expanded=false]')!.style
    .transform
}

describe('buttons of groups next to each other', () => {
  it('moves the button of a closed group off the edge of another one', () => {
    // It would cover 56 to 80, so it moves 2 pixels to the left.
    expect(closedButton(51, 97)).toContain('translate(66px,80px)')
    // From below, 82 to 106, it moves down.
    expect(closedButton(73, 111)).toContain('translate(90px,98px)')
  })

  it('leaves buttons alone that are apart or far over each other', () => {
    expect(closedButton(40, 97)).toContain('translate(57px,80px)')
    expect(closedButton(70, 93)).toContain('translate(87px,76px)')
  })

  it('keeps the button of a node as small as on a phone', () => {
    expect(closedButton(200, 200, 8)).toContain('translate(214px,186px)')
  })
})
