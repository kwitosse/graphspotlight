import type { RawGraph } from '@graphspotlight/core'
import type {
  GraphEngineFitOptions,
  GraphStyleRules
} from '@graphspotlight/engine'
import type { LayoutResult } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type Ref
} from 'react'
import { useMedia } from './hooks'
import { formatBytes, reach, wayTo, type Links } from './insights'
import type { Package, Tree } from './resolve'
import { ringLayout } from './rings'

export type Tone = 'root' | 'normal' | 'versions' | 'deprecated'
export interface NodeData {
  entry: Package
  depth: number
  radius: number
  tone: Tone
}
interface EdgeData {
  peer: boolean
}
export interface StageHandle {
  fit(): void
  toImage(): string | undefined
}

const palettes = {
  light: {
    background: '#fafbfe',
    root: '#101932',
    normal: '#257de0',
    versions: '#f2a600',
    deprecated: '#d1293d',
    edge: '#a3aec3',
    label: '#1b2540',
    quiet: '#66728c',
    accent: '#324fe5'
  },
  dark: {
    background: '#0d1426',
    root: '#f1f5fb',
    normal: '#338ced',
    versions: '#ffbd62',
    deprecated: '#ff7f8a',
    edge: '#64738f',
    label: '#e8edf7',
    quiet: '#93a0b8',
    accent: '#9bb2ff'
  }
}

// Room for the buttons above the graph and the legend below it.
const wideFit: GraphEngineFitOptions = {
  extent: 'rendered',
  maxZoom: 1.4,
  padding: { top: 60, right: 16, bottom: 52, left: 16 }
}
// On a phone, room for the longest name would leave a tiny graph. Fitting the
// circles alone fills the screen, and names appear where they have room.
const narrowFit: GraphEngineFitOptions = {
  maxZoom: 1.4,
  padding: { top: 52, right: 30, bottom: 62, left: 30 }
}
const center = { x: 0, y: 0 }

