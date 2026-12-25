// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphTimeline,
  createGraphEngine,
  startInitialLayout,
  type GraphEngine,
  type GraphTimelineHandle,
  type GraphTimelineOptions
} from '@graphspotlight/engine'
import {
  Graph,
  GraphTimeline,
  type GraphRef,
  type GraphTimelineRef
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'

interface Dated {
  readonly year?: number
  readonly until?: number
}
const team: RawGraph<Dated, Dated> = {
  nodes: [
    { id: 'ada', data: { year: 2001 }, position: { x: 0, y: 0 } },
    { id: 'bo', data: { year: 2003, until: 2006 }, position: { x: 90, y: 0 } },
    { id: 'cy', data: { year: 2005 }, position: { x: 0, y: 90 } },
    { id: 'office', position: { x: 90, y: 90 } }
  ],
  edges: [
    { id: 'ada-bo', source: 'ada', target: 'bo' },
    { id: 'ada-cy', source: 'ada', target: 'cy', data: { year: 2008 } }
  ]
}
const byYear: GraphTimelineOptions<Dated, Dated> = {
  nodeTime: ({ data }) => data?.year && { from: data.year, to: data.until },
  edgeTime: ({ data }) => data?.year
}

let frames: FrameRequestCallback[] = []
let now = 0
/** Runs animation frames for the given time. */
function pass(milliseconds: number) {
  for (const until = now + milliseconds; now < until;) {
    now += 20
    for (const callback of frames.splice(0)) callback(now)
  }
}
const items = <N, E>(engine: GraphEngine<N, E>) => {
  const { nodes, edges } = engine.viewSnapshot()
  return [...nodes, ...edges].map(({ id }) => id).join(' ')
}
const press = (target: Element, key: string) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  )

