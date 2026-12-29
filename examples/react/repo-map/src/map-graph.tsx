import type { RawGraph } from '@graphspotlight/core'
import type {
  GraphEdgeAnchorResolver,
  GraphEngineFitOptions,
  GraphStyleRules
} from '@graphspotlight/engine'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref
} from 'react'
import { colorOf, palettes, type Palette } from './colors'
import {
  createFileNames,
  createFolderLayer,
  createFolderNames,
  type FolderScene
} from './folders-layer'
import type { Group } from './groups'
import { useMedia } from './hooks'
import type { Links } from './insights'
import type { MapFile, RepoMap } from './map'
import { createRoutes, packFiles, radiusOf, type Bubble } from './pack'
import { nameOf } from './paths'

interface NodeData {
  file: MapFile
  radius: number
  color: number | null
}
interface EdgeData {
  source: string
  target: string
  color: number | null
}
export interface StageHandle {
  fit(): void
  toImage(): string | undefined
}

const wideFit: GraphEngineFitOptions = {
  maxZoom: 3,
  padding: { top: 52, right: 40, bottom: 44, left: 40 }
}
const narrowFit: GraphEngineFitOptions = {
  maxZoom: 3,
  padding: { top: 30, right: 14, bottom: 14, left: 14 }
}
/** Time between two steps of the wave, in milliseconds. */
const STEP = 170

