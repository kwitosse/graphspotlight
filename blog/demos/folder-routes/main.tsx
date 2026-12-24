import { StrictMode, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { RawGraph } from '@graphspotlight/core'
import type {
  GraphEdgeAnchorResolver,
  GraphStyleRules
} from '@graphspotlight/engine'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  colorOf,
  palettes,
  type Palette
} from '../../../examples/react/repo-map/src/colors'
import {
  createFolderLayer,
  createFolderNames
} from '../../../examples/react/repo-map/src/folders-layer'
import {
  groupFiles,
  groupOf
} from '../../../examples/react/repo-map/src/groups'
import {
  createRoutes,
  packFiles
} from '../../../examples/react/repo-map/src/pack'
import { nameOf } from '../../../examples/react/repo-map/src/paths'
import { sampleMap } from '../../../examples/react/repo-map/src/sample'
import {
  colorMode,
  watchColorMode
} from '../../../examples/shared/product-appearance'
import '../../../examples/shared/product.css'
import './style.css'

interface Look {
  color: number | null
  radius: number
}

const packing = packFiles(sampleMap.files, sampleMap.folder)
const groups = groupFiles(sampleMap.files, sampleMap.folder)
const colorFor = (path: string) => groupOf(groups, path)?.color ?? null

const graph: RawGraph<Look, Look> = {
  nodes: sampleMap.files.map(({ path }) => {
    const { x, y, r } = packing.files.get(path)!
    return {
      id: path,
      label: nameOf(path),
      position: { x, y },
      data: { color: colorFor(path), radius: r }
    }
  }),
  edges: sampleMap.imports.map(({ id, source, target }) => ({
    id,
    source,
    target,
    data: { color: colorFor(source), radius: 0 }
  }))
}

const route = createRoutes(packing)
const throughFolders: GraphEdgeAnchorResolver<Look, Look> = ({ edge }) => ({
  waypoints: route(String(edge.source), String(edge.target))
})
const straight: GraphEdgeAnchorResolver<Look, Look> = () => undefined
const fit = { padding: 16 } as const

function createRenderer(colors: Palette) {
  const scene = {
    files: [],
    bright: null,
    bubbles: packing.bubbles,
    colors,
    dimmed: false,
    name: null
  }
  const renderer = new CanvasGraphRenderer<Look, Look>({
    worldEdgeStroke: { minPixels: 0.5 },
    labels: { mode: 'automatic', minZoom: 3 }
  })
  renderer.addLayer(createFolderLayer(scene))
  renderer.addLayer(createFolderNames(scene))
  return renderer
}

function createStyles(colors: Palette): GraphStyleRules<Look, Look> {
  return {
    nodes: [
      {
        id: 'file',
        appearance: ({ data }) => ({
          node: {
            fill: colorOf(colors, data!.color),
            stroke: colors.background,
            strokeWidth: 1,
            radius: data!.radius
          }
        })
      }
    ],
    edges: [
      {
        id: 'import',
        appearance: ({ data }) => ({
          edge: {
            stroke: colorOf(colors, data!.color),
            strokeWidth: 1.2,
            opacity: 0.4,
            arrow: { end: false }
          }
        })
      }
    ]
  }
}

function App({ dark }: { dark: boolean }) {
  const [bundled, setBundled] = useState(true)
  const colors = dark ? palettes.dark : palettes.light
  const styleRules = useMemo(() => createStyles(colors), [colors])
  const theme = useMemo(
    () => ({ backgroundColor: colors.background }),
    [colors]
  )
  return (
    <>
      <fieldset>
        <legend>Lines</legend>
        {[true, false].map((value) => (
          <label key={String(value)}>
            <input
              type="radio"
              name="lines"
              checked={bundled === value}
              onChange={() => setBundled(value)}
            />
            <span>{value ? 'Through the folders' : 'Straight'}</span>
          </label>
        ))}
      </fieldset>
      <Graph
        // The folder layer keeps its colors, so a new theme needs a new graph.
        key={String(dark)}
        className="graph"
        graph={graph}
        layout={null}
        fitToViewOnLayout={fit}
        rendererFactory={() => createRenderer(colors)}
        theme={theme}
        styleRules={styleRules}
        edgeAnchors={bundled ? throughFolders : straight}
        ariaLabel={`${sampleMap.files.length} files and ${sampleMap.imports.length} imports`}
      />
    </>
  )
}

const page = document.documentElement
const root = createRoot(document.querySelector('#root')!)
function render(): void {
  root.render(
    <StrictMode>
      <App dark={colorMode(page) === 'dark'} />
    </StrictMode>
  )
}
watchColorMode(page, render)
render()
