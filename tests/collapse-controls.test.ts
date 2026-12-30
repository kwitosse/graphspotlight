// @vitest-environment happy-dom
import { createGroupControlLayer } from '@graphspotlight/engine'
import { beforeAll, describe, expect, it, vi } from 'vitest'

/** The button of the closed group `b`, next to the open group `a`. */
function closedButton(
  x: number,
  y: number,
  size = 20,
  invalidate = () => {}
): string {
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
      edges: [],
      labels: [],
      interaction: { selectedNodeIds: [] },
      theme: { label: {}, edge: {}, backgroundColor: 'white' }
    },
    worldToScreen: (point: object) => point,
    invalidate
  } as never)
  // The button of the open group covers 78 to 102 and 62 to 86.
  expect(root.children).toHaveLength(2)
  return root.querySelector<HTMLElement>('[aria-expanded=false]')!.style
    .transform
}

// The part that finds free places loads with the first button.
beforeAll(async () => {
  const invalidate = vi.fn()
  closedButton(51, 97, 20, invalidate)
  await vi.waitFor(() => expect(invalidate).toHaveBeenCalledOnce())
})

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

describe('buttons of closed groups and names', () => {
  /** The button of a closed group at 100, 100 with names of nodes around it. */
  function button(
    names: readonly (readonly [x: number, y: number])[],
    { selected = false, inside = false } = {}
  ) {
    const key = JSON.stringify(['graphora', 'group', 'g'])
    const nodes = [[100, 100] as const, ...names].map(([x, y], index) => ({
      id: index ? `n${index}` : key,
      key: index ? `n${index}` : key,
      position: { x, y },
      size: { width: 20, height: 20 },
      style: { visible: true, opacity: 1, shape: 'ellipse', strokeWidth: 0 }
    }))
    const layer = createGroupControlLayer({
      snapshot: () =>
        ({
          groups: [
            {
              id: 'g',
              label: 'Group',
              collapsed: true,
              sourceNodeKeys: Array.from({ length: 12 }, String),
              visibleNodeKeys: [key]
            }
          ],
          provenance: { nodes: [] }
        }) as never,
      onToggle: () => undefined
    })
    const root = document.createElement('div')
    layer.mount(root, {
      viewport: { width: 400, height: 400, zoom: 1 },
      snapshot: {
        nodes,
        edges: [],
        labels: nodes.map((node) => ({
          ownerType: 'node',
          ownerKey: node.key,
          text: 'names',
          style: { fontSize: 12, ...(inside && { placement: 'inside' }) }
        })),
        interaction: { selectedNodeIds: selected ? [key] : [] },
        theme: { label: {}, edge: {}, backgroundColor: 'white' }
      },
      worldToScreen: (point: object) => point
    } as never)
    const found = root.querySelector('button')
    return (
      found && {
        x: Number(/translate\((\d+)px/.exec(found.style.transform)![1]),
        text: found.textContent,
        title: found.title,
        name: found.getAttribute('aria-label')
      }
    )
  }
  // A name is 36 wide with its margin, from 19 to 37 below its node.
  const right = [130, 58] as const
  const left = [70, 58] as const

  it('stay at the right when no name is there', () => {
    const plain = { x: 117, text: '+12', title: '', name: 'Group +12' }
    expect(button([])).toEqual(plain)
    expect(button([[200, 58]])).toEqual(plain)
    // Names inside of their nodes are not below them.
    expect(button([right], { inside: true })).toEqual(plain)
  })

  it('go to the left when a name is at the right', () => {
    expect(button([right])).toMatchObject({ x: 83, text: '+12' })
  })

  it('show only the sign where the number has no room', () => {
    expect(button([[146, 58], left])).toEqual({
      x: 117,
      text: '+',
      title: '+12',
      name: 'Group +12'
    })
  })

  it('leave the names readable, unless the group is selected', () => {
    expect(button([right, left])).toBeNull()
    expect(button([right, left], { selected: true })).toMatchObject({
      text: '+'
    })
  })
})
