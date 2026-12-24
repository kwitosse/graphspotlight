import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport
} from '@graphspotlight/renderer'
import type { CanvasGraphLayer } from '@graphspotlight/renderer'
import data from './hero-packages.json'

interface Entry {
  readonly index: number
  readonly name: string
  readonly version: string
  /** Steps from jest. */
  readonly level: number
  /** Direction from the middle, in radians. */
  readonly angle: number
  readonly parent: number
  readonly x: number
  readonly y: number
}

const TURN = 2 * Math.PI
/** Distance of each level from the middle. Few packages reach the outer ones. */
const rings = [0, 92, 188, 300, 398, 440, 468, 490, 506, 518]
const radii = [15, 9, 7, 5, 4, 3.6, 3.4, 3.2, 3, 3]
/** Room around the outer ring for the names. */
const reach = 536

const entries: readonly Entry[] = data.packages.map(
  ([name, version, level, turn, parent], index) => {
    const angle = Number(turn) * TURN - TURN / 4
    const distance = rings[Number(level)]
    return {
      index,
      name: String(name),
      version: String(version),
      level: Number(level),
      angle,
      parent: Number(parent),
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance
    }
  }
)
const links = data.edges as [number, number][]
const edgeId = (source: number, target: number) => `${source}-${target}`

/** Packages that need this one, and packages it needs itself. */
function neighbors(index: number) {
  return {
    neededBy: links.filter(([, target]) => target === index).map(([id]) => id),
    needs: links.filter(([id]) => id === index).map(([, target]) => target)
  }
}

/** From jest to the package, along the shortest way. */
function wayTo(index: number): number[] {
  const way: number[] = []
  for (let at = index; at >= 0; at = entries[at].parent) way.unshift(at)
  return way
}

// Stops of the opening tour. Each one is a name that developers know.
const tour = [
  '@babel/core',
  'pretty-format',
  'yargs',
  'graceful-fs',
  'chalk',
  'semver',
  'micromatch'
].flatMap((name) => {
  const entry = entries.find((item) => item.name === name)
  return entry ? [entry.index] : []
})

function palette() {
  const css = getComputedStyle(document.documentElement)
  const color = (name: string) => css.getPropertyValue(name).trim()
  return {
    stage: color('--stage'),
    quiet: color('--stage-node'),
    line: color('--stage-line'),
    text: color('--stage-text'),
    light: color('--spotlight'),
    ring: color('--stage-ring')
  }
}

export interface HeroElements {
  readonly container: HTMLElement
  readonly find: HTMLInputElement
  readonly options: HTMLDataListElement
  readonly name: HTMLElement
  readonly way: HTMLElement
  readonly facts: HTMLElement
  readonly open: HTMLAnchorElement
  readonly tour: HTMLButtonElement
}

