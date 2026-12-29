import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  type GraphEngine,
  type GraphStyleRules
} from '@graphspotlight/engine'
import {
  createLabelParts,
  createViewport,
  DEFAULT_RENDER_THEME,
  labelPartAt,
  layoutLabelText,
  type LabelHit,
  type RenderSnapshot,
  type LabelPart,
  type LabelStyleInput
} from '@graphspotlight/renderer'

/** Letters are as wide as half their font size, bold ones as three quarters. */
const layout = (parts: readonly LabelPart[], style: LabelStyleInput = {}) =>
  layoutLabelText(
    'The label of the node',
    {
      ...DEFAULT_RENDER_THEME.label,
      fontSize: 10,
      fontWeight: '400',
      ...style,
      parts: createLabelParts(parts)
    },
    (text, own) => ({
      width:
        Array.from(text).length *
        (own?.fontSize ?? 10) *
        (own?.fontWeight === '700' ? 0.75 : 0.5)
    })
  )
const texts = (lines: ReturnType<typeof layout>['lines']) => {
  const rows = new Map<number, string[]>()
  for (const { text, baseline } of lines) {
    const row = rows.get(baseline) ?? []
    row.push(text)
    rows.set(baseline, row)
  }
  return [...rows.values()]
}

describe('Label parts', () => {
  it('puts parts side by side, each with its own width', () => {
    const { lines, fullText, width } = layout([
      { text: 'Stock ', fontWeight: '700' },
      { text: '42', color: 'green', size: 2 }
    ])
    expect(fullText).toBe('Stock 42')
    expect(lines.map(({ text, width }) => [text, width])).toEqual([
      ['Stock ', 45],
      ['42', 20]
    ])
    const [first, second] = lines
    expect(first.x + first.width / 2).toBeCloseTo(second.x - second.width / 2)
    expect(first.x - first.width / 2).toBeCloseTo(-65 / 2)
    expect(first.baseline).toBe(second.baseline)
    expect(second.part).toMatchObject({ color: 'green', size: 2 })
    expect(width).toBeGreaterThanOrEqual(65)
  })

  it('gives a line with large text more room', () => {
    const small = layout([{ text: 'a\nb\nc' }])
    const large = layout([
      { text: 'a\n' },
      { text: 'b\n', size: 3 },
      { text: 'c' }
    ])
    const gaps = ({ lines }: typeof small) => [
      lines[1].baseline - lines[0].baseline,
      lines[2].baseline - lines[1].baseline
    ]
    expect(gaps(small)).toEqual([12, 12].map((gap) => expect.closeTo(gap)))
    expect(gaps(large)[0]).toBeGreaterThan(24)
    expect(large.height).toBeGreaterThan(small.height + 20)
  })

  it('breaks lines between words, also where a part ends', () => {
    const { lines, truncated } = layout(
      [{ text: 'Main ', fontWeight: '700' }, { text: 'office in Paris' }],
      { maxWidth: 60 }
    )
    expect(texts(lines)).toEqual([['Main'], ['office in'], ['Paris']])
    expect(truncated).toBe(false)
  })

  it('does not break a word that has two parts', () => {
    const { lines } = layout(
      [{ text: 'very long: micro' }, { text: 'service', color: 'red' }],
      { maxWidth: 65 }
    )
    expect(texts(lines)).toEqual([['very long:'], ['micro', 'service']])
  })

  it('breaks Chinese text and cuts the last line', () => {
    const { lines, truncated } = layout(
      [{ text: '北京', fontWeight: '700' }, { text: '市朝阳区建国路八十八号' }],
      { maxWidth: 26, maxLines: 2 }
    )
    expect(texts(lines)).toEqual([['北京', '市朝'], ['阳区建国…']])
    expect(truncated).toBe(true)
  })

  it('orders parts from right to left in Arabic and Hebrew labels', () => {
    /** The texts from left to right, without the marks for the direction. */
    const order = (...texts: string[]) =>
      [...layout(texts.map((text) => ({ text }))).lines]
        .sort((a, b) => a.x - b.x)
        .map(({ text }) => text.replace(/[\u2066-\u2069]/g, ''))
    expect(order('متجر ', 'القاهرة')).toEqual(['القاهرة', ' ', 'متجر'])
    expect(order('שלום ', 'ACME ', 'GmbH')).toEqual([
      'ACME',
      ' ',
      'GmbH',
      ' ',
      'שלום'
    ])
    expect(order('Shop: ', 'שלום ', 'עולם', ' 24')).toEqual([
      'Shop:',
      ' ',
      '24',
      ' ',
      'עולם',
      ' ',
      'שלום'
    ])
  })

  it('draws parts as text, never as markup', () => {
    const engine = create(
      rules([{ text: '<img src=x>', fontWeight: '700', color: '#a00' }])
    )
    expect(engine.snapshot().nodes[0].label).toBe('a')
    engine.destroy()
  })

  it('makes a node with fitLabel as large as its parts', () => {
    const size = (parts: readonly LabelPart[]) => {
      const engine = create(
        rules(parts, { shape: 'rounded-rect', fitLabel: true })
      )
      const { width, height } = frameOf(engine).nodes[0].size
      engine.destroy()
      return { width, height }
    }
    const short = size([{ text: 'Shop' }])
    const long = size([
      { text: 'Shop' },
      { text: '\nwith a long second line', size: 0.8 }
    ])
    expect(long.width).toBeGreaterThan(short.width + 40)
    expect(long.height).toBeGreaterThan(short.height + 5)
  })

  it('uses one color in faded labels and on another background', () => {
    const engine = create(
      rules([{ text: 'Name ' }, { text: '3', color: 'red' }])
    )
    const colors = () =>
      frameOf(engine).labels.map(({ style }) => style.parts!.parts[1].color)
    expect(colors()).toEqual(['red', 'red'])
    engine.setInteractionState({ highlightedNodeIds: ['a'] })
    expect(colors()).toEqual(['red', undefined])
    // On another background the color could be unreadable.
    engine.setInteractionState({ selectedNodeIds: ['a'] })
    expect(colors()).toEqual(['red', 'red'])
    engine.setInteractionStyles({
      selection: { label: { backgroundFill: 'red' } }
    })
    expect(colors()).toEqual([undefined, 'red'])
    engine.destroy()
  })

  it('finds the part under the pointer', () => {
    const textLayout = layout([
      { text: 'Order 7 ' },
      { text: 'Open', color: 'blue' }
    ])
    const label = {
      style: { fontSize: 10 },
      screenCenter: { x: 200, y: 100 },
      textLayout
    } as unknown as LabelHit
    expect(labelPartAt(label, { x: 175, y: 100 })?.text).toBe('Order 7 ')
    expect(labelPartAt(label, { x: 225, y: 100 })?.text).toBe('Open')
    expect(labelPartAt(label, { x: 225, y: 130 })).toBeUndefined()
  })

  it('gives the text and the parts back', () => {
    const { text, parts } = createLabelParts([
      { text: 'Emma' },
      { text: '\n12 left', color: 'green' }
    ])
    expect(text).toBe('Emma\n12 left')
    expect(parts.map(({ color }) => color)).toEqual([undefined, 'green'])
  })

  it('explains wrong parts', () => {
    expect(() =>
      createLabelParts([{ text: 'a', bold: true } as LabelPart])
    ).toThrow('Part 1 of a label has the unknown key "bold"')
    expect(() => createLabelParts([{ text: 'a', size: 9 }])).toThrow(
      'between 0.25 and 4'
    )
  })
})

const frames = new WeakMap<GraphEngine, () => RenderSnapshot>()
/** What the engine gives to its renderer. */
function frameOf(engine: GraphEngine): RenderSnapshot {
  engine.render()
  return frames.get(engine)!()
}

function create(styleRules: GraphStyleRules): GraphEngine {
  let frame: RenderSnapshot | undefined
  const engine = createGraphEngine({
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render: (next) => void (frame = next as RenderSnapshot)
    },
    viewport: createViewport({ width: 800, height: 600 }),
    graph: {
      nodes: ['a', 'b'].map((id, at) => ({
        id,
        label: id,
        position: { x: at * 100, y: 0 }
      }))
    },
    styleRules
  })
  // In Storybook these tests run in a browser, which observes the size.
  engine.mount(
    typeof document === 'undefined'
      ? ({} as HTMLElement)
      : document.createElement('div')
  )
  frames.set(engine, () => frame!)
  return engine
}

function rules(parts: readonly LabelPart[], node = {}): GraphStyleRules {
  return {
    nodes: [
      {
        id: 'parts',
        appearance: () => ({ node, label: { parts: createLabelParts(parts) } })
      }
    ]
  }
}
