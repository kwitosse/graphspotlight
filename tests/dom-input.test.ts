import { afterAll, describe, it, expect, vi } from 'vitest'
import { Window } from 'happy-dom'
import {
  attachGraphInput,
  isGraphInputTarget,
  isGraphWheelTarget,
  type GraphDomInputOptions
} from '@graphspotlight/interactions'
import {
  createViewport,
  DEFAULT_INTERACTION_RENDER_STATE,
  type PickResult
} from '@graphspotlight/renderer'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

const cssWindow = new Window()
afterAll(() => cssWindow.happyDOM.close())

class Surface extends EventTarget {
  style = cssWindow.document.createElement('div').style
  clientHeight = 300
  capture: number | null = null
  constructor() {
    super()
    this.style.setProperty('touch-action', 'pan-y', 'important')
  }
  getBoundingClientRect() {
    return { left: 0, top: 0 }
  }
  setPointerCapture(id: number) {
    this.capture = id
  }
  hasPointerCapture(id: number) {
    return this.capture === id
  }
  releasePointerCapture() {
    this.capture = null
  }
}
function setup(options: GraphDomInputOptions = {}) {
  const surface = new Surface()
  let viewport = createViewport({ width: 400, height: 300 })
  let interaction = DEFAULT_INTERACTION_RENDER_STATE
  const onClick = vi.fn()
  const dispose = attachGraphInput(
    surface as unknown as HTMLElement,
    {
      getViewport: () => viewport,
      setViewport: (next) => {
        viewport = next
      },
      getInteractionState: () => interaction,
      setInteractionState: (next) => {
        interaction = next
      },
      store: { updateNodePosition: vi.fn() }
    },
    {
      pick: (): PickResult => ({
        type: 'canvas',
        screenPoint: { x: 0, y: 0 },
        worldPoint: { x: 0, y: 0 }
      })
    },
    { onClick, ...options }
  )
  const send = (type: string, props: Record<string, unknown> = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      clientX: 100,
      clientY: 100,
      deltaY: 100,
      deltaMode: 0,
      ...props
    })
    surface.dispatchEvent(event)
    return event
  }
  return { surface, send, dispose, onClick, viewport: () => viewport }
}