export function PackageGraph({
  handle,
  tree,
  links,
  tones,
  dark,
  selected,
  focus,
  onSelect,
  onOpen
}: {
  handle: Ref<StageHandle>
  tree: Tree
  links: Links
  tones: ReadonlyMap<string, Tone>
  dark: boolean
  selected: string | null
  /** Packages of a finding or a license that stand out. */
  focus: readonly string[] | null
  onSelect(id: string | null): void
  onOpen(entry: Package): void
}) {
  const view = useRef<GraphRef<NodeData, EdgeData>>(null)
  const renderer = useRef<CanvasGraphRenderer<NodeData, EdgeData> | null>(null)
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)')
  const touch = useMedia('(pointer: coarse)')
  const narrow = useMedia('(max-width: 900px)')
  const fit = narrow ? narrowFit : wideFit
  const colors = dark ? palettes.dark : palettes.light
  const isLarge = tree.packages.length > 250

  const graph = useMemo(
    () => toGraph(tree, tones, narrow),
    [tree, tones, narrow]
  )

  useImperativeHandle(handle, () => ({
    fit: () => view.current?.fitToView(fit),
    toImage: () =>
      view.current?.exportImage({ scope: 'graph', pixelRatio: 2, padding: 32 })
        ?.dataUrl
  }))

  // Everything starts in the middle and moves to its ring.
  useEffect(() => {
    const engine = view.current?.getEngine()
    if (!engine) return
    const animation = engine.animateLayoutResult(
      ringLayout.run(engine.viewSnapshot()) as LayoutResult,
      { durationMs: isLarge ? 0 : 700, reducedMotion, fitToView: fit }
    )
    return () => animation.cancel()
  }, [graph, isLarge, reducedMotion, fit])

  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let timer = 0
    let first = true
    const observer = new ResizeObserver(() => {
      if (first) return void (first = false)
      clearTimeout(timer)
      timer = window.setTimeout(() => view.current?.fitToView(fit), 120)
    })
    observer.observe(host.current!)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [fit])

  const createRenderer = useCallback(() => {
    renderer.current = new CanvasGraphRenderer<NodeData, EdgeData>({
      labels: {
        mode: 'automatic',
        avoidNodeOverlap: true,
        minZoom: 0.2,
        collisionPadding: 1,
        nodeGap: 3
      }
    })
    return renderer.current
  }, [])
  const theme = useMemo(
    () => ({ backgroundColor: colors.background }),
    [colors]
  )
  const styleRules = useMemo<GraphStyleRules<NodeData, EdgeData>>(
    () => ({
      nodes: [
        {
          id: 'package',
          appearance: ({ data }) => ({
            node: {
              fill: colors[data!.tone],
              stroke: colors.background,
              strokeWidth: 1.5,
              radius: data!.radius
            },
            label: {
              fill: colors.label,
              fontSize: data!.depth === 0 ? 15 : 12,
              fontWeight: data!.depth === 0 ? '700' : '500',
              maxWidth: 150,
              maxLines: 1
            }
          })
        }
      ],
      edges: [
        {
          id: 'requirement',
          appearance: ({ data }) => ({
            edge: {
              stroke: colors.edge,
              strokeWidth: 1,
              opacity: isLarge ? 0.3 : 0.6,
              shape: 'line',
              arrow: { end: !isLarge && !narrow, size: 5 },
              ...(data!.peer ? { strokeDash: [4, 4] } : {})
            }
          })
        }
      ]
    }),
    [colors, isLarge, narrow]
  )
  const interactionStyles = useMemo(
    () => ({
      dimmed: {
        node: { opacity: 0.16 },
        edge: { opacity: 0.08 },
        label: { fill: colors.quiet, opacity: 0.35 }
      },
      highlight: {
        node: { stroke: colors.background, strokeWidth: 1.5 },
        edge: { stroke: colors.quiet, strokeWidth: 1.5, opacity: 0.8 },
        label: { fill: colors.label, fontWeight: '600' }
      },
      hover: {
        node: { stroke: colors.accent, strokeWidth: 3 },
        edge: { stroke: colors.accent, strokeWidth: 2 }
      },
      selection: { node: { stroke: colors.accent, strokeWidth: 4 } }
    }),
    [colors]
  )

  // A package stands out with everything that leads to it and everything it
  // brings along.
  const highlight = useMemo(() => {
    if (selected !== null && selected !== tree.root) {
      const above = reach(links, selected, 'to')
      const below = reach(links, selected, 'from')
      return {
        highlightedNodeIds: [...new Set([...above, ...below])],
        highlightedEdgeIds: tree.requirements
          .filter(
            ({ source, target }) =>
              (above.has(source) && above.has(target)) ||
              (below.has(source) && below.has(target))
          )
          .map(({ id }) => id)
      }
    }
    return focus ? { highlightedNodeIds: focus, highlightedEdgeIds: [] } : {}
  }, [tree, links, selected, focus])
  const selection = useMemo(
    () => ({ selectedNodeIds: selected === null ? [] : [selected] }),
    [selected]
  )

  // Dots run along the shortest way to the selected package.
  useEffect(() => {
    const engine = view.current?.getEngine()
    const way = selected === null ? [] : wayTo(tree, links, selected)
    if (!engine || !renderer.current) return
    renderer.current.setEdgeFlow(
      way.length > 0
        ? {
            enabled: true,
            activeEdgeIds: way.map(({ id }) => id),
            dotColor: colors.accent,
            dotRadius: 2.5,
            spacing: 16,
            speed: 40,
            sourceContext: () => ({
              source: engine.snapshot(),
              view: engine.viewSnapshot()
            })
          }
        : { enabled: false }
    )
  }, [tree, links, selected, colors])

  return (
    <div className="graph-host" ref={host}>
      <Graph
        ref={view}
        className="graph"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        rendererFactory={createRenderer}
        theme={theme}
        // A tap needs no focus ring around the whole graph.
        focusOnPointerDown={!touch}
        styleRules={styleRules}
        interactionStyles={interactionStyles}
        highlight={highlight}
        selection={selection}
        tooltip={(item) =>
          item.type === 'node:tooltip' && item.node.data ? (
            <Tooltip entry={item.node.data.entry} />
          ) : null
        }
        onSelectionChange={({ selectedNodeIds: [id] }) =>
          onSelect(id === undefined ? null : String(id))
        }
        onNodeDoubleClick={({ data }) => {
          if (data?.entry.manifest) onOpen(data.entry)
        }}
        ariaLabel={`Dependencies of ${tree.root}: ${tree.packages.length} packages`}
      />
    </div>
  )
}

function Tooltip({ entry }: { entry: Package }) {
  const size = entry.manifest?.size
  return (
    <>
      {entry.id}
      {size ? ` · ${formatBytes(size)}` : ''}
    </>
  )
}

function toGraph(
  tree: Tree,
  tones: ReadonlyMap<string, Tone>,
  narrow: boolean
): RawGraph<NodeData, EdgeData> {
  const largest = Math.max(
    1,
    ...tree.packages.map(({ manifest }) => manifest?.size ?? 0)
  )
  // A small screen zooms out further, so its circles start larger.
  const scale = narrow ? 1.6 : 1
  return {
    nodes: tree.packages.map((entry) => {
      const isRoot = entry.id === tree.root
      const tone = tones.get(entry.id) ?? 'normal'
      // The area grows with the size, because people compare areas.
      const share = Math.sqrt((entry.manifest?.size ?? 0) / largest)
      return {
        id: entry.id,
        label: tone === 'versions' ? entry.id : entry.name,
        position: center,
        data: {
          entry,
          depth: entry.depth,
          radius: scale * Math.max(isRoot ? 14 : 0, 6 + 18 * share),
          tone
        }
      }
    }),
    edges: tree.requirements.map(({ id, source, target, peer }) => ({
      id,
      source,
      target,
      directed: true,
      data: { peer }
    }))
  }
}
