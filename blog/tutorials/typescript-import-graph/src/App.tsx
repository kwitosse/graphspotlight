import { useEffect, useMemo, useState } from 'react'
import { createForceLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { byFrequency, findCycles, fold } from './graph'
import { foldersOf, nodeOf, shortLabel } from './graph'
import type { EdgeData, ImportGraph, NodeData } from './graph'
import { createColors, createStyleRules, looks } from './look'

const layout = createForceLayout({
  linkDistance: 130,
  chargeStrength: -900,
  collisionRadius: 48
})
const fit = { padding: 24, extent: 'rendered', maxZoom: 1.2 } as const

export function App({ data, dark }: { data: ImportGraph; dark: boolean }) {
  const [open, setOpen] = useState(() => {
    // Start with the largest top folder open.
    const topFolders = data.files.flatMap((file) => foldersOf(file).slice(0, 1))
    return new Set(byFrequency(topFolders).slice(0, 1))
  })
  const [withTypes, setWithTypes] = useState(false)
  const [active, setActive] = useState<string[]>([])
  const [view, setView] = useState<GraphRef<NodeData, EdgeData> | null>(null)

  const colorOf = useMemo(() => createColors(data.files), [data])
  const styleRules = useMemo(() => createStyleRules(colorOf), [colorOf])
  const found = useMemo(() => {
    const imports = data.imports.filter((entry) => withTypes || !entry.typeOnly)
    return { imports, ...findCycles(data.files, imports) }
  }, [data, withTypes])
  const graph = useMemo(
    () => fold(data.files, found.imports, open, found.cycleImports),
    [data, found, open]
  )
  const highlight = useMemo(() => {
    const ids = active.map((file) => nodeOf(file, open))
    return {
      highlightedNodeIds: ids,
      highlightedEdgeIds: ids.slice(1).map((id, index) => `${ids[index]} ${id}`)
    }
  }, [active, open])

  // Move the camera to the active cycle, or show everything.
  useEffect(() => {
    const engine = view?.getEngine()
    if (!engine) return
    const points = engine
      .snapshot()
      .nodes.filter((node) =>
        highlight.highlightedNodeIds.includes(String(node.id))
      )
      .flatMap((node) => node.position ?? [])
    if (points.length === 0) {
      engine.fitToView(fit)
      return
    }
    const x = points.reduce((sum, point) => sum + point.x, 0) / points.length
    const y = points.reduce((sum, point) => sum + point.y, 0) / points.length
    const reach = Math.max(
      ...points.map((point) => Math.hypot(point.x - x, point.y - y))
    )
    const { width, height } = engine.getViewport()
    const zoom = Math.min(1.2, Math.min(width, height) / 2 / (reach + 110))
    engine.animateViewport({ center: { x, y }, zoom }, { durationMs: 300 })
  }, [view, graph, highlight])

  function toggleFolder(folder: string) {
    const next = new Set(open)
    if (!next.delete(folder)) next.add(folder)
    setOpen(next)
    setActive([])
  }
  function showCycle(files: string[]) {
    setOpen(new Set(files.flatMap(foldersOf)))
    setActive(files)
  }

  return (
    <div className="app">
      <Graph
        className="graph"
        ariaLabel="Files and folders with their imports"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={layout}
        fitToViewOnLayout={fit}
        {...(dark ? looks.dark : looks.light)}
        styleRules={styleRules}
        highlight={highlight}
        tooltip={(item) =>
          String('nodeId' in item ? item.nodeId : item.edgeId).replace(
            ' ',
            ' → '
          )
        }
        onReady={setView}
        onSelectionChange={({ selectedNodeIds: [id] }) => {
          if (String(id).endsWith('/')) toggleFolder(String(id))
        }}
      />
      <aside>
        <p>Click a square to open that folder. Click here to close it:</p>
        <ul className="folders">
          {[...open].sort().map((folder) => (
            <li key={folder}>
              <button
                aria-label={`Close ${folder}`}
                onClick={() => toggleFolder(folder)}
              >
                <i style={{ background: colorOf(folder) }} /> {folder} ×
              </button>
            </li>
          ))}
        </ul>
        <button onClick={() => void view?.runLayout({ fitToView: fit })}>
          Arrange again
        </button>
        <h2>
          Cycles: {found.cycles.length}
          {found.complete ? '' : ' or more'}
        </h2>
        <label>
          <input
            type="checkbox"
            checked={withTypes}
            onChange={() => {
              setWithTypes(!withTypes)
              setActive([])
            }}
          />{' '}
          Include type-only imports
        </label>
        <ul>
          {found.cycles.map((files) => (
            <li key={files.join(' ')}>
              <button
                aria-pressed={files === active}
                onClick={() => showCycle(files)}
              >
                {files.map(shortLabel).join(' → ')}
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