export function MapGraph({
  handle,
  map,
  links,
  groups,
  impact,
  dark,
  background,
  selected,
  focus,
  onSelect,
  onOpen
}: {
  handle: Ref<StageHandle>
  map: RepoMap
  links: Links
  groups: readonly Group[]
  /** Files a change could reach, with their distance from what changes. */
  impact: ReadonlyMap<string, number> | null
  dark: boolean
  /** Replaces the background of the palette, as `#rrggbb`. */
  background?: string
  selected: string | null
  /** Files of a folder or a finding that stand out. */
  focus: readonly string[] | null
  onSelect(path: string | null): void
  /** A click on a file, also when it is selected already. */
  onOpen?(path: string): void
}) {
  const view = useRef<GraphRef<NodeData, EdgeData>>(null)
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)')
  const narrow = useMedia('(max-width: 900px)')
  const fit = narrow ? narrowFit : wideFit
  const colors = useMemo<Palette>(() => {
    const palette = dark ? palettes.dark : palettes.light
    return background ? { ...palette, background } : palette
  }, [dark, background])

  // A map that is read again keeps its places while no circle changes.
  const shape = map.files
    .map((file) => `${file.path} ${radiusOf(file)}`)
    .join('\n')
  const packing = useMemo(
    () => packFiles(map.files, map.folder),
    [shape, map.folder]
  )
  const graph = useMemo<RawGraph<NodeData, EdgeData>>(() => {
    const color = new Map(
      groups.flatMap((group) => group.files.map((path) => [path, group.color]))
    )
    return {
      nodes: map.files.map((file) => ({
        id: file.path,
        label: nameOf(file.path),
        position: packing.files.get(file.path)!,
        data: {
          file,
          radius: radiusOf(file),
          color: color.get(file.path) ?? null
        }
      })),
      edges: map.imports.map(({ id, source, target }) => ({
        id,
        source,
        target,
        directed: true,
        data: { source, target, color: color.get(source) ?? null }
      }))
    }
  }, [map, groups, packing])

  // The wave: files light up in the order in which a change reaches them.
  const last = impact ? Math.max(...impact.values()) : 0
  const [wave, setWave] = useState({ impact, reached: 0 })
  const reached = reducedMotion
    ? last
    : wave.impact === impact
      ? wave.reached
      : 0
  useEffect(() => {
    if (!impact || reducedMotion || last === 0) return
    let step = 0
    const timer = setInterval(() => {
      step++
      setWave({ impact, reached: step })
      if (step >= last) clearInterval(timer)
    }, STEP)
    return () => clearInterval(timer)
  }, [impact, last, reducedMotion])

  const scene = useRef<FolderScene>({
    files: [],
    bright: null,
    bubbles: [],
    colors,
    dimmed: false,
    names: []
  })
  const createRenderer = useCallback(() => {
    const renderer = new CanvasGraphRenderer<NodeData, EdgeData>({
      worldEdgeStroke: { minPixels: 0.5 },
      labels: {
        mode: 'automatic',
        avoidNodeOverlap: false,
        minZoom: 0.05,
        collisionPadding: 2,
        nodeGap: 2
      }
    })
    renderer.addLayer(createFolderLayer(scene.current))
    renderer.addLayer(createFileNames(scene.current))
    renderer.addLayer(createFolderNames(scene.current))
    return renderer
  }, [])

  const routes = useMemo(() => createRoutes(packing), [packing])
  const edgeAnchors = useMemo<
    GraphEdgeAnchorResolver<NodeData, EdgeData>
  >(() => {
    const known = new Map<unknown, { waypoints: { x: number; y: number }[] }>()
    return ({ edge }) => {
      let anchors = known.get(edge.id)
      if (!anchors) {
        const { source, target } = edge.data!
        anchors = { waypoints: routes(source, target) }
        known.set(edge.id, anchors)
      }
      return anchors
    }
  }, [routes])

  /** Files that change and get a label. Too many would cover the map. */
  const changed = useMemo(() => {
    const all = [...(impact ?? [])].filter(([, distance]) => distance === 0)
    return all.length <= 12 ? all.map(([path]) => path) : []
  }, [impact])

  const theme = useMemo(
    () => ({ backgroundColor: colors.background }),
    [colors]
  )
  const isDense = map.imports.length > 900
  const styleRules = useMemo<GraphStyleRules<NodeData, EdgeData>>(() => {
    return {
      nodes: [
        {
          id: 'file',
          appearance: ({ data }) => {
            const { file, radius, color } = data!
            const distance = impact?.get(file.path)
            const isNamed =
              changed.includes(file.path) ||
              (focus !== null && focus.length <= 3 && focus.includes(file.path))
            return {
              node: {
                fill: colorOf(colors, color),
                stroke: distance === 0 ? colors.accent : colors.background,
                strokeWidth: distance === 0 ? 4 : 1,
                radius
              },
              label: {
                visible: isNamed,
                fill: colors.text,
                fontSize: distance === 0 ? 14 : 11.5,
                fontWeight: distance === 0 ? '700' : '500',
                backgroundFill: colors.background,
                backgroundPadding: 2,
                maxWidth: 180,
                maxLines: 1
              }
            }
          }
        }
      ],
      edges: [
        {
          id: 'import',
          appearance: ({ data }) => {
            const { source, target, color } = data!
            const from = impact?.get(source)
            const to = impact?.get(target)
            const isHit =
              from !== undefined &&
              to !== undefined &&
              from === to + 1 &&
              from <= reached
            const isOwn = source === selected
            return {
              edge: {
                stroke: isHit
                  ? colors.accent
                  : isOwn
                    ? colors.text
                    : colorOf(colors, color),
                strokeWidth: isHit
                  ? from === 1
                    ? 1.75
                    : 1
                  : isOwn
                    ? 1.25
                    : 0.8,
                opacity:
                  impact || focus
                    ? isHit
                      ? from === 1
                        ? 0.9
                        : 0.4
                      : isOwn
                        ? 0.7
                        : focus?.includes(source) && focus.includes(target)
                          ? 0.6
                          : 0.03
                    : isDense
                      ? 0.2
                      : 0.32,
                arrow: { end: false, size: 5 }
              }
            }
          }
        }
      ]
    }
  }, [colors, impact, changed, reached, selected, links, focus, isDense])

  const highlight = useMemo(() => {
    if (impact)
      return {
        highlightedNodeIds: [
          ...[...impact]
            .filter(([, distance]) => distance <= reached)
            .map(([path]) => path),
          ...(selected === null ? [] : (links.from.get(selected) ?? [])).map(
            ({ target }) => target
          )
        ],
        highlightedEdgeIds: []
      }
    return focus ? { highlightedNodeIds: focus, highlightedEdgeIds: [] } : {}
  }, [impact, reached, selected, links, focus])
  const named = useMemo(
    () =>
      graph.nodes.map(({ data }) => ({
        path: data!.file.path,
        name: nameOf(data!.file.path),
        fill: colorOf(colors, data!.color),
        ...packing.files.get(data!.file.path)!
      })),
    [graph, packing, colors]
  )
  Object.assign(scene.current, {
    files: named,
    bright: highlight.highlightedNodeIds
      ? new Set(highlight.highlightedNodeIds)
      : null,
    bubbles: packing.bubbles,
    colors,
    dimmed: impact !== null || focus !== null,
    names: changed.map((path) => ({
      path,
      text: nameOf(path),
      ...packing.files.get(path)!
    }))
  })

  const interactionStyles = useMemo(
    () => ({
      dimmed: { node: { opacity: 0.16 } },
      hover: {
        node: { stroke: colors.accent, strokeWidth: 3 },
        edge: { stroke: colors.accent, strokeWidth: 2, opacity: 1 }
      }
    }),
    [colors]
  )
  const selection = useMemo(
    () => ({ selectedNodeIds: selected === null ? [] : [selected] }),
    [selected]
  )

  const showAll = useCallback(() => {
    const engine = view.current?.getEngine()
    if (!engine) return
    frame(
      engine,
      whole(packing.bubbles, packing.files.values()),
      fit,
      reducedMotion
    )
  }, [packing, fit, reducedMotion])

  useImperativeHandle(handle, () => ({
    fit: showAll,
    toImage: () =>
      view.current?.exportImage({
        scope: 'graph',
        scale: 'fit',
        pixelRatio: 2,
        padding: 48
      })?.dataUrl
  }))

  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(packing)
  latest.current = packing
  // Another map gets a new view. New files on the same map do not move it.
  const place = `${map.name}\n${map.folder}`
  useEffect(() => {
    let timer = 0
    const show = () => {
      const engine = view.current?.getEngine()
      const { bubbles, files } = latest.current
      if (engine) frame(engine, whole(bubbles, files.values()), fit, true)
    }
    show()
    const observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = window.setTimeout(show, 100)
    })
    observer.observe(host.current!)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [place, fit])

  /** Opens the folder under the pointer, one level at a time. */
  function zoomInto(point: { x: number; y: number }) {
    const engine = view.current?.getEngine()
    if (!engine) return
    const { zoom, width, height } = engine.getViewport()
    const next = packing.bubbles
      .filter(({ x, y, r }) => Math.hypot(point.x - x, point.y - y) < r)
      .find(({ r }) => r * 2 * zoom < Math.min(width, height) * 0.7)
    if (next) frame(engine, next, fit, reducedMotion)
  }

  return (
    <div className="graph-host" ref={host}>
      <Graph
        ref={view}
        className="graph"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        fitToViewOnLayout={false}
        rendererFactory={createRenderer}
        theme={theme}
        // A drag moves the map. Files stay inside their folders.
        interactive={{ drag: false }}
        // A click needs no focus ring around the whole graph.
        focusOnPointerDown={false}
        styleRules={styleRules}
        edgeAnchors={edgeAnchors}
        interactionStyleMode="replace"
        interactionStyles={interactionStyles}
        highlight={highlight}
        selection={selection}
        tooltip={(item) =>
          item.type === 'node:tooltip' && item.node.data ? (
            <Tooltip
              file={item.node.data.file}
              used={links.to.get(item.node.data.file.path)?.length ?? 0}
            />
          ) : null
        }
        onSelectionChange={({ selectedNodeIds: [id] }) =>
          onSelect(id === undefined ? null : String(id))
        }
        onNodeClick={({ nodeId }) => onOpen?.(String(nodeId))}
        onCanvasClick={({ worldPoint }) => {
          if (selected === null) zoomInto(worldPoint)
        }}
        ariaLabel={`Map of ${map.name}: ${map.files.length} files, ${map.imports.length} imports`}
      />
    </div>
  )
}

