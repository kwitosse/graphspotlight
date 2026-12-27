// Ten changes to the look and behavior that apps often need, each made with the
// public packages only. `../customizations.mjs` counts the lines of every
// function and measures what it adds to a frame.
import type { GraphEdge, GraphNode } from '@graphspotlight/core'
import {
  installGraphExtension,
  type GraphEngineOptions,
  type GraphEngine
} from '@graphspotlight/engine'
import {
  createCanvasEdgeStrokeVisual,
  createCategoricalStyleScale,
  createFjordTheme,
  createHtmlNodeLayer,
  createProgressRingVisual,
  createRadiusStyleScale,
  createSparklineVisual,
  distanceToEdgePath,
  traceEdgePath,
  type CanvasGraphRenderer,
  type CanvasNodeVisual,
  type CanvasVisualsOptions
} from '@graphspotlight/renderer'

export interface Service {
  readonly kind: 'api' | 'database' | 'queue' | 'web'
  /** 0 to 1. */
  readonly load: number
  readonly failed: boolean
  readonly alerts: number
  readonly history: readonly number[]
}
export interface Call {
  readonly traffic: number
  readonly planned: boolean
}
type Engine = GraphEngine<Service, Call>
type Renderer = CanvasGraphRenderer<Service, Call>

export interface Customization {
  readonly options?: Partial<GraphEngineOptions<Service, Call>>
  readonly visuals?: CanvasVisualsOptions<Service, Call>
  install?(engine: Engine, renderer: Renderer): void
}

/** 1. Color and size show data. */
function nodesFromData(): Customization {
  const colors = createCategoricalStyleScale({
    categories: ['api', 'database', 'queue', 'web'],
    colors: ['#2563eb', '#059669', '#d97706', '#7c3aed'],
    missing: '#64748b'
  })
  const sizes = createRadiusStyleScale({
    domain: [0, 1],
    range: [4, 10],
    missing: 4,
    encoding: 'area'
  })
  return {
    options: {
      styleRules: {
        nodes: [
          {
            id: 'service',
            appearance: ({ data }: GraphNode<Service>) => ({
              node: {
                fill: colors.map(data?.kind),
                radius: sizes.map(data?.load)
              }
            })
          }
        ]
      }
    }
  }
}

/** 2. Line width shows traffic, dashes show what is only planned. */
function edgesFromData(): Customization {
  return {
    options: {
      styleRules: {
        edges: [
          {
            id: 'traffic',
            appearance: ({ data }: GraphEdge<Call>) => ({
              edge: { strokeWidth: 0.5 + (data?.traffic ?? 0) * 2 }
            })
          },
          {
            id: 'planned',
            when: ({ data }) => data?.planned === true,
            appearance: { edge: { strokeDash: [6, 4], stroke: '#94a3b8' } }
          }
        ]
      }
    }
  }
}

/** 3. An own brand color and thin lines, light and dark. */
function brandTheme(): Customization {
  const look = (mode: 'light' | 'dark') => {
    const { theme, interactionStyles } = createFjordTheme(mode)
    return {
      theme: {
        ...theme,
        node: { ...theme.node, fill: '#e11d48', radius: 5 },
        edge: { ...theme.edge, strokeWidth: 0.6, arrow: { end: false } }
      },
      interactionStyles
    }
  }
  return {
    options: look('light'),
    install(engine) {
      const { theme, interactionStyles } = look('dark')
      engine.setTheme(theme)
      engine.setInteractionStyles(interactionStyles)
    }
  }
}

/** 4. Failed services stand out, and hover and selection have own looks. */
function states(): Customization {
  return {
    options: {
      styleRules: {
        nodes: [
          {
            id: 'failed',
            when: ({ data }) => data?.failed === true,
            appearance: {
              node: { fill: '#dc2626', stroke: '#7f1d1d', strokeWidth: 2 },
              label: { fontWeight: '700' }
            }
          }
        ]
      },
      interactionStyles: {
        hover: { node: { stroke: '#0ea5e9', strokeWidth: 4 } },
        selection: { node: { stroke: '#7c3aed', strokeWidth: 5 } }
      }
    }
  }
}