export function mountHeroGraph(elements: HeroElements) {
  const { container } = elements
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
    let paint = palette()
    let selected = tour[0]
    // The beam turns from where it is to the next package.
    const beam = { angle: entries[selected].angle, length: 0, half: 0.1 }
    let frame = 0

    const light: CanvasGraphLayer = {
      id: 'hero-light',
      type: 'canvas',
      order: 'background',
      coordinates: 'world',
      draw(context) {
        context.save()
        context.strokeStyle = paint.ring
        context.lineWidth = 1.2
        for (const radius of rings.slice(1, 5)) {
          context.beginPath()
          context.arc(0, 0, radius, 0, TURN)
          context.stroke()
        }
        if (beam.length > 0) {
          const { angle, length, half } = beam
          for (const [spread, alpha] of [
            [1.7, 0.2],
            [1, 0.5]
          ]) {
            const glow = context.createRadialGradient(0, 0, 0, 0, 0, length)
            glow.addColorStop(0, paint.light)
            glow.addColorStop(0.3, '#fff0b8cc')
            glow.addColorStop(1, '#ffffff00')
            context.globalAlpha = alpha
            context.fillStyle = glow
            context.beginPath()
            context.moveTo(0, 0)
            context.arc(
              0,
              0,
              length,
              angle - half * spread,
              angle + half * spread
            )
            context.closePath()
            context.fill()
          }
        }
        context.restore()
      }
    }

    const renderer = new CanvasGraphRenderer({
      labels: { mode: 'all', nodeGap: 5, haloWidth: 0 }
    })
    renderer.addLayer(light)
    const interactions = () => ({
      highlight: {
        node: { fill: paint.text, stroke: paint.stage, strokeWidth: 2 },
        edge: { stroke: paint.text, strokeWidth: 1.6, opacity: 0.75 },
        label: { fill: paint.text }
      },
      dimmed: { node: { opacity: 1 } },
      selection: {
        node: {
          fill: paint.light,
          stroke: paint.stage,
          strokeWidth: 2
        },
        edge: { stroke: paint.light, strokeWidth: 3, opacity: 1 },
        label: { fill: paint.light }
      }
    })
    const colors = () => ({
      nodes: [
        {
          id: 'stage',
          appearance: { node: { fill: paint.quiet, stroke: paint.stage } }
        }
      ],
      edges: [{ id: 'stage', appearance: { edge: { stroke: paint.line } } }]
    })
    const engine = createGraphEngine({
      graph: {
        nodes: entries.map(({ index, level, x, y }) => ({
          id: index,
          position: { x, y },
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { radius: radii[level] } }
        })),
        edges: links.map(([source, target]) => ({
          id: edgeId(source, target),
          source,
          target,
          // The way that leads to a package first is easier to see.
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]:
              entries[target].parent === source
                ? { strokeWidth: 1.4, opacity: 1 }
                : { strokeWidth: 0.8, opacity: 0.38 }
          }
        }))
      },
      renderer,
      viewport: createViewport({
        width: container.clientWidth,
        height: container.clientHeight
      }),
      interactionStyles: interactions(),
      theme: {
        // The stage behind the canvas belongs to the page.
        backgroundColor: 'transparent',
        node: { strokeWidth: 1.5 },
        edge: { strokeWidth: 0.8, arrow: { end: false } }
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
      engine.setViewport({
        center: { x: 0, y: 0 },
        zoom: Math.min(width, height) / 2 / reach
      })
      drawNames()
    }

    function drawNames(): void {
      const { zoom } = engine.getViewport()
      const way = wayTo(selected)
      const small = container.clientWidth < 480
      engine.setAdditionalLabels(
        way.map((index) => {
          const { name, level, angle, x } = entries[index]
          const chosen = index === selected
          const fontSize = chosen ? (small ? 15 : 17) : small ? 12 : 13
          const width = name.length * fontSize * 0.56
          const away = radii[level] * zoom + 9
          // Names stand beside the beam, on the outer side of the circle.
          const side = index === 0 ? (Math.cos(angleOf()) > 0 ? -1 : 1) : 1
          const right = index === 0 ? side > 0 : Math.cos(angle) >= 0
          const edge = container.clientWidth / 2 - 8
          const wanted = (right ? 1 : -1) * (away + width / 2)
          const center = x * zoom + wanted
          const inside = Math.max(
            -edge + width / 2,
            Math.min(edge - width / 2, center)
          )
          return {
            id: `name-${index}`,
            ownerType: 'node' as const,
            ownerId: index,
            text: name,
            style: {
              fontSize,
              fontWeight: chosen ? '700' : '600',
              fill: chosen ? paint.light : paint.text,
              backgroundFill: 'transparent'
            },
            screenOffset: {
              x: inside - x * zoom,
              // From the usual place below the node to its middle.
              y: -(radii[level] * zoom + 5 + fontSize * 0.6)
            }
          }
        })
      )
    }
    const angleOf = () => entries[selected].angle

    function turnBeam(animated: boolean): void {
      cancelAnimationFrame(frame)
      const { angle, level } = entries[selected]
      const from = { ...beam }
      let by = (angle - from.angle) % TURN
      if (by > Math.PI) by -= TURN
      if (by < -Math.PI) by += TURN
      const length = rings[level] + 120
      const half = level < 2 ? 0.2 : 0.11
      const started = performance.now()
      const step = (now: number) => {
        const t = animated ? Math.min(1, (now - started) / 620) : 1
        const eased = 1 - (1 - t) ** 3
        beam.angle = from.angle + by * eased
        beam.length = from.length + (length - from.length) * eased
        beam.half = from.half + (half - from.half) * eased
        engine.render()
        if (t < 1) frame = requestAnimationFrame(step)
      }
      step(started)
    }
    cleanups.push(() => cancelAnimationFrame(frame))

    const plural = (count: number, one: string, many: string) =>
      count === 1 ? one : many

    function show(index: number, animated = true): void {
      selected = index
      const entry = entries[index]
      const way = wayTo(index)
      const { neededBy, needs } = neighbors(index)
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: [index],
        selectedEdgeIds: way
          .slice(1)
          .map((target, at) => edgeId(way[at], target)),
        highlightedNodeIds: [...way, ...neededBy, ...needs],
        highlightedEdgeIds: [
          ...neededBy.map((source) => edgeId(source, index)),
          ...needs.map((target) => edgeId(index, target))
        ]
      })
      drawNames()
      turnBeam(animated && !still.matches)

      elements.name.textContent = entry.name
      elements.way.textContent = way.map((at) => entries[at].name).join(' → ')
      elements.facts.textContent =
        index === 0
          ? `Installs ${entries.length - 1} other packages.`
          : `${neededBy.length} ${plural(neededBy.length, 'package needs', 'packages need')} it. ` +
            (needs.length
              ? `It needs ${needs.length} itself.`
              : 'It needs none itself.')
      const id = `${entry.name}@${entry.version}`
      const readable = (value: string) =>
        encodeURIComponent(value).replaceAll('%40', '@').replaceAll('%2F', '/')
      const root = entries[0]
      elements.open.hash = `package=${readable(`${root.name}@${root.version}`)}&show=${readable(id)}`
    }

    // The tour moves on its own until someone takes over or pauses it.
    let playing = !still.matches
    let visible = true
    let timer = 0
    let stop = 0
    function schedule(): void {
      clearTimeout(timer)
      if (!playing || !visible || document.hidden) return
      timer = window.setTimeout(() => {
        stop = (stop + 1) % tour.length
        show(tour[stop])
        schedule()
      }, 3200)
    }
    function setPlaying(next: boolean): void {
      playing = next
      elements.tour.dataset.playing = String(next)
      elements.tour.setAttribute('aria-label', next ? 'Pause' : 'Play the tour')
      schedule()
    }
    const events = new AbortController()
    const { signal } = events
    cleanups.push(() => {
      clearTimeout(timer)
      events.abort()
      elements.find.disabled = true
      elements.tour.hidden = true
    })
    const seen = new IntersectionObserver(([item]) => {
      visible = item.isIntersecting
      schedule()
    })
    seen.observe(container)
    cleanups.push(() => seen.disconnect())
    document.addEventListener('visibilitychange', schedule, { signal })
    elements.tour.hidden = false
    elements.tour.addEventListener('click', () => setPlaying(!playing), {
      signal
    })

    /** The nearest package, so that the light follows the pointer everywhere. */
    function nearest(event: PointerEvent | MouseEvent): number | null {
      const { left, top, width, height } = container.getBoundingClientRect()
      const { zoom } = engine.getViewport()
      const x = (event.clientX - left - width / 2) / zoom
      const y = (event.clientY - top - height / 2) / zoom
      if (Math.hypot(x, y) > reach + 24) return null
      let best = 0
      let distance = Infinity
      for (const entry of entries) {
        const away =
          Math.hypot(entry.x - x, entry.y - y) - radii[entry.level] * 1.5
        if (away < distance) [best, distance] = [entry.index, away]
      }
      return best
    }
    function follow(event: PointerEvent | MouseEvent): void {
      const index = nearest(event)
      if (index === null) return
      if (playing) setPlaying(false)
      if (index !== selected) show(index)
    }
    container.addEventListener(
      'pointermove',
      (event) => event.pointerType === 'mouse' && follow(event),
      { signal }
    )
    container.addEventListener('click', follow, { signal })

    const byName = new Map<string, number>()
    for (const { index, name, version } of entries) {
      if (!byName.has(name)) byName.set(name, index)
      byName.set(`${name}@${version}`, index)
    }
    elements.options.replaceChildren(
      ...[...new Set(entries.map(({ name }) => name))]
        .sort()
        .map((name) => new Option(name, name))
    )
    elements.find.disabled = false
    elements.find.addEventListener(
      'input',
      () => {
        const index = byName.get(elements.find.value.trim())
        if (index === undefined) return
        setPlaying(false)
        show(index)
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
      show(selected, true)
      setPlaying(playing)
    })
    return {
      dispose,
      ready,
      repaint() {
        paint = palette()
        engine.setInteractionStyles(interactions())
        engine.setStyleRules(colors())
        drawNames()
      }
    }
  } catch (error) {
    dispose()
    throw error
  }
}
