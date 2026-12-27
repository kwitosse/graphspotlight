/**
 * React component for the 3D view.
 *
 * @packageDocumentation
 * @experimental
 */
'use client'

import {
  createElement,
  useEffect,
  useRef,
  type CSSProperties,
  type ReactElement
} from 'react'
import type { GraphId } from '@graphspotlight/core'
import type { SpatialCamera } from './camera.js'
import {
  createSpatialRenderer,
  type SpatialRenderer,
  type SpatialRendererOptions
} from './renderer.js'
import type { SpatialBinding, SpatialSceneNode } from './scene.js'
import {
  createSpatialSceneSource,
  type SpatialGraphSource,
  type SpatialSceneSource
} from './scene-source.js'

/** @experimental */
export interface SpatialGraphViewProps<NodeData = unknown, EdgeData = unknown> {
  /** The canonical graph store (for example `engine.store`). Never written to. */
  readonly graph: SpatialGraphSource<NodeData, EdgeData>
  readonly binding: SpatialBinding<NodeData>
  /** Controlled camera. Pair with `onCameraChange`. */
  readonly camera?: SpatialCamera
  /** Initial camera for uncontrolled use. */
  readonly defaultCamera?: Partial<SpatialCamera>
  readonly onCameraChange?: (camera: SpatialCamera) => void
  /** Controlled selection by source id; `undefined` leaves selection uncontrolled. */
  readonly selectedId?: GraphId | null
  readonly onSelectionChange?: (node: SpatialSceneNode | null) => void
  readonly highlight?: readonly GraphId[] | null
  readonly label?: string
  readonly theme?: SpatialRendererOptions['theme']
  readonly nodeRadius?: number
  readonly nodeColor?: SpatialRendererOptions['nodeColor']
  readonly wheel?: SpatialRendererOptions['wheel']
  /** Receives the renderer after mount and `null` on unmount. */
  readonly onRenderer?: (renderer: SpatialRenderer | null) => void
  readonly className?: string
  readonly style?: CSSProperties
}

function sameCamera(a: SpatialCamera, b: SpatialCamera): boolean {
  return (
    a.projection === b.projection &&
    a.yaw === b.yaw &&
    a.pitch === b.pitch &&
    a.distance === b.distance &&
    a.fovY === b.fovY &&
    a.target.x === b.target.x &&
    a.target.y === b.target.y &&
    a.target.z === b.target.z
  )
}

/**
 * Thin React binding over {@link createSpatialRenderer}. All behaviour lives
 * in the framework-independent renderer; this component only owns mount,
 * prop synchronisation and cleanup (StrictMode safe).
 *
 * @experimental
 */
export function SpatialGraphView<NodeData = unknown, EdgeData = unknown>(
  props: SpatialGraphViewProps<NodeData, EdgeData>
): ReactElement {
  const host = useRef<HTMLDivElement | null>(null)
  const rendererRef = useRef<SpatialRenderer | null>(null)
  const sourceRef = useRef<SpatialSceneSource<NodeData> | null>(null)
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    const container = host.current
    if (!container) return
    const initial = latest.current
    const source = createSpatialSceneSource(initial.graph, initial.binding)
    const renderer = createSpatialRenderer({
      container,
      scene: source,
      ...((initial.camera ?? initial.defaultCamera)
        ? { camera: initial.camera ?? initial.defaultCamera }
        : {}),
      ...(initial.label === undefined ? {} : { label: initial.label }),
      get theme() {
        return latest.current.theme
      },
      get nodeRadius() {
        return latest.current.nodeRadius
      },
      get wheel() {
        return latest.current.wheel
      },
      get nodeColor() {
        return latest.current.nodeColor
      },
      onCameraChange: (camera) => latest.current.onCameraChange?.(camera),
      onSelectionChange: (node) => latest.current.onSelectionChange?.(node)
    })
    if (initial.selectedId !== undefined) renderer.select(initial.selectedId)
    if (initial.highlight !== undefined)
      renderer.setHighlight(initial.highlight ?? null)
    // Runs after the renderer has taken over the new scene.
    source.subscribe(() => {
      const { selectedId } = latest.current
      if (selectedId != null && renderer.getSelection() === null)
        renderer.select(selectedId)
    })
    sourceRef.current = source
    rendererRef.current = renderer
    initial.onRenderer?.(renderer)
    return () => {
      latest.current.onRenderer?.(null)
      rendererRef.current = null
      sourceRef.current = null
      renderer.dispose()
      source.dispose()
    }
    // The store identity defines the view; other props are synchronised below.
  }, [props.graph])

  useEffect(() => {
    const source = sourceRef.current
    if (source && source.getBinding() !== props.binding)
      source.setBinding(props.binding)
  }, [props.binding])

  useEffect(() => {
    const renderer = rendererRef.current
    if (!renderer || !props.camera) return
    if (!sameCamera(renderer.getCamera(), props.camera))
      renderer.setCamera(props.camera)
  }, [props.camera])

  useEffect(() => {
    const renderer = rendererRef.current
    if (!renderer || props.selectedId === undefined) return
    if ((renderer.getSelection()?.id ?? null) !== props.selectedId)
      renderer.select(props.selectedId)
  }, [props.selectedId])

  useEffect(() => {
    const renderer = rendererRef.current
    if (!renderer || props.highlight === undefined) return
    renderer.setHighlight(props.highlight ?? null)
  }, [props.highlight])

  useEffect(() => {
    const renderer = rendererRef.current
    if (renderer?.getCapabilities().available)
      renderer.canvas.setAttribute(
        'aria-label',
        props.label ?? 'Spatial graph view'
      )
  }, [props.label])

  useEffect(() => {
    const renderer = rendererRef.current
    // Schedules one frame that reads the new values.
    renderer?.setHighlight(renderer.getHighlight())
  }, [props.theme, props.nodeRadius, props.nodeColor])

  return createElement('div', {
    ref: host,
    className: props.className,
    style: { position: 'relative', ...props.style },
    'data-graphora-spatial-view': ''
  })
}