function Tooltip({ file, used }: { file: MapFile; used: number }) {
  return (
    <>
      <strong>{nameOf(file.path)}</strong>
      <br />
      {file.lines.toLocaleString('en-US')} {file.lines === 1 ? 'line' : 'lines'}
      {used > 0 && `, used by ${used} ${used === 1 ? 'file' : 'files'}`}
    </>
  )
}

/** The circle around everything on the map. */
function whole(
  bubbles: readonly Bubble[],
  files: Iterable<{ x: number; y: number; r: number }>
) {
  let r = 1
  for (const circle of [...bubbles, ...files])
    r = Math.max(r, Math.hypot(circle.x, circle.y) + circle.r)
  return { x: 0, y: 0, r }
}

function frame(
  engine: NonNullable<ReturnType<GraphRef<NodeData, EdgeData>['getEngine']>>,
  { x, y, r }: { x: number; y: number; r: number },
  { padding, maxZoom = 3 }: GraphEngineFitOptions,
  atOnce: boolean
) {
  const { width, height } = engine.getViewport()
  const { top, right, bottom, left } = {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    ...(typeof padding === 'object' ? padding : {})
  }
  const free = Math.max(
    80,
    Math.min(width - left - right, height - top - bottom)
  )
  const zoom = Math.max(0.1, Math.min(maxZoom, free / (2 * r)))
  const target = {
    zoom,
    center: {
      x: x - (left - right) / 2 / zoom,
      y: y - (top - bottom) / 2 / zoom
    }
  }
  if (atOnce) engine.setViewport(target)
  else engine.animateViewport(target, { durationMs: 420 })
}
