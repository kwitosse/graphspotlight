import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { RawGraph } from '@graphspotlight/core'
import {
  installGraphExtension,
  type GraphEngine,
  type GraphExtensionHandle
} from '@graphspotlight/engine'
import {
  createMinimapPlugin,
  type MinimapAppearance,
  type MinimapPalette
} from '@graphspotlight/layer-minimap'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  createCanvasIconVisual,
  createCanvasImageCache,
  createCanvasImageVisual,
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME,
  GRAPHORA_STYLE_ATTRIBUTE,
  type RenderThemeInput
} from '@graphspotlight/renderer'
import './style.css'

type Service = { status: 'healthy' | 'degraded' }
type Mode = 'dots' | 'graph' | 'custom'

const graph: RawGraph<Service> = {
  nodes: [
    {
      id: 'web',
      label: 'Web',
      position: { x: -148, y: -74 },
      data: { status: 'healthy' },
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          shape: 'rounded-rect',
          radius: 36,
          fill: '#0e7490'
        }
      }
    },
    {
      id: 'docs',
      label: 'Docs',
      position: { x: -164, y: 100 },
      data: { status: 'healthy' },
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          shape: 'square',
          radius: 23,
          fill: '#7c3aed'
        }
      }
    },
    {
      id: 'api',
      label: 'API',
      position: { x: 38, y: -46 },
      data: { status: 'degraded' },
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          shape: 'circle',
          radius: 29,
          fill: '#0284c7'
        }
      }
    },
    {
      id: 'db',
      label: 'Database',
      position: { x: 175, y: 70 },
      data: { status: 'healthy' },
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          shape: 'diamond',
          radius: 32,
          fill: '#15803d'
        }
      }
    },
    {
      id: 'worker',
      label: 'Worker',
      position: { x: 198, y: -106 },
      data: { status: 'healthy' },
      attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { radius: 1, fill: '#db2777' } }
    }
  ],
  edges: [
    { source: 'web', target: 'api' },
    { source: 'docs', target: 'web' },
    { source: 'api', target: 'db' },
    { source: 'api', target: 'worker' }
  ]
}

const palettes: Record<'light' | 'dark', MinimapPalette> = {
  light: {
    panelBackground: '#ffffff',
    panelText: '#172033',
    panelBorder: '#91a4be',
    buttonBackground: '#eff6ff',
    buttonText: '#1e3a8a',
    buttonBorder: '#98b2d1',
    background: '#edf3f9',
    nodeFill: '#0f766e',
    edgeStroke: '#8295aa',
    viewportFill: '#2563eb12',
    viewportStroke: '#1d4ed8'
  },
  dark: {
    panelBackground: '#111c30',
    panelText: '#e2e8f0',
    panelBorder: '#536781',
    buttonBackground: '#223758',
    buttonText: '#f8fafc',
    buttonBorder: '#627fa6',
    background: '#19283d',
    nodeFill: '#5eead4',
    edgeStroke: '#7e93b0',
    viewportFill: '#7dd3fc12',
    viewportStroke: '#7dd3fc'
  }
}
const graphThemes: Record<'light' | 'dark', RenderThemeInput> = {
  light: { ...GRAPHORA_LIGHT_THEME, backgroundColor: 'transparent' },
  dark: { ...GRAPHORA_DARK_THEME, backgroundColor: 'transparent' }
}
const groups = [{ id: 'frontend', label: 'Frontend', nodeIds: ['web', 'docs'] }]
const renderer = new CanvasGraphRenderer<Service>()
const rendererFactory = () => renderer
const icon = createCanvasIconVisual<Service>({ size: 40, icon: 'image' })

function App() {
  const [engine, setEngine] = useState<GraphEngine<Service> | null>(null)
  const [mode, setMode] = useState<Mode>('dots')
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [enabled, setEnabled] = useState(true)
  const [filtered, setFiltered] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [dragged, setDragged] = useState('')
  const [overview] = useState(() => {
    const imageCache = createCanvasImageCache()
    const image = imageCache.acquire(
      new URL('overview-image.png', location.href).href
    )
    const imageVisual = createCanvasImageVisual<Service>(image, {
      width: 56,
      height: 56
    })
    const plugin = createMinimapPlugin({
      renderer,
      id: 'appearance-overview',
      label: 'Service overview',
      width: 250,
      height: 170,
      margin: 16
    })
    return { plugin, imageCache, image, imageVisual }
  })
  const [handle, setHandle] = useState<GraphExtensionHandle | null>(null)

  useEffect(() => {
    if (!engine) return
    const handle = installGraphExtension(engine, overview.plugin)
    setHandle(handle)
    return () => handle.dispose()
  }, [engine, overview])
  useEffect(() => () => overview.imageCache.dispose(), [overview])
  useEffect(() => {
    if (enabled) handle?.enable()
    else handle?.disable()
  }, [enabled, handle])
  useEffect(() => {
    const appearance: MinimapAppearance<Service> =
      mode === 'dots'
        ? { palette: palettes[theme] }
        : {
            palette: palettes[theme],
            nodeMode: 'graph',
            minNodeSize: 6,
            nodeStyle: (node) =>
              node.data?.status === 'degraded'
                ? { fill: '#f59e0b', shape: 'diamond' }
                : null,
            ...(mode === 'custom'
              ? {
                  minCustomNodeSize: 14,
                  imageAssets: [overview.image],
                  nodeVisual: (node) =>
                    node.id === 'web'
                      ? overview.imageVisual
                      : node.id === 'db'
                        ? (icon.simplified ?? icon)
                        : null
                }
              : {})
          }
    overview.plugin.setAppearance(appearance)
  }, [mode, theme, overview])
  useEffect(() => {
    engine?.setViewFilters(
      filtered
        ? [
            {
              id: 'healthy',
              kind: 'node-filter',
              predicate: (node) => node.data?.status === 'healthy'
            }
          ]
        : []
    )
  }, [engine, filtered])
  useEffect(() => {
    engine?.setViewGroups({
      groups,
      collapsedGroupIds: collapsed ? ['frontend'] : []
    })
  }, [engine, collapsed])

  return (
    <main data-theme={theme}>
      <header>
        <div>
          <h1>Add a minimap</h1>
          <p>Compare point markers, graph shapes and custom Canvas visuals.</p>
        </div>
        <div className="controls">
          <label>
            Nodes
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value as Mode)}
            >
              <option value="dots">Points</option>
              <option value="graph">Graph shapes</option>
              <option value="custom">Custom visuals</option>
            </select>
          </label>
          <button
            type="button"
            aria-pressed={theme === 'dark'}
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          >
            Dark theme
          </button>
        </div>
      </header>
      <section className="workspace" aria-label="Service dependency example">
        <div className="actions">
          <button
            type="button"
            aria-pressed={filtered}
            onClick={() => setFiltered(!filtered)}
          >
            Healthy services only
          </button>
          <button
            type="button"
            aria-pressed={collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            Collapse frontend
          </button>
          <button type="button" onClick={() => setEnabled(!enabled)}>
            {enabled ? 'Hide overview' : 'Show overview'}
          </button>
        </div>
        <div className="stage" data-dragged-node={dragged}>
          <Graph
            role="group"
            ariaLabel="Service dependencies"
            graph={graph}
            theme={graphThemes[theme]}
            rendererFactory={rendererFactory}
            onReady={(api: GraphRef<Service>) => setEngine(api.getEngine())}
            onNodeDragEnd={({ nodeId }) => setDragged(String(nodeId))}
            defaultViewport={{ zoom: 2.2 }}
            style={{ width: '100%', height: '100%' }}
          />
        </div>
      </section>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
