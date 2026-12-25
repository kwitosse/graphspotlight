import { createGraphEngine } from '@graphspotlight/engine'
import type { AdditionalLabel } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport
} from '@graphspotlight/renderer'
import type { CanvasGraphLayer } from '@graphspotlight/renderer'
import { edges, frames, mapPalette, services } from './commerce-map.js'
import type { Service } from './commerce-map.js'

const byId = new Map(services.map((service) => [service.id, service]))

/** A request that starts in the shop reaches the services in this order. */
const tour = [
  'checkout',
  'payments',
  'inventory',
  'orders',
  'shipping',
  'notify',
  'api',
  'search'
]

/** Direct callers, direct calls and the shortest way there from the shop. */
function callsOf(id: string) {
  const came = new Map<string, string>()
  const queue = ['storefront']
  for (const at of queue)
    for (const { source, target } of edges)
      if (source === at && !came.has(target)) {
        came.set(target, source)
        queue.push(target)
      }
  const lit = new Set<string>()
  for (let at = id, from = came.get(at); from; at = from, from = came.get(at))
    lit.add(`${from}-${at}`)
  const callers = edges.filter(({ target }) => target === id)
  const calls = edges.filter(({ source }) => source === id)
  for (const edge of [...callers, ...calls]) lit.add(edge.id)
  return {
    callers: callers.map(({ source }) => source),
    calls: calls.map(({ target }) => target),
    edges: edges.filter((edge) => lit.has(edge.id))
  }
}

export interface HeroElements {
  readonly container: HTMLElement
  readonly picker: HTMLSelectElement
  readonly name: HTMLElement
  readonly about: HTMLElement
  readonly calls: HTMLElement
  readonly tour: HTMLButtonElement
}

