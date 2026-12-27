// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  recordGraphInput,
  replayGraphInput,
  type InputTrace
} from '../apps/storybook/src/recipes/input-trace.js'

const secret = 'CONFIDENTIAL'
const graph = (dx = 0): RawGraph => ({
  nodes: [
    { id: `${secret}-a`, label: secret, position: { x: -50 + dx, y: 0 } },
    {
      id: `${secret}-b`,
      attributes: { note: secret },
      position: { x: 0, y: 0 }
    },
    { id: `${secret}-c`, data: { secret }, position: { x: 50, y: 0 } }
  ],
  edges: [
    { source: `${secret}-a`, target: `${secret}-b`, label: secret },
    { source: `${secret}-b`, target: `${secret}-c` }
  ]
})

const create = (
  source: RawGraph,
  view = { width: 400, height: 300, x: 0, y: 0, zoom: 1 }
) => {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: source,
    renderer,
    viewport: {
      width: view.width,
      height: view.height,
      center: { x: view.x, y: view.y },
      zoom: view.zoom,
      minZoom: 0.1,
      maxZoom: 4
    }
  })
  return { engine, renderer }
}
const surface = () => {
  const element = document.createElement('div')
  element.setPointerCapture = () => {}
  document.body.append(element)
  return element
}
afterEach(() => {
  document.body.innerHTML = ''
})

async function record(
  during: (recorder: ReturnType<typeof recordGraphInput>) => void,
  options: Parameters<typeof recordGraphInput>[3] = {}
) {
  const element = surface()
  const { engine, renderer } = create(graph())
  const recorder = recordGraphInput(element, engine, renderer, options)
  const send = async (type: string, x: number, y: number) => {
    element.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: x,
        clientY: y
      })
    )
    await Promise.resolve()
  }
  await send('pointerdown', 100, 60)
  await send('pointermove', 180, 200)
  during(recorder)
  await send('pointermove', 220, 240)
  await send('pointerup', 220, 240)
  const trace = recorder.trace()
  const selected = engine.getInteractionState().selectedNodeIds
  recorder.dispose()
  engine.destroy()
  return { trace, selected }
}
const results = (trace: InputTrace) =>
  trace.steps.flatMap((step) =>
    step.kind === 'result'
      ? [
          `${step.of} ${step.value}` +
            ('nodes' in step && step.nodes ? ` ${step.nodes.join()}` : '') +
            ('current' in step ? ` ${step.current}` : '')
        ]
      : []
  )

describe('input trace', () => {
  it('shows a compatible update wait for the end of the selection', async () => {
    const { trace } = await record((recorder) => recorder.updateGraph(graph(4)))
    expect(results(trace)).toEqual([
      'region started',
      'update deferred',
      'callback returned',
      'region proposed n1,n2 true',
      'region invalidated false',
      'graph published false'
    ])
    const replayed = await replayGraphInput(trace, surface(), create)
    expect(replayed).toEqual(trace)
  })

  it('shows a replacement cancel the selection and leave nothing', async () => {
    const { trace, selected } = await record((recorder) =>
      recorder.updateGraph(graph(4), 'replace')
    )
    expect(results(trace)).toEqual([
      'region started',
      'region cancelled',
      'graph published',
      'update applied'
    ])
    expect(selected).toEqual([])
    const replayed = await replayGraphInput(trace, surface(), create)
    expect(replayed).toEqual(trace)
    expect(await replayGraphInput(trace, surface(), create)).toEqual(replayed)
  })

  it('writes no names, data or error texts', async () => {
    const element = surface()
    const { engine, renderer } = create(graph())
    const recorder = recordGraphInput(element, engine, renderer, {
      onSelectionChange() {
        throw new Error(secret)
      }
    })
    const errors: unknown[] = []
    const send = (type: string, x: number, y: number) => {
      try {
        element.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true,
            buttons: type === 'pointerup' ? 0 : 1,
            clientX: x,
            clientY: y
          })
        )
      } catch (error) {
        errors.push(error)
      }
    }
    send('pointerdown', 100, 60)
    send('pointermove', 220, 240)
    send('pointerup', 220, 240)
    const trace = recorder.trace()
    expect(results(trace)).toContain('callback threw')
    expect(JSON.stringify(trace)).not.toContain(secret)
    recorder.dispose()
    engine.destroy()
  })

  it('marks lost steps and refuses to replay them', async () => {
    const { trace } = await record(() => {}, { maxSteps: 3 })
    expect(trace.steps.map(({ n }) => n)).toEqual([1, 2, 3])
    expect(trace.lost).toBeGreaterThan(0)
    await expect(replayGraphInput(trace, surface(), create)).rejects.toThrow(
      /incomplete/
    )
  })
})