/** 5. An icon per kind and a badge with the number of alerts. */
function iconsAndBadges(): Customization {
  const icons = {
    api: 'server',
    database: 'M4 6h16v3H4zm0 5h16v3H4zm0 5h16v3H4z',
    queue: 'document',
    web: 'image'
  }
  return {
    options: {
      styleRules: {
        nodes: [
          {
            id: 'kind',
            appearance: ({ data }: GraphNode<Service>) => ({
              node: {
                icon: data && icons[data.kind],
                badges: data?.alerts ? [{ text: data.alerts }] : []
              }
            })
          }
        ]
      }
    }
  }
}

/** 6. Progress rings and small charts inside the nodes. */
function charts(): Customization {
  const ring = createProgressRingVisual<Service, Call>({
    value: ({ data }) => data?.load
  })
  const line = createSparklineVisual<Service, Call>({
    values: ({ data }) => data?.history ?? []
  })
  return {
    visuals: { node: ({ data }) => (data?.kind === 'queue' ? line : ring) }
  }
}

/** 7. A node shape that the library does not have. */
function ownShape(): Customization {
  const star: CanvasNodeVisual<Service, Call> = {
    bounds: ({ radius: r }) => ({ minX: -r, minY: -r, maxX: r, maxY: r }),
    draw(context, { node }) {
      context.beginPath()
      for (let corner = 0; corner < 10; corner++) {
        const angle = (corner * Math.PI) / 5 - Math.PI / 2
        const r = node.radius * (corner % 2 ? 0.45 : 0.95)
        context.lineTo(Math.cos(angle) * r, Math.sin(angle) * r)
      }
      context.closePath()
      context.fill()
    },
    hitTest: ({ x, y }, { node }) => Math.hypot(x, y) <= node.radius
  }
  return { visuals: { node: () => star } }
}

/** 8. An edge look of its own: a light line on a wide dark one. */
function ownEdge(): Customization {
  const pipe = createCanvasEdgeStrokeVisual<Service, Call>(
    3,
    (context, { geometry }) => {
      context.beginPath()
      traceEdgePath(context, geometry)
      context.stroke()
      context.strokeStyle = '#ffffff'
      context.lineWidth = 1
      context.stroke()
    }
  )
  return {
    visuals: {
      edge: () => ({
        ...pipe,
        hitTest: (point, { geometry }) => distanceToEdgePath(point, geometry)
      })
    }
  }
}

/** 9. HTML cards for the nodes in view. */
function htmlCards(): Customization {
  return {
    install(engine, renderer) {
      renderer.addLayer(
        createHtmlNodeLayer<Service, Call>({
          measurements: engine,
          estimatedSize: { width: 120, height: 40 },
          mountCard(content, { node }) {
            const title = document.createElement('strong')
            const load = document.createElement('p')
            title.textContent = node.label ?? String(node.id)
            content.append(title, load)
            const update = (data?: Service) => {
              load.textContent = `${Math.round((data?.load ?? 0) * 100)} %`
            }
            update(node.data)
            return { update: (next) => update(next.node.data) }
          }
        })
      )
    }
  }
}

/** 10. A plugin: a drawing behind the graph and a double click of its own. */
function plugin(): Customization {
  return {
    install(engine, renderer) {
      installGraphExtension(engine, {
        id: 'grid',
        category: 'plugin',
        activate({ signal, onCleanup }) {
          const layer = renderer.addLayer({
            id: 'grid',
            type: 'canvas',
            order: 'background',
            draw(context, { viewport, worldToScreen }) {
              const start = worldToScreen({ x: 0, y: 0 })
              const step = 200 * viewport.zoom
              context.beginPath()
              for (let x = start.x % step; x < viewport.width; x += step) {
                context.moveTo(x, 0)
                context.lineTo(x, viewport.height)
              }
              context.strokeStyle = '#e2e8f0'
              context.stroke()
            }
          })
          onCleanup(() => layer.dispose())
          document.querySelector('#graph')!.addEventListener(
            'dblclick',
            (event) => {
              const { offsetX: x, offsetY: y } = event as MouseEvent
              const hit = engine.pick({ x, y })
              if (hit?.type === 'node')
                engine.setViewport({ center: hit.node.position })
            },
            { signal }
          )
        }
      })
    }
  }
}

export const customizations = {
  plain: (): Customization => ({}),
  nodesFromData,
  edgesFromData,
  brandTheme,
  states,
  iconsAndBadges,
  charts,
  ownShape,
  ownEdge,
  htmlCards,
  plugin
}