export function mountHeroGraph(elements: HeroElements) {
  const { container, picker } = elements
  const cleanups: (() => void)[] = []
  let disposed = false
  function dispose(): void {
    disposed = true
    for (const cleanup of cleanups.splice(0).reverse()) {
      try {
        cleanup()
      } catch {
        // Continue releasing other owners even if one cleanup fails.
      }
    }
  }

  try {
    const still = matchMedia('(prefers-reduced-motion: reduce)')
    let paint = mapPalette()
    let selected = tour[0]
    // The ring around the chosen service opens in a moment.
    let ring = 1
    let frame = 0

    // Flat discs instead of blurred shadows: moving dots repaint every frame.
    const backdrop: CanvasGraphLayer = {
      id: 'hero-backdrop',
      type: 'canvas',
      order: 'background',
      coordinates: 'screen',
      draw(context, { snapshot, viewport, worldToScreen }) {
        context.save()
        context.fillStyle = paint.grid
        context.beginPath()
        for (let x = 10; x < viewport.width; x += 20)
          for (let y = 10; y < viewport.height; y += 20)
            context.rect(x - 0.75, y - 0.75, 1.5, 1.5)
        context.fill()
        const disc = (x: number, y: number, radius: number, fill: string) => {
          context.beginPath()
          context.arc(x, y, radius, 0, 2 * Math.PI)
          context.fillStyle = fill
          context.fill()
        }
        for (const node of snapshot.nodes) {
          const { x, y } = worldToScreen(node.position)
          const radius = node.radius * viewport.zoom
          // Hides the grid behind the ring.
          disc(x, y, radius + 5, paint.page)
          disc(x, y, radius + 5, `${node.style.fill}24`)
          if (node.id !== selected) continue
          disc(x, y, radius + 5 + 15 * ring, `${paint.path}1f`)
          disc(x, y, radius + 3 + 6 * ring, paint.halo)
          context.strokeStyle = paint.path
          context.lineWidth = 1.75
          context.stroke()
        }
        context.restore()
      }
    }

    const symbols = new Map(
      services.map(({ id, symbol }) => [id, new Path2D(symbol)])
    )
    const icons: CanvasGraphLayer = {
      id: 'hero-icons',
      type: 'canvas',
      order: 'decoration',
      coordinates: 'world',
      draw(context, { snapshot }) {
        for (const node of snapshot.nodes) {
          context.save()
          context.translate(node.position.x, node.position.y)
          const scale = node.radius / 11
          context.scale(scale, scale)
          context.globalAlpha = node.style.opacity
          context.strokeStyle = '#fff'
          context.lineWidth = 1.1
          context.lineJoin = context.lineCap = 'round'
          context.stroke(symbols.get(String(node.id))!)
          context.restore()
        }
      }
    }

    const renderer = new CanvasGraphRenderer({
      labels: { mode: 'all', nodeGap: 0, haloWidth: 0 }
    })
    renderer.addLayer(backdrop)
    renderer.addLayer(icons)

    const layoutFor = (width: number): 'wide' | 'tall' =>
      width < 480 ? 'tall' : 'wide'
    let layout = layoutFor(container.clientWidth)
    const positions = () =>
      services.map((service) => ({
        id: service.id,
        position: { x: service[layout][0], y: service[layout][1] }
      }))
    const interactions = () => ({
      highlight: {
        node: { stroke: paint.outline, strokeWidth: 3 },
        edge: { stroke: paint.path, strokeWidth: 3 },
        label: { fill: paint.text }
      },
      dimmed: {
        node: { opacity: 0.7 },
        edge: { opacity: 1 },
        label: { fill: paint.muted }
      },
      selection: {
        node: { stroke: paint.outline, strokeWidth: 3 },
        label: { fill: paint.path }
      }
    })
    const colors = () => ({
      nodes: [
        { id: 'service', appearance: { node: { stroke: paint.outline } } }
      ],
      edges: [{ id: 'call', appearance: { edge: { stroke: paint.edge } } }]
    })
    const engine = createGraphEngine({
      graph: {
        nodes: positions().map((node) => {
          const { fill, radius } = byId.get(node.id)!
          return {
            ...node,
            attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill, radius } }
          }
        }),
        edges
      },
      renderer,
      viewport: createViewport({
        width: container.clientWidth,
        height: container.clientHeight
      }),
      interactionStyles: interactions(),
      theme: {
        // The panel behind the canvas belongs to the page.
        backgroundColor: 'transparent',
        node: { strokeWidth: 3 },
        edge: { strokeWidth: 2, arrow: { end: true, size: 11 } }
      }
    })
    cleanups.push(() => engine.destroy())
    engine.setStyleRules(colors())
    engine.mount(container)

    let size = ''
    function frameGraph(): void {
      const { width, height } = engine.getViewport()
      size = `${width}x${height}`
      if (width < 40 || height < 40) return
      if (layout !== layoutFor(width)) {
        layout = layoutFor(width)
        engine.store.updateNodePositions(positions())
        sendRequests()
      }
      const room = frames[layout]
      engine.setViewport({
        center: { x: 0, y: 0 },
        zoom: Math.min(width / room.width, height / room.height)
      })
      drawNames()
    }

    function drawNames(): void {
      const { zoom } = engine.getViewport()
      const small = layout === 'tall'
      const labels = services.map((service): AdditionalLabel => {
        const { id, label, radius } = service
        const side = service[layout][2]
        const chosen = id === selected
        const fontSize =
          (small ? 14 : 15) + (radius > 40 ? 2 : 0) + (chosen ? 1 : 0)
        const reach = radius * zoom
        // From the middle of the node, clear of the ring around it.
        const away = reach + (chosen ? 22 : 9) + fontSize * 0.6
        const middle =
          side === 'left'
            ? {
                x: -(
                  reach +
                  (chosen ? 24 : 14) +
                  label.length * fontSize * 0.33
                ),
                y: 0
              }
            : { x: 0, y: side === 'above' ? -away : away }
        return {
          id: `name-${id}`,
          ownerType: 'node',
          ownerId: id,
          text: label,
          style: {
            fontSize,
            fontWeight: '700',
            // Lines end at a name instead of running through it.
            backgroundFill: paint.page
          },
          screenOffset: {
            x: middle.x,
            // Names start out below the node.
            y: middle.y - (reach + fontSize * 0.6)
          }
        }
      })
      engine.setAdditionalLabels(labels)
    }

    function openRing(animated: boolean): void {
      cancelAnimationFrame(frame)
      const started = performance.now()
      const step = (now: number) => {
        const t = animated ? Math.min(1, (now - started) / 360) : 1
        ring = 1 - (1 - t) ** 3
        engine.render()
        if (t < 1) frame = requestAnimationFrame(step)
      }
      step(started)
    }
    cleanups.push(() => cancelAnimationFrame(frame))

    let visible = true
    /** Dots run along the calls. The library stops them for reduced motion. */
    function sendRequests(): void {
      renderer.setEdgeFlow(
        visible
          ? {
              enabled: true,
              activeEdgeIds: callsOf(selected).edges.map(({ id }) => id),
              dotColor: paint.path,
              dotRadius: layout === 'tall' ? 3.75 : 4.5,
              // The lines are shorter on a phone.
              spacing: layout === 'tall' ? 24 : 46,
              speed: 58,
              sourceContext: () => ({
                source: engine.snapshot(),
                view: engine.viewSnapshot()
              })
            }
          : { enabled: false }
      )
    }

    function show(id: string, animated = true): void {
      selected = id
      const { label, about } = byId.get(id) as Service
      const { callers, calls, edges: active } = callsOf(id)
      const lit = new Set([
        id,
        ...active.flatMap(({ source, target }) => [source, target])
      ])
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: [id],
        highlightedNodeIds: [...lit],
        highlightedEdgeIds: active.map((edge) => edge.id)
      })
      drawNames()
      sendRequests()
      openRing(animated && !still.matches)

      picker.value = id
      elements.name.textContent = label
      elements.about.textContent = about
      const lines = (
        [
          ['Called by', callers],
          ['Calls', calls]
        ] as const
      ).map(([title, ids]) => {
        const line = document.createElement('p')
        const caption = document.createElement('strong')
        caption.textContent = title
        const names = ids.map((item) => byId.get(item)!.label).join(', ')
        line.append(caption, ` ${names || 'no other service'}`)
        return line
      })
      elements.calls.replaceChildren(...lines)
    }

    // The tour moves on its own until someone takes over or pauses it.
    let playing = !still.matches
    let timer = 0
    let stop = 0
    function schedule(): void {
      clearTimeout(timer)
      if (!playing || !visible || document.hidden) return
      timer = window.setTimeout(() => {
        stop = (stop + 1) % tour.length
        show(tour[stop])
        schedule()
      }, 3600)
    }
    function setPlaying(next: boolean): void {
      playing = next
      elements.tour.dataset.playing = String(next)
      elements.tour.setAttribute('aria-label', next ? 'Pause' : 'Play the tour')
      // Screen readers read out a chosen service, but not every stop of the tour.
      elements.name.parentElement!.setAttribute(
        'aria-live',
        next ? 'off' : 'polite'
      )
      schedule()
    }
    const events = new AbortController()
    const { signal } = events
    cleanups.push(() => {
      clearTimeout(timer)
      events.abort()
      picker.disabled = true
      elements.tour.hidden = true
    })
    const seen = new IntersectionObserver(([item]) => {
      if (visible === item.isIntersecting) return
      visible = item.isIntersecting
      sendRequests()
      schedule()
    })
    seen.observe(container)
    cleanups.push(() => seen.disconnect())
    document.addEventListener('visibilitychange', schedule, { signal })
    elements.tour.hidden = false
    elements.tour.addEventListener('click', () => setPlaying(!playing), {
      signal
    })

    function serviceAt(event: MouseEvent): string | null {
      const { left, top, width, height } = container.getBoundingClientRect()
      const { zoom } = engine.getViewport()
      const x = (event.clientX - left - width / 2) / zoom
      const y = (event.clientY - top - height / 2) / zoom
      // The space around a service belongs to it, which helps fingers.
      const near = services.find(
        (service) =>
          Math.hypot(service[layout][0] - x, service[layout][1] - y) <
          service.radius + 14
      )
      return near?.id ?? null
    }
    function follow(event: MouseEvent): void {
      const id = serviceAt(event)
      container.style.cursor = id ? 'pointer' : ''
      if (id === null) return
      if (playing) setPlaying(false)
      if (id !== selected) show(id)
    }
    container.addEventListener(
      'pointermove',
      (event) => event.pointerType === 'mouse' && follow(event),
      { signal }
    )
    container.addEventListener('click', follow, { signal })

    picker.replaceChildren(
      ...services.map(({ id, label }) => new Option(label, id))
    )
    picker.disabled = false
    picker.addEventListener(
      'change',
      () => {
        setPlaying(false)
        show(picker.value)
      },
      { signal }
    )

    cleanups.push(
      engine.onLifecycle('render:after', () => {
        const { width, height } = engine.getViewport()
        if (`${width}x${height}` !== size) frameGraph()
      })
    )
    const ready = Promise.resolve().then(() => {
      if (disposed) return
      frameGraph()
      show(selected)
      setPlaying(playing)
    })
    return {
      dispose,
      ready,
      repaint() {
        paint = mapPalette()
        engine.setInteractionStyles(interactions())
        engine.setStyleRules(colors())
        drawNames()
        sendRequests()
      }
    }
  } catch (error) {
    dispose()
    throw error
  }
}
