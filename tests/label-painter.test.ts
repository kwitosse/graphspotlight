import { describe, expect, it } from 'vitest'
import { drawLabels } from '@graphspotlight/renderer/internal'
import {
  DEFAULT_RENDER_THEME,
  layoutLabelText,
  type PositionedRenderLabel
} from '@graphspotlight/renderer'

type Matrix = [number, number, number, number, number, number]

/** Notes everything that decides how each call looks. */
class RecordingContext {
  readonly calls: unknown[][] = []
  saves = 0
  private stack: object[] = []
  private state = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '10px sans-serif',
    lineWidth: 1,
    lineJoin: 'miter',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    direction: 'inherit',
    matrix: [1, 0, 0, 1, 0, 0] as Matrix
  }
  constructor() {
    for (const key of Object.keys(this.state) as (keyof typeof this.state)[])
      if (key !== 'matrix')
        Object.defineProperty(this, key, {
          get: () => this.state[key],
          set: (value) => {
            // Like Canvas, keep the value before when one makes no sense.
            if (value !== 'nonsense')
              this.state = { ...this.state, [key]: value }
          }
        })
  }
  save() {
    this.saves++
    this.stack.push(this.state)
  }
  restore() {
    this.state = this.stack.pop() as typeof this.state
  }
  translate(x: number, y: number) {
    this.transform(1, 0, 0, 1, x, y)
  }
  rotate(angle: number) {
    const c = Math.cos(angle),
      s = Math.sin(angle)
    this.transform(c, s, -s, c, 0, 0)
  }
  scale(x: number, y: number) {
    this.transform(x, 0, 0, y, 0, 0)
  }
  getTransform() {
    return this.state.matrix
  }
  setTransform(matrix: Matrix) {
    this.state = { ...this.state, matrix }
  }
  private transform(...[a, b, c, d, e, f]: Matrix) {
    const [A, B, C, D, E, F] = this.state.matrix
    this.state = {
      ...this.state,
      matrix: [
        A * a + C * b,
        B * a + D * b,
        A * c + C * d,
        B * c + D * d,
        A * e + C * f + E,
        B * e + D * f + F
      ]
    }
  }
  private note(kind: string, text: string, x: number, y: number) {
    const { matrix, fillStyle, strokeStyle, lineWidth, lineJoin, ...type } =
      this.state
    const [a, b, c, d, e, f] = matrix
    const round = (value: number) => Math.round(value * 1e6) / 1e6 + 0
    this.calls.push([
      kind,
      text,
      round(a * x + c * y + e),
      round(b * x + d * y + f),
      ...[a, b, c, d].map(round),
      ...(kind.startsWith('stroke')
        ? [strokeStyle, lineWidth, lineJoin]
        : [fillStyle]),
      ...(kind.endsWith('Text') ? [type] : [])
    ])
  }
  fillText(text: string, x: number, y: number) {
    this.note('fillText', text, x, y)
  }
  strokeText(text: string, x: number, y: number) {
    this.note('strokeText', text, x, y)
  }
  fillRect(x: number, y: number, width: number, height: number) {
    this.note('fillRect', `${width} ${height}`, x, y)
  }
  strokeRect(x: number, y: number, width: number, height: number) {
    this.note('strokeRect', `${width} ${height}`, x, y)
  }
}

function label(
  text: string,
  style: Partial<PositionedRenderLabel['style']> = {},
  rest: Partial<PositionedRenderLabel> = {}
): PositionedRenderLabel {
  const resolved = { ...DEFAULT_RENDER_THEME.label, ...style }
  return {
    id: text,
    ownerType: 'node',
    ownerId: text,
    ownerKey: text,
    text,
    position: { x: 0, y: 0 },
    style: resolved,
    screenPoint: { x: 10 * text.length, y: 20 },
    textLayout: layoutLabelText(text, resolved, (line) => ({
      width: line.length * 6
    })),
    ...rest
  }
}

const labels = [
  label('plain'),
  label('turned', {}, { rotation: 0.7, ownerType: 'edge' }),
  label(
    'boxed',
    {
      backgroundFill: '#fef3c7',
      backgroundStroke: '#d97706',
      backgroundPadding: 4
    },
    { backgroundStrokeWidth: 2 }
  ),
  label('unknown color', { fill: 'nonsense' }),
  label('two\nlines', { fontSize: 20, fill: '#dc2626' }),
  label('scaled', { fontSize: 24 }, { authoredFontSize: 12 }),
  label(
    'scaled and turned',
    { fontSize: 6 },
    { authoredFontSize: 12, rotation: -1.2, haloWidth: 0 }
  ),
  label('שלום', { fontWeight: 700 }),
  label('hidden', { visible: false }),
  label('plain again')
]

function draw(groups: readonly (readonly PositionedRenderLabel[])[]) {
  const context = new RecordingContext()
  for (const group of groups)
    drawLabels(
      context as unknown as CanvasRenderingContext2D,
      group,
      ({ id }) => (id === 'turned' ? '#e2e8f0' : '#ffffff')
    )
  return context
}

describe('drawing many labels', () => {
  it('draws each label as if it were alone, in any order', () => {
    for (const order of [labels, [...labels].reverse()]) {
      const together = draw([order])
      expect(together.calls).toEqual(draw(order.map((one) => [one])).calls)
      expect(together.calls.length).toBeGreaterThan(15)
      expect(together.saves).toBe(1)
    }
  })

  it('does not add up rounding errors of many scaled and turned labels', () => {
    const many = Array.from({ length: 1000 }, (_, index) =>
      label(
        `${index}`,
        { fontSize: 7 + (index % 13) / 3 },
        { authoredFontSize: 12, rotation: (index % 7) / 5 }
      )
    )
    const end = label('end')
    const context = new RecordingContext()
    context.scale(1.1, 1.1)
    context.translate(0.3, 0.7)
    const base = context.getTransform()
    let last: unknown
    context.fillText = (text) => {
      if (text === 'end') last = context.getTransform()
    }
    drawLabels(
      context as unknown as CanvasRenderingContext2D,
      [...many, end],
      () => '#ffffff'
    )
    expect(last).toEqual(base)
  })

  it('leaves the canvas as it was', () => {
    const context = draw([labels])
    context.fillText('after', 1, 2)
    expect(context.calls.at(-1)).toEqual(
      (() => {
        const fresh = new RecordingContext()
        fresh.fillText('after', 1, 2)
        return fresh.calls[0]
      })()
    )
  })
})