let host: HTMLElement
beforeEach(() => {
  frames = []
  now = 0
  // happy-dom has no Canvas. Any call and any property is fine here.
  const context: unknown = new Proxy(
    {},
    {
      get: (_, key) =>
        key === 'measureText'
          ? (text: string) => ({ width: text.length * 6 })
          : () => undefined,
      set: () => true
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as never
  )
  host = document.createElement('div')
  Object.defineProperties(host, {
    clientWidth: { value: 800 },
    clientHeight: { value: 600 }
  })
  document.body.append(host)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

describe('attachGraphTimeline', () => {
  let engine: GraphEngine<Dated, Dated>
  let timeline: GraphTimelineHandle<Dated, Dated>
  let element: HTMLElement
  const slider = () => element.querySelector('input')!
  const button = () => element.querySelector('button')!
  function attach(
    options: GraphTimelineOptions<Dated, Dated> = byYear,
    graph: RawGraph<Dated, Dated> = team
  ) {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      frames.push(callback)
    )
    vi.stubGlobal('cancelAnimationFrame', () => void frames.splice(0))
    engine = createGraphEngine({ graph, renderer: new CanvasGraphRenderer() })
    engine.mount(host)
    element = document.createElement('div')
    Object.defineProperty(element, 'offsetHeight', {
      value: 48,
      configurable: true
    })
    host.append(element)
    timeline = attachGraphTimeline(element, engine, options)
  }
  afterEach(() => engine.destroy())

  it('shows the items of one moment', () => {
    attach()
    expect(timeline.getTime()).toBe(2008)
    expect(items(engine)).toBe('ada cy office ada-cy')
    timeline.setTime(2003)
    // The edge has no time of its own, so it lives as long as both nodes.
    expect(items(engine)).toBe('ada bo office ada-bo')
    timeline.setTime(2006)
    expect(items(engine)).toBe('ada cy office')
    expect(slider().getAttribute('aria-valuetext')).toBe('2006')
    timeline()
    expect(items(engine)).toBe('ada bo cy office ada-bo ada-cy')
    expect(element.childElementCount).toBe(0)
  })

  it('takes the time of a node from its edges', () => {
    attach(
      { edgeTime: ({ data }) => data?.year },
      {
        nodes: ['a', 'b', 'c'].map((id, x) => ({ id, position: { x, y: 0 } })),
        edges: [
          { id: 'ab', source: 'a', target: 'b', data: { year: 1 } },
          { id: 'bc', source: 'b', target: 'c', data: { year: 5 } }
        ]
      }
    )
    timeline.setTime(1)
    expect(items(engine)).toBe('a b ab')
  })

  it('brings an item back that was gone for a while', () => {
    attach({
      nodeTime: ({ id }) =>
        id === 'ada' ? [{ from: 1, to: 2 }, { from: 3 }] : null
    })
    const seen = [1, 2, 3].map((time) => {
      timeline.setTime(time)
      return items(engine).includes('ada ')
    })
    expect(seen).toEqual([true, false, true])
  })

  it('plays from the start and stops at the end', () => {
    const times: number[] = []
    const playing: boolean[] = []
    let stoppedAt: number | null = null
    attach({
      ...byYear,
      playDurationMs: 7000,
      onTimeChange: (time) => times.push(time),
      onPlayingChange: (value) => {
        playing.push(value)
        if (!value) stoppedAt = timeline.getTime()
      }
    })
    button().click()
    expect(button().getAttribute('aria-label')).toBe('Pause')
    pass(1500)
    expect(timeline.getTime()).toBe(2002)
    pass(6000)
    expect(times).toEqual([2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008])
    expect(playing).toEqual([true, false])
    expect(stoppedAt).toBe(2008)
    expect(button().getAttribute('aria-label')).toBe('Play')
  })

  it('pauses with the graph, the label and the app at the same time', () => {
    let reported = 0
    attach({ ...byYear, step: 0.01, onTimeChange: (time) => (reported = time) })
    timeline.play()
    pass(3100)
    button().click()
    const time = 2001 + Number(slider().value) * 7
    expect(reported).toBeCloseTo(time, 1)
    expect(timeline.getTime()).toBe(reported)
    expect(timeline.isPlaying()).toBe(false)
  })

  it('moves by keyboard and in steps', () => {
    attach({ ...byYear, step: 2 })
    press(slider(), 'ArrowLeft')
    expect(timeline.getTime()).toBe(2006 - 1)
    press(slider(), 'PageDown')
    expect(timeline.getTime()).toBe(2001)
    slider().value = '0.4'
    slider().dispatchEvent(new Event('input'))
    expect(timeline.getTime()).toBe(2003)
  })

  it('stays at the end when live data arrives, and keeps an older moment', () => {
    attach()
    const add = (id: string, year: number) =>
      engine.store.addNode({ id, data: { year }, position: { x: 0, y: 0 } })
    add('di', 2010)
    expect(timeline.getTime()).toBe(2010)
    timeline.setTime(2004)
    add('ed', 2012)
    expect(timeline.getTime()).toBe(2004)
    expect(items(engine)).toBe('ada bo office ada-bo')
  })

  it('arranges the items of every time, and never moves them', async () => {
    attach(
      { ...byYear, defaultTime: 2001 },
      {
        ...team,
        nodes: team.nodes.map(({ id, data }) => ({ id, data }))
      }
    )
    expect(items(engine)).toBe('ada office')
    await startInitialLayout(engine)!.finished
    await Promise.resolve()
    expect(items(engine)).toBe('ada office')
    const placed = engine.snapshot().nodes.map(({ position }) => position)
    expect(placed).not.toContain(null)
    timeline.setTime(2005)
    expect(items(engine)).toContain('bo cy')
    expect(engine.snapshot().nodes.map(({ position }) => position)).toEqual(
      placed
    )
  })

  it('frames the items of every time, also when the layout ran before', async () => {
    attach()
    timeline()
    let height = 48
    Object.defineProperty(element, 'offsetHeight', { get: () => height })
    const places = [900, 0, 2700, 1200].map((x) => ({ x, y: x / 2 }))
    await engine.startLayout(
      {
        name: 'saved',
        run: () => ({
          positions: team.nodes.map(({ id }, i) => ({
            id,
            position: places[i]!
          }))
        })
      },
      { fitToView: { padding: 20 } }
    ).finished
    const expectAllInView = () => {
      const { center, zoom } = engine.getViewport()
      for (const { x, y } of places) {
        expect(Math.abs(x - center.x) * zoom).toBeLessThanOrEqual(400)
        expect((y - center.y) * zoom + 300).toBeGreaterThanOrEqual(0)
        expect((y - center.y) * zoom + 300).toBeLessThanOrEqual(600 - height)
      }
    }
    timeline = attachGraphTimeline(element, engine, {
      ...byYear,
      defaultTime: 2001
    })
    expect(items(engine)).toBe('ada office')
    expectAllInView()
    // For example, the text wraps on a narrow screen.
    height = 96
    timeline.update({ ...byYear, defaultTime: 2001 })
    expectAllInView()
    await Promise.resolve()
    expect(items(engine)).toBe('ada office')
    timeline()
    height = 0
    expectAllInView()
  })

  it('keeps fits clear of the timeline', () => {
    attach()
    const bottom = () => {
      const { center, zoom } = engine.fitToView({ padding: 20 })
      return (90 - center.y) * zoom + 300
    }
    expect(bottom()).toBeLessThanOrEqual(600 - 20 - 48)
    expect(host.style.getPropertyValue('--graphspotlight-bottom')).toBe('56px')
    timeline()
    expect(host.style.getPropertyValue('--graphspotlight-bottom')).toBe('')
    expect(bottom()).toBeCloseTo(580)
  })

  it('blends steps of the playback only', () => {
    const drawn: RenderSnapshot[] = []
    const render = CanvasGraphRenderer.prototype.render
    vi.spyOn(CanvasGraphRenderer.prototype, 'render').mockImplementation(
      function (this: CanvasGraphRenderer, snapshot, frame) {
        drawn.push(snapshot)
        render.call(this, snapshot, frame)
      }
    )
    attach()
    timeline.setTime(2001)
    engine.render()
    expect(drawn.at(-1)!.blend).toBeUndefined()
    timeline.play()
    pass(5000)
    engine.render()
    expect(drawn.at(-1)!.blend).toBe(true)
  })

  it('hides itself without times and names an invalid one', () => {
    attach({})
    expect(element.style.display).toBe('none')
    expect(timeline.getTime()).toBeNull()
    timeline.update(byYear)
    expect(element.style.display).toBe('flex')
    const errors: unknown[] = []
    timeline.update({
      nodeTime: () => new Date('soon'),
      onError: (error) => errors.push(error)
    })
    expect(String(errors[0])).toContain('The time of node "ada"')
    expect(items(engine)).toContain('bo')
  })

  it('shows days without a shift between time zones', () => {
    attach({
      nodeTime: ({ data }) => data?.year && new Date(`${data.year}-01-01`),
      defaultTime: new Date('2003-01-01')
    })
    expect(slider().getAttribute('aria-valuetext')).toContain('2003')
  })
})

describe('GraphTimeline in React', () => {
  it('works with one line inside Graph', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const graphRef = React.createRef<GraphRef<Dated, Dated>>()
    const timelineRef = React.createRef<GraphTimelineRef>()
    const times: number[] = []
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const render = () =>
      act(async () => {
        root.render(
          React.createElement(
            React.StrictMode,
            null,
            React.createElement(
              Graph<Dated, Dated>,
              { graph: team, ref: graphRef },
              React.createElement(GraphTimeline<Dated, Dated>, {
                ref: timelineRef,
                nodeTime: (node) => node.data?.year,
                onTimeChange: (time) => times.push(time)
              })
            )
          )
        )
        await new Promise((resolve) => setTimeout(resolve, 60))
      })
    await render()
    const engine = () => graphRef.current!.getEngine()!
    await act(async () => timelineRef.current!.setTime(2003))
    expect(items(engine())).toBe('ada bo office ada-bo')
    // New inline functions with the same result change nothing.
    const view = engine().viewSnapshot()
    await render()
    expect(engine().viewSnapshot()).toBe(view)
    expect(times).toEqual([2003])
    await act(async () => root.unmount())
  })
})