describe('DOM graph input lifecycle', () => {
  it('syncs a live touch policy in both directions and restores the initial CSS', () => {
    let touchOwnership: 'page' | 'graph' = 'graph'
    let touch = true
    const policy = vi.fn(() => ({ touchOwnership, touch }))
    const input = setup({ policy })
    const style = input.surface.style
    expect(style.touchAction).toBe('none')

    touchOwnership = 'page'
    input.dispose.syncTouchAction()
    expect(style.touchAction).toBe('auto')
    expect(
      input.send('pointerdown', { pointerType: 'touch' }).defaultPrevented
    ).toBe(false)

    touchOwnership = 'graph'
    input.dispose.syncTouchAction()
    expect(style.touchAction).toBe('none')
    expect(
      input.send('pointerdown', { pointerType: 'touch' }).defaultPrevented
    ).toBe(true)
    input.send('pointerup', { pointerType: 'touch' })

    touch = false
    input.dispose.syncTouchAction()
    expect(style.touchAction).toBe('auto')
    input.dispose()
    expect(style.touchAction).toBe('pan-y')
    expect(style.getPropertyPriority('touch-action')).toBe('important')

    policy.mockClear()
    input.dispose.syncTouchAction()
    expect(policy).not.toHaveBeenCalled()
  })

  it('leaves a host touch-action override in place on sync and detach', () => {
    let touchOwnership: 'page' | 'graph' = 'graph'
    const input = setup({ policy: () => ({ touchOwnership }) })
    const style = input.surface.style
    style.setProperty('touch-action', 'none', 'important')
    touchOwnership = 'page'
    input.dispose.syncTouchAction()
    input.dispose()
    expect(style.touchAction).toBe('none')
    expect(style.getPropertyPriority('touch-action')).toBe('important')
  })

  it('abandons a touch context menu when the host detaches inside long press', () => {
    vi.useFakeTimers()
    try {
      const onContextMenu = vi.fn()
      const onLongPress = vi.fn(() => input.dispose())
      const input = setup({ onContextMenu, onLongPress })
      input.send('pointerdown', { pointerType: 'touch' })
      vi.advanceTimersByTime(600)
      expect(onLongPress).toHaveBeenCalledOnce()
      expect(onContextMenu).not.toHaveBeenCalled()
      expect(input.surface.capture).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('suppresses native focus only for an accepted right pointer when configured', () => {
    for (const focusOnPointerDown of [true, false]) {
      const input = setup({ rightButtonPan: true, focusOnPointerDown })
      const dispatch = (type: string, button: number) =>
        input.send(type, { pointerType: 'mouse', button })
      expect(dispatch('pointerdown', 2).defaultPrevented).toBe(
        !focusOnPointerDown
      )
      expect(input.surface.capture).toBeNull()
      dispatch('pointerup', 2)
      input.dispose()
    }
  })

  it('opens the menu after a click and a right-button pan', () => {
    const menu = vi.fn()
    const input = setup({ onContextMenu: menu, rightButtonPan: true })
    const left = { button: 0, pointerType: 'mouse', buttons: 1 }
    const right = { button: 2, pointerType: 'mouse', buttons: 2 }
    input.send('pointerdown', left)
    input.send('pointerup', { ...left, buttons: 0 })
    // The pan captures the same pointer as the click before it.
    input.send('pointerdown', right)
    input.send('pointermove', { ...right, clientX: 150 })
    input.send('pointerup', { ...right, buttons: 0, clientX: 150 })
    input.send('pointerdown', right)
    input.send('contextmenu', right)
    input.send('pointerup', { ...right, buttons: 0 })
    expect(menu).toHaveBeenCalledOnce()
    input.dispose()
  })

  it('reserves an early secondary menu and emits only a short press', () => {
    const menu = vi.fn()
    const input = setup({ onContextMenu: menu, rightButtonPan: true })
    const secondary = { button: 2, pointerType: 'mouse', buttons: 2 }
    try {
      input.send('pointerdown', secondary)
      expect(input.send('contextmenu', secondary).defaultPrevented).toBe(true)
      expect(menu).not.toHaveBeenCalled()
      input.send('pointerup', { ...secondary, buttons: 0 })
      expect(menu).toHaveBeenCalledOnce()
      expect(menu.mock.calls[0][0]).toMatchObject({
        type: 'canvas:context-menu',
        trigger: 'pointer'
      })
      input.send('pointerdown', secondary)
      input.send('contextmenu', secondary)
      input.send('pointermove', { ...secondary, clientX: 124 })
      input.send('pointerup', { ...secondary, buttons: 0 })
      expect(menu).toHaveBeenCalledOnce()
    } finally {
      input.dispose()
    }
  })

  it.each([false, true])(
    'lets a native secondary menu through when the host declines (pan=%s)',
    (rightButtonPan) => {
      const onContextMenu = vi.fn<() => boolean>(() => false)
      const input = setup({
        onContextMenu,
        rightButtonPan,
        contextMenuTiming: 'native'
      })
      const secondary = { button: 2, pointerType: 'mouse', buttons: 2 }
      try {
        input.send('pointerdown', secondary)
        expect(input.send('contextmenu', secondary).defaultPrevented).toBe(
          false
        )
        expect(onContextMenu).toHaveBeenCalledOnce()
        input.send('pointerup', { ...secondary, buttons: 0 })
        expect(input.send('contextmenu', secondary).defaultPrevented).toBe(
          false
        )
        expect(onContextMenu).toHaveBeenCalledOnce()

        input.send('pointerdown', secondary)
        onContextMenu.mockReturnValue(true)
        expect(input.send('contextmenu', secondary).defaultPrevented).toBe(true)
        input.send('pointermove', { ...secondary, clientX: 150 })
        input.send('pointerup', { ...secondary, buttons: 0 })
        expect(input.viewport().center.x).toBe(0)
        expect(onContextMenu).toHaveBeenCalledTimes(2)
        expect(input.surface.capture).toBeNull()

        input.send('pointerdown', secondary)
        input.send('pointercancel', secondary)
        expect(input.send('contextmenu', secondary).defaultPrevented).toBe(
          false
        )
        expect(onContextMenu).toHaveBeenCalledTimes(2)
      } finally {
        input.dispose()
      }
    }
  )

  it('keeps the pointer for a secondary pan, not for a menu', () => {
    const onContextMenu = vi.fn<() => boolean>(() => false)
    const input = setup({
      onContextMenu,
      rightButtonPan: true,
      contextMenuTiming: 'native'
    })
    const secondary = { button: 2, pointerType: 'mouse', buttons: 2 }
    const moved = { pointerType: 'mouse', button: -1, buttons: 0 }
    try {
      for (const opens of [false, true]) {
        onContextMenu.mockReturnValueOnce(opens)
        input.send('pointerdown', secondary)
        input.send('contextmenu', secondary)
        // WebKit reports no pointerup while a menu is open.
        expect(input.surface.capture).toBeNull()
        input.send('pointermove', moved)
      }
      input.send('pointerdown', { pointerType: 'mouse', buttons: 1 })
      input.send('pointerup', { pointerType: 'mouse', buttons: 0 })
      expect(input.onClick).toHaveBeenCalledOnce()

      input.send('pointerdown', secondary)
      input.send('pointermove', { ...secondary, clientX: 150 })
      expect(input.surface.capture).toBe(1)
      expect(input.viewport().center.x).toBe(-50)
      input.send('pointerup', { ...secondary, buttons: 0, clientX: 150 })
      expect(input.surface.capture).toBeNull()

      // A fast drag leaves the graph with its first movement.
      input.send('pointerdown', secondary)
      input.send('pointerleave', { ...secondary, clientX: 500 })
      expect(input.surface.capture).toBe(1)
    } finally {
      input.dispose()
    }
  })

  it('leaves an early touch menu native until the host opens its long-press menu', () => {
    vi.useFakeTimers()
    const onContextMenu = vi.fn<() => boolean>(() => false)
    const input = setup({ onContextMenu })
    const touch = { pointerType: 'touch' }
    try {
      input.send('pointerdown', touch)
      expect(input.send('contextmenu', touch).defaultPrevented).toBe(false)
      vi.advanceTimersByTime(600)
      expect(onContextMenu).toHaveBeenCalledOnce()
      expect(input.send('contextmenu', touch).defaultPrevented).toBe(false)
      input.send('pointercancel', touch)
      onContextMenu.mockReturnValue(true)
      input.send('pointerdown', touch)
      vi.advanceTimersByTime(600)
      expect(input.send('contextmenu', touch).defaultPrevented).toBe(true)
      expect(onContextMenu).toHaveBeenCalledTimes(2)
    } finally {
      input.dispose()
      vi.useRealTimers()
    }
  })

  it('leaves a declined keyboard menu native without redispatching it', () => {
    const onContextMenu = vi.fn<() => boolean>(() => false)
    const input = setup({ onContextMenu })
    try {
      expect(
        input.send('keydown', { key: 'ContextMenu' }).defaultPrevented
      ).toBe(false)
      expect(input.send('contextmenu').defaultPrevented).toBe(false)
      expect(onContextMenu).toHaveBeenCalledOnce()
    } finally {
      input.dispose()
    }
  })

  it('only suppresses an unreserved native menu when the host accepts it', () => {
    const menu = vi.fn<() => boolean | void>(() => false)
    let blocked = false
    const input = setup({
      onContextMenu: menu,
      contextMenuBlocked: () => blocked
    })
    const unconfigured = setup()
    try {
      expect(
        unconfigured.send('contextmenu', { button: 2 }).defaultPrevented
      ).toBe(false)
      expect(input.send('contextmenu', { button: 2 }).defaultPrevented).toBe(
        false
      )
      expect(menu).toHaveBeenCalledOnce()
      blocked = true
      expect(input.send('contextmenu', { button: 2 }).defaultPrevented).toBe(
        false
      )
      expect(menu).toHaveBeenCalledOnce()
      blocked = false
      input.send('pointerdown', { pointerType: 'mouse' })
      input.send('keydown', { key: 'ContextMenu' })
      input.send('contextmenu', { button: 2 })
      expect(menu).toHaveBeenCalledOnce()
      input.send('pointercancel')
      menu.mockImplementation(() => undefined)
      expect(input.send('contextmenu', { button: 2 }).defaultPrevented).toBe(
        false
      )
      menu.mockImplementation(() => true)
      expect(input.send('contextmenu', { button: 2 }).defaultPrevented).toBe(
        true
      )
    } finally {
      input.dispose()
      unconfigured.dispose()
    }
  })

  it('honors hosts that explicitly prevent the event without a return value', () => {
    const input = setup({
      onContextMenu: ({ nativeEvent }) => nativeEvent.preventDefault()
    })
    try {
      expect(input.send('contextmenu', { button: 2 }).defaultPrevented).toBe(
        true
      )
      expect(
        input.send('keydown', { key: 'ContextMenu' }).defaultPrevented
      ).toBe(true)
    } finally {
      input.dispose()
    }
  })

  it('accepts direct HTML canvases by DOM ownership and rejects overlays', async () => {
    const owner = new Window()
    try {
      const surface = owner.document.createElement('section')
      const direct = owner.document.createElement('canvas')
      const foreign = owner.document.createElementNS(
        'http://www.w3.org/2000/svg',
        'canvas'
      )
      const overlay = owner.document.createElement('div')
      const nested = owner.document.createElement('canvas')
      surface.append(direct, foreign, overlay)
      overlay.append(nested)

      const allowed = (target: unknown) =>
        isGraphInputTarget(
          surface as unknown as HTMLElement,
          target as EventTarget | null
        )
      expect(allowed(surface)).toBe(true)
      expect(allowed(direct)).toBe(true)
      expect(allowed(foreign)).toBe(false)
      expect(allowed(overlay)).toBe(false)
      expect(allowed(nested)).toBe(false)
      expect(allowed(owner.document)).toBe(false)
      expect(allowed(null)).toBe(false)
    } finally {
      await owner.happyDOM.close()
    }
  })

  it('accepts the canvases of a mounted WebGL renderer', async () => {
    const owner = new Window()
    // Both backends only need a 2D context that ignores every call.
    const context: object = new Proxy(() => context, {
      get: (_target, key) => (key === 'canvas' ? null : context),
      set: () => true
    })
    owner.HTMLCanvasElement.prototype.getContext = ((type: string) =>
      type === '2d' ? context : null) as never
    const renderer = createGraphRenderer({ renderer: 'webgl' })
    try {
      const surface = owner.document.createElement('div')
      const card = owner.document.createElement('div')
      surface.append(card)
      renderer.mount(surface as unknown as HTMLElement)
      const canvases = [...surface.querySelectorAll('canvas')]
      expect(canvases.length).toBeGreaterThanOrEqual(2)
      const accepted = (target: unknown) => [
        isGraphInputTarget(
          surface as unknown as HTMLElement,
          target as EventTarget
        ),
        isGraphWheelTarget(
          surface as unknown as HTMLElement,
          target as EventTarget
        )
      ]
      for (const canvas of canvases)
        expect(accepted(canvas)).toEqual([true, true])

      // A second graph inside a card keeps its input to itself.
      card.append(canvases[0].parentElement!)
      expect(accepted(canvases[0])).toEqual([false, false])
    } finally {
      renderer.destroy?.()
      await owner.happyDOM.close()
    }
  })

  it('pans without clicking, rejects secondary pointers and cancels capture', () => {
    const input = setup()
    input.send('pointerdown', { button: 2 })
    expect(input.surface.capture).toBeNull()
    input.send('pointerdown')
    input.send('pointermove', { pointerId: 2, clientX: 180 })
    expect(input.viewport().center.x).toBe(0)
    input.send('pointermove', { clientX: 150 })
    expect(input.viewport().center.x).toBe(-50)
    input.send('pointercancel')
    expect(input.surface.capture).toBeNull()
    input.send('pointerup')
    expect(input.onClick).not.toHaveBeenCalled()
    input.dispose()
  })

  it('zooms with wheel ownership and removes every listener on disposal', () => {
    const input = setup()
    expect(input.send('wheel').defaultPrevented).toBe(true)
    const zoom = input.viewport().zoom
    expect(zoom).toBeLessThan(1)
    input.dispose()
    expect(input.surface.style.touchAction).toBe('pan-y')
    expect(input.send('wheel').defaultPrevented).toBe(false)
    input.send('pointerdown')
    input.send('pointerup')
    expect(input.viewport().zoom).toBe(zoom)
    expect(input.onClick).not.toHaveBeenCalled()
  })

  it('reads the wheel unit before the compatibility delta', () => {
    const input = setup()
    const reads: string[] = []
    const event = new Event('wheel', { cancelable: true })
    Object.defineProperties(event, {
      clientX: { value: 100 },
      clientY: { value: 100 },
      deltaMode: {
        get() {
          reads.push('mode')
          return 1
        }
      },
      deltaY: {
        get() {
          reads.push('delta')
          return reads[0] === 'mode' ? -3 : -48
        }
      }
    })
    input.surface.dispatchEvent(event)
    expect(reads).toEqual(['mode', 'delta'])
    expect(input.viewport().zoom).toBeCloseTo(Math.exp(0.096))
    input.dispose()
  })
})

describe('focus ring of the browser', () => {
  function focusable(outlineStyle = 'auto') {
    const input = setup()
    const surface = input.surface as unknown as HTMLElement
    const focus = vi.fn()
    Object.assign(surface, {
      focus,
      ownerDocument: {
        defaultView: {
          navigator: { platform: 'Linux' },
          getComputedStyle: () => ({
            outlineStyle: surface.style.outlineStyle || outlineStyle
          })
        }
      }
    })
    const press = () => {
      input.send('pointerdown', { pointerType: 'mouse' })
      input.send('pointerup', { pointerType: 'mouse' })
    }
    return { ...input, focus, press, ring: () => surface.style.outlineStyle }
  }

  it('stays away after a mouse press and returns with the keyboard', () => {
    const { send, focus, press, ring, dispose } = focusable()
    press()
    expect(focus).toHaveBeenCalled()
    expect(ring()).toBe('none')
    send('keydown', { key: 'Shift' })
    expect(ring()).toBe('none')
    send('keydown', { key: 'ArrowRight' })
    expect(ring()).toBe('')
    press()
    press()
    expect(ring()).toBe('none')
    send('blur')
    expect(ring()).toBe('')
    dispose()
  })

  it('leaves a focus style of the application alone', () => {
    const { press, ring, dispose } = focusable('solid')
    press()
    expect(ring()).toBe('')
    dispose()
  })
})
