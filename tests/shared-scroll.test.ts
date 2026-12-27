import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import { Window } from 'happy-dom'
import {
  attachGraphInput,
  createGraphInputController,
  type GraphInputPolicy
} from '@graphspotlight/interactions'
import { loadSharedScroll } from '@graphspotlight/interactions/internal'
import {
  createViewport,
  DEFAULT_INTERACTION_RENDER_STATE,
  type PickResult
} from '@graphspotlight/renderer'

const canvas: PickResult = {
  type: 'canvas',
  screenPoint: { x: 0, y: 0 },
  worldPoint: { x: 0, y: 0 }
}
function host() {
  let viewport = createViewport({ width: 400, height: 300 })
  let interaction = DEFAULT_INTERACTION_RENDER_STATE
  return {
    getViewport: () => viewport,
    setViewport: (next: typeof viewport) => {
      viewport = next
    },
    getInteractionState: () => interaction,
    setInteractionState: (next: typeof interaction) => {
      interaction = next
    },
    store: { updateNodePosition: vi.fn() }
  }
}
const finger = (pointerId: number, x: number, isPrimary = pointerId === 1) => ({
  pointerId,
  point: { x, y: 150 },
  pointerType: 'touch',
  isPrimary
})

describe('shared scrolling with fingers', () => {
  const setup = () => {
    const graph = host()
    const onClick = vi.fn()
    const input = createGraphInputController(
      graph,
      { pick: () => canvas },
      { policy: { sharedScroll: true }, onClick }
    )
    return { graph, input, onClick }
  }

  it('leaves one finger to the page and still reports a tap', () => {
    const { graph, input, onClick } = setup()
    const before = graph.getViewport()
    expect(input.pointerDown(finger(1, 100))).toBe(false)
    expect(input.pointerMove(finger(1, 160))).toBe(false)
    expect(input.pointerUp(finger(1, 160))).toBe(false)
    expect(graph.getViewport()).toEqual(before)
    expect(onClick).not.toHaveBeenCalled()
    input.pointerDown(finger(1, 100))
    input.pointerUp(finger(1, 101))
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('moves and zooms with two fingers, from where the first one is now', () => {
    const { graph, input, onClick } = setup()
    const { zoom } = graph.getViewport()
    input.pointerDown(finger(1, 100))
    input.pointerMove(finger(1, 150))
    expect(input.pointerDown(finger(2, 250))).toBe(true)
    // The distance doubles from 100 to 200.
    expect(input.pointerMove(finger(2, 350))).toBe(true)
    expect(graph.getViewport().zoom).toBeCloseTo(zoom * 2)
    // The finger that stays keeps moving the graph.
    input.pointerUp(finger(2, 350))
    const before = graph.getViewport()
    input.pointerMove(finger(1, 180))
    expect(graph.getViewport()).not.toEqual(before)
    input.pointerUp(finger(1, 180))
    expect(onClick).not.toHaveBeenCalled()
    // The next single finger belongs to the page again.
    expect(input.pointerDown(finger(1, 100))).toBe(false)
  })

  it('ignores a second finger after the page took the first one', () => {
    const { graph, input } = setup()
    const before = graph.getViewport()
    input.pointerDown(finger(1, 100))
    input.pointerCancel(1)
    expect(input.pointerDown(finger(2, 200))).toBe(false)
    input.pointerMove(finger(2, 300))
    expect(graph.getViewport()).toEqual(before)
  })
})

describe('in the document', () => {
  beforeAll(loadSharedScroll)
  let window: Window
  beforeEach(() => {
    vi.useFakeTimers()
    window = new Window()
  })
  afterEach(() => {
    vi.useRealTimers()
    window.happyDOM.close()
  })
  const attach = (initial: GraphInputPolicy) => {
    let policy = initial
    const surface = window.document.createElement('div')
    window.document.body.append(surface)
    const graph = host()
    const element = surface as unknown as HTMLElement
    const input = attachGraphInput(
      element,
      graph,
      { pick: () => canvas },
      { policy: () => policy }
    )
    let time = 0
    const send = (type: string, props: Record<string, unknown> = {}) => {
      const event = new window.Event(type, { bubbles: true, cancelable: true })
      time += 1000
      for (const [key, value] of Object.entries({
        timeStamp: time,
        clientX: 100,
        clientY: 100,
        ...props
      }))
        Object.defineProperty(event, key, { value })
      surface.dispatchEvent(event)
      return event
    }
    const touches = (...xs: number[]) => ({
      touches: xs.map((clientX) => ({ target: surface, clientX, clientY: 9 }))
    })
    return {
      surface,
      graph,
      input,
      send,
      touches,
      hint: () =>
        surface.querySelector('.graphspotlight-scroll-hint')?.textContent,
      use(next: GraphInputPolicy) {
        policy = next
        input.syncTouchAction()
      }
    }
  }
  const wheel = { deltaMode: 0, deltaX: 0, deltaY: 100, wheelDeltaY: -120 }

  it('leaves the wheel to the page with a hint that goes away', () => {
    const { graph, send, hint, input, surface } = attach({ sharedScroll: true })
    const before = graph.getViewport()
    expect(surface.style.touchAction).toBe('pan-x pan-y')
    expect(send('wheel', wheel).defaultPrevented).toBe(false)
    expect(graph.getViewport()).toEqual(before)
    expect(hint()).toBe('Use Ctrl + scroll to zoom the graph')
    vi.advanceTimersByTime(1500)
    expect(hint()).toBeUndefined()
    send('wheel', wheel)
    expect(send('wheel', { ...wheel, ctrlKey: true }).defaultPrevented).toBe(
      true
    )
    expect(hint()).toBeUndefined()
    expect(graph.getViewport().zoom).not.toBe(before.zoom)
    send('wheel', wheel)
    input()
    expect(hint()).toBeUndefined()
  })

  it('keeps two fingers from the page until both are lifted', () => {
    const { send, touches, hint } = attach({
      sharedScroll: { touchHint: 'Zwei Finger', wheelHint: '' }
    })
    send('touchstart', touches(10))
    expect(send('touchmove', touches(12)).defaultPrevented).toBe(false)
    expect(hint()).toBeUndefined()
    expect(send('touchmove', touches(40)).defaultPrevented).toBe(false)
    expect(hint()).toBe('Zwei Finger')
    send('touchstart', touches(40, 90))
    expect(hint()).toBeUndefined()
    expect(send('touchmove', touches(40, 95)).defaultPrevented).toBe(true)
    send('touchend', touches(40))
    expect(send('touchmove', touches(60)).defaultPrevented).toBe(true)
    send('touchend', touches())
    send('touchstart', touches(10))
    expect(send('touchmove', touches(12)).defaultPrevented).toBe(false)
    send('wheel', wheel)
    expect(hint()).toBeUndefined()
  })

  it('follows a policy that changes', () => {
    const { send, hint, use, surface } = attach({})
    expect(surface.style.touchAction).toBe('none')
    expect(send('wheel', wheel).defaultPrevented).toBe(true)
    use({ sharedScroll: true })
    expect(surface.style.touchAction).toBe('pan-x pan-y')
    send('wheel', wheel)
    expect(hint()).toBeDefined()
    use({ touchOwnership: 'page' })
    expect(hint()).toBeUndefined()
    expect(surface.style.touchAction).toBe('auto')
  })

  it.each([
    ['a mouse wheel in Chrome', wheel, 'zoom'],
    [
      'a mouse wheel in Firefox',
      { deltaMode: 1, deltaX: 0, deltaY: 3 },
      'zoom'
    ],
    [
      'a trackpad in Chrome',
      { deltaMode: 0, deltaX: 0, deltaY: 4, wheelDeltaY: -12 },
      'pan'
    ],
    [
      'a sideways swipe',
      { deltaMode: 0, deltaX: 30, deltaY: 0, wheelDeltaX: -90 },
      'pan'
    ],
    [
      'a trackpad without notches',
      { deltaMode: 0, deltaX: 0, deltaY: 4 },
      'pan'
    ]
  ])('auto reads %s', (_name, event, action) => {
    const { graph, send } = attach({ wheelAction: 'auto' })
    const before = graph.getViewport()
    expect(send('wheel', event).defaultPrevented).toBe(true)
    const zoomed = graph.getViewport().zoom !== before.zoom
    expect(zoomed ? 'zoom' : 'pan').toBe(action)
    expect(graph.getViewport()).not.toEqual(before)
  })

  it('auto keeps one swipe a swipe when it gets fast', () => {
    const { graph, send } = attach({ wheelAction: 'auto' })
    const { zoom } = graph.getViewport()
    const step = (timeStamp: number, deltaY: number) =>
      send('wheel', {
        deltaMode: 0,
        deltaX: 0,
        deltaY,
        wheelDeltaY: -3 * deltaY,
        timeStamp
      })
    step(1, 3)
    step(17, 40)
    step(33, 80)
    expect(graph.getViewport().zoom).toBe(zoom)
  })
})
