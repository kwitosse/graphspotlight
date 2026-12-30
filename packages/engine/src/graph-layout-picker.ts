import type { GraphId, Point } from '@graphspotlight/core'
import type {
  CustomGraphLayout,
  LayoutEdgeRoute
} from '@graphspotlight/layouts'
import { isSameLayoutConfiguration } from '@graphspotlight/layouts/runtime'

import { finishLayout } from './binding-props.js'
import { keepFitsClearOf } from './covered-areas.js'
import type { GraphEngineLayoutOptions } from './engine-options.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  graphSurface,
  isOnNarrowGraph,
  keepAttributes,
  markRow,
  paintPanel,
  PANEL_STYLE,
  ROW_STYLE,
  rowHeight,
  UNSEEN_STYLE
} from './graph-items.js'
import { startInitialLayout } from './initial-layout.js'
import { drawPath } from './menu-icon.js'
import { setViewPart } from './view-parts.js'

/**
 * A layout that the picker brings along. `top-down` and `left-right` follow the
 * direction of the edges, `rings` shows how far everything is from one node,
 * `circle` shows cycles, and `organic` puts connected nodes close together.
 */
export type GraphLayoutName =
  'top-down' | 'left-right' | 'rings' | 'circle' | 'organic'

/** A layout of your own in the list. */
export interface GraphLayoutChoice<NodeData = unknown, EdgeData = unknown> {
  readonly id: string
  readonly label: string
  /** One short line below the name that says what the layout is good for. */
  readonly hint?: string
  /** SVG path data on a 24 x 24 grid, such as an icon of `@mdi/js`. */
  readonly icon?: string
  /**
   * The layout, or a function that loads it when someone chooses it, such as
   * `() => import('./my-layout').then((module) => module.create())`.
   */
  readonly layout:
    | CustomGraphLayout<NodeData, EdgeData>
    | (() =>
        | CustomGraphLayout<NodeData, EdgeData>
        | Promise<CustomGraphLayout<NodeData, EdgeData>>)
}

export interface GraphLayoutPickerTexts {
  /** Name of the control. Defaults to `Layout`. */
  readonly title?: string
  /** The layout of the graph itself. Defaults to `Original`. */
  readonly original?: string
  /** Defaults to `How the graph looked before`. */
  readonly originalHint?: string
  /** Shown while a layout takes longer. Defaults to `Arranging…`. */
  readonly arranging?: string
  /** Names of the layouts that the picker brings along, such as `Rings`. */
  readonly names?: Partial<Record<GraphLayoutName, string>>
  /** The lines below these names. An empty text leaves the line out. */
  readonly hints?: Partial<Record<GraphLayoutName, string>>
}

export interface GraphLayoutPickerOptions<
  NodeData = unknown,
  EdgeData = unknown
> {
  /**
   * What people can choose besides the layout of the graph itself. Defaults to
   * all that the picker brings along. `organic` is only there when the graph has
   * a `layout` of its own, because it is the automatic one. With more than 5,000
   * nodes, `top-down` and `left-right` are left out, because they take long.
   */
  readonly layouts?: readonly (
    GraphLayoutName | GraphLayoutChoice<NodeData, EdgeData>
  )[]
  /** The layout to start with, for example one that you stored. Read once. */
  readonly defaultChoice?: string | null
  /** Shows the list from the start, unless it would cover a graph on a phone. */
  readonly defaultOpen?: boolean
  /**
   * How a layout runs after someone chose it. By default, the nodes move to
   * their new places and the whole graph comes into view.
   */
  readonly layoutOptions?: GraphEngineLayoutOptions
  /** Translate the texts. */
  readonly labels?: GraphLayoutPickerTexts
  /** A person or `setChoice` chose a layout. Null is the one of the graph. */
  readonly onChoiceChange?: (choice: string | null) => void
  /** Receives the error of a layout that failed. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphLayoutPickerHandle<
  NodeData = unknown,
  EdgeData = unknown
> {
  /** Removes the control. The nodes stay where they are. */
  (): void
  update(options: GraphLayoutPickerOptions<NodeData, EdgeData>): void
  /** The ID of the chosen layout, or null for the one of the graph itself. */
  getChoice(): string | null
  /**
   * Arranges the graph with this layout. Null goes back to how the graph looked
   * before. The current choice arranges the graph again. Resolves once the nodes
   * have their new places.
   */
  setChoice(choice: string | null): Promise<void>
}

interface Entry<NodeData, EdgeData> {
  readonly id: string | null
  readonly label: string
  readonly hint: string
  readonly icon: string
  load?():
    | CustomGraphLayout<NodeData, EdgeData>
    | Promise<CustomGraphLayout<NodeData, EdgeData>>
  /** The same layout for later data, which moves as little as possible. */
  loadCalm?(): Promise<CustomGraphLayout<NodeData, EdgeData>>
}

/** How the graph looked with one of the choices, until people chose another. */
interface Picture {
  readonly places: ReadonlyMap<string, Point>
  readonly routes: readonly LayoutEdgeRoute[]
  readonly edges: ReadonlySet<string>
  /** The layout of the app at that time, and the center of the rings. */
  readonly appLayout:
    Pick<CustomGraphLayout, 'name' | 'configurationKey'> | undefined
  readonly rootId: GraphId | undefined
  readonly layout:
    Pick<CustomGraphLayout<never, never>, 'name' | 'capabilities'> | undefined
  readonly automatic: unknown
}

const WIDTH = 256
/** A layout that is ready sooner needs no word about it. */
const PATIENCE_MS = 300
/** Layers of more nodes take long, and nobody can follow the arrows in them. */
const MOST_LAYERED = 5_000
const ORIGINAL_ICON = 'M12 5a7 7 0 1 0 7 7h-2a5 5 0 1 1-5-5v3l5-4-5-4z'
const OWN_ICON =
  'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6zM6 6v2h2V6zM16 6v2h2V6zM6 16v2h2v-2zM16 16v2h2v-2z'

const dot = (x: number, y: number, r = 2.4) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`
const circleLine = (r: number) =>
  `M${12 - r} 12a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0zm1 0a${r - 1} ${r - 1} 0 1 1 ${2 * r - 2} 0a${r - 1} ${r - 1} 0 1 1 ${2 - 2 * r} 0z`

const loadLayers = async (direction: 'TB' | 'LR', keepOrder: boolean) =>
  (await import('./layout-choices/layers.js')).createLayers(
    direction,
    keepOrder
  )

const BUILT_IN: Readonly<
  Record<
    GraphLayoutName,
    {
      readonly label: string
      readonly hint: string
      readonly icon: string
      load(
        rootId: GraphId | undefined
      ): Promise<CustomGraphLayout<unknown, unknown>>
      loadCalm?(): Promise<CustomGraphLayout<unknown, unknown>>
    }
  >
> = {
  'top-down': {
    label: 'Top to bottom',
    hint: 'Follows the arrows down',
    icon: `${dot(12, 4)}${dot(5, 19)}${dot(12, 19)}${dot(19, 19)}M11.5 6h1v5h7v6h-1v-5h-6v5h-1v-5h-6v5h-1v-6h7z`,
    load: () => loadLayers('TB', false),
    loadCalm: () => loadLayers('TB', true)
  },
  'left-right': {
    label: 'Left to right',
    hint: 'Follows the arrows to the right',
    icon: `${dot(4, 12)}${dot(19, 5)}${dot(19, 12)}${dot(19, 19)}M6 11.5v1h5v7h6v-1h-5v-6h5v-1h-5v-6h5v-1h-6v7z`,
    load: () => loadLayers('LR', false),
    loadCalm: () => loadLayers('LR', true)
  },
  rings: {
    label: 'Rings',
    hint: 'How far everything is from the selected node',
    icon: `${dot(12, 12)}${circleLine(9)}${dot(12, 3)}${dot(4.2, 16.5)}${dot(19.8, 16.5)}`,
    load: async (rootId) =>
      (await import('./layout-choices/rings.js')).createRings(rootId)
  },
  circle: {
    label: 'Circle',
    hint: 'Shows cycles as circles',
    icon: `${circleLine(8)}${dot(12, 4)}${dot(20, 12)}${dot(12, 20)}${dot(4, 12)}`,
    load: async () =>
      (await import('./layout-choices/circle.js')).createCircle()
  },
  organic: {
    label: 'Organic',
    hint: 'Puts connected nodes close together',
    icon: `${dot(6, 6)}${dot(17, 4)}${dot(12, 13)}${dot(20, 16)}${dot(5, 19)}M6.4 5.3l.8-.7 5.5 7.6-.8.7zM16.4 4.8l.9.4-4.6 8-.9-.4zM12.2 12.4l.3-1 7.6 4.1-.4.9zM11.5 12.2l.8.8-7 6.5-.7-.7z`,
    load: async () =>
      (await import('./layout-choices/organic.js')).createOrganic()
  }
}
const NAMES = Object.keys(BUILT_IN) as readonly GraphLayoutName[]

/**
 * Turns an element into a list of layouts from which people choose how the graph
 * is arranged. Nodes move to their new places, and `Original` brings back how
 * the graph looked before. New data keeps the chosen layout. A layout only loads
 * when someone chooses it. Works with every renderer.
 */
export function attachGraphLayoutPicker<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphLayoutPickerOptions<NodeData, EdgeData> = {}
): GraphLayoutPickerHandle<NodeData, EdgeData> {
  type Layout = CustomGraphLayout<NodeData, EdgeData>
  const state = engine['state']
  if (pickers.has(state))
    throw new Error('This graph already has a layout picker.')
  pickers.add(state)
  const document = element.ownerDocument
  const restoreElement = keepAttributes(element, [
    'style',
    'role',
    'aria-label'
  ])
  let options = initialOptions
  let active = true
  let isOpen = options.defaultOpen === true && !isOnNarrowGraph(engine, element)
  let choice: string | null = null
  /** The node in the middle of the rings. */
  let rootId: GraphId | undefined
  /** Counts the choices, so that a late one does not win. */
  let runs = 0
  let isSlow = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const pictures = new Map<string | null, Picture>()
  let drawnWith: readonly unknown[] = []

  const texts = () => options.labels ?? {}
  function report(error: unknown): void {
    if (!options.onError) throw error
    options.onError(error)
  }

  const isLarge = () => engine.snapshot().nodes.length > MOST_LAYERED

  function listEntries(): readonly Entry<NodeData, EdgeData>[] {
    const { names, hints, original, originalHint } = texts()
    const offered =
      options.layouts ??
      NAMES.filter((name) =>
        name === 'organic'
          ? state.layout !== undefined
          : name === choice || !BUILT_IN[name].loadCalm || !isLarge()
      )
    return [
      {
        id: null,
        label: original ?? 'Original',
        hint: originalHint ?? 'How the graph looked before',
        icon: ORIGINAL_ICON
      },
      ...offered.map((entry): Entry<NodeData, EdgeData> => {
        if (typeof entry !== 'string') {
          const { id, label, hint = '', icon = OWN_ICON, layout } = entry
          return {
            id,
            label,
            hint,
            icon,
            load: () => (typeof layout === 'function' ? layout() : layout)
          }
        }
        const known = Object.hasOwn(BUILT_IN, entry) && BUILT_IN[entry]
        if (!known)
          throw new TypeError(
            `Unknown layout "${String(entry)}". Use ${NAMES.join(', ')}, or an object with id, label and layout.`
          )
        return {
          id: entry,
          label: names?.[entry] ?? known.label,
          hint: hints?.[entry] ?? known.hint,
          icon: known.icon,
          load: () => known.load(rootId) as Promise<Layout>,
          loadCalm: known.loadCalm as (() => Promise<Layout>) | undefined
        }
      })
    ]
  }
  const find = (id: string | null) =>
    listEntries().find((entry) => entry.id === id)

  // ---- Pictures ----

  /** Null while nothing has a place yet. */
  function takePicture(): Picture | null {
    const { nodes, edges } = engine.viewSnapshot()
    const places = new Map(
      nodes.flatMap(({ key, position }) =>
        position ? [[key as string, position] as const] : []
      )
    )
    if (places.size === 0 || places.size < nodes.length) return null
    return {
      places,
      routes: engine.getLayoutArtifacts().edgeRoutes ?? [],
      edges: new Set(edges.map(({ key }) => key)),
      appLayout: state.layout as Picture['appLayout'],
      rootId,
      layout: state.chosenLayout ?? state.layout,
      automatic: state.arrangedTogether['automatic']
    }
  }

  /** The picture of this choice, if it still belongs to what the graph shows. */
  function pictureOf(id: string | null, root: GraphId | undefined) {
    const picture = pictures.get(id)
    if (!picture) return undefined
    const { nodes, edges } = engine.viewSnapshot()
    return picture.rootId === root &&
      (id !== null ||
        isSameLayoutConfiguration(
          picture.appLayout,
          state.layout as Picture['appLayout']
        )) &&
      nodes.every(({ key }) => picture.places.has(key)) &&
      edges.length === picture.edges.size &&
      edges.every(({ key }) => picture.edges.has(key))
      ? picture
      : undefined
  }

  /** A layout that puts everything back, with the lines around the nodes. */
  function createReturn({ places, routes, layout }: Picture): Layout {
    const hasRoutes = routes.length > 0
    return {
      name: layout?.name ?? 'force',
      capabilities: {
        ...layout?.capabilities,
        edgeRoutes: hasRoutes,
        edgeRoutesByDefault: hasRoutes
      },
      run: ({ nodes }, context) => ({
        positions: nodes.map(({ id, key }) => ({
          id,
          key,
          position: places.get(key)!
        })),
        ...(context?.geometry && { provenance: context.geometry.provenance }),
        ...(hasRoutes && { edgeRoutes: { mode: 'replace', items: routes } })
      })
    }
  }

  // ---- Choosing ----

  function selectedNode(): GraphId | undefined {
    const { selectedNodeIds } = engine.getInteractionState()
    return selectedNodeIds.length === 1 ? selectedNodeIds[0] : undefined
  }

  async function choose(
    id: string | null,
    { isFirst = false, isTold = true } = {}
  ): Promise<void> {
    if (!active) return
    const entry = find(id)
    if (!entry) {
      const known = listEntries().flatMap((entry) => entry.id ?? [])
      return report(
        new RangeError(
          `There is no layout "${id}" in this picker. It has ${known.map((name) => `"${name}"`).join(', ')}, and null for the layout of the graph.`
        )
      )
    }
    const own = ++runs
    const isCurrent = () => active && own === runs
    const before = {
      choice,
      layout: state.chosenLayout,
      rootId
    }
    const isAgain = id === choice
    const root =
      id === 'rings'
        ? (selectedNode() ?? (isAgain ? rootId : undefined))
        : undefined
    const isSettled = state.concealment === null && !isLayoutActive()
    if (!isAgain && isSettled) {
      const picture = takePicture()
      if (picture) pictures.set(choice, picture)
    }
    const picture = isAgain ? undefined : pictureOf(id, root)
    choice = id
    rootId = root
    isSlow = false
    clearTimeout(timer)
    timer = setTimeout(() => {
      isSlow = true
      draw()
    }, PATIENCE_MS)
    draw()
    if (isTold && !isAgain) options.onChoiceChange?.(id)
    try {
      const loaded = entry.load?.()
      const layout = loaded instanceof Promise ? await loaded : loaded
      if (!isCurrent()) return
      state.chosenLayout = layout
      if (engine.viewSnapshot().nodes.length === 0) return
      const runOptions: GraphEngineLayoutOptions = {
        animate: !isFirst,
        fitToView: true,
        ...options.layoutOptions
      }
      if (picture) {
        await finishLayout(
          engine,
          () => engine.startLayout(createReturn(picture), runOptions).finished,
          isCurrent,
          runOptions
        )
        if (!isCurrent()) return
        // New data still follows this picture, as if its own layout made it.
        state.arrangedTogether['automatic'] = picture.automatic as never
      } else {
        const next = layout ?? state.layout
        if (next)
          await finishLayout(
            engine,
            () => engine.startLayout(next, runOptions).finished,
            isCurrent,
            runOptions
          )
        else {
          engine.cancelPositionWork()
          await startInitialLayout(engine, { ...runOptions, rearrange: true })
            ?.finished
        }
      }
      const calm = await entry.loadCalm?.()
      if (calm && isCurrent()) state.chosenLayout = calm
    } catch (error) {
      if (!isCurrent()) return
      // The graph still looks as before.
      choice = before.choice
      rootId = before.rootId
      state.chosenLayout = before.layout
      if (isTold && !isAgain) options.onChoiceChange?.(choice)
      report(error)
    } finally {
      if (isCurrent()) {
        clearTimeout(timer)
        isSlow = false
        draw()
      }
    }
  }
  const isLayoutActive = () => state.activeLayoutRuns.size > 0

  // ---- Elements ----

  const toggle = create(document, 'button')
  toggle.type = 'button'
  toggle.addEventListener('click', () => {
    isOpen = !isOpen
    draw()
  })
  const list = create(document, 'ul')
  const status = create(document, 'div', UNSEEN_STYLE)
  status.setAttribute('role', 'status')
  element.append(toggle, list, status)

  function pick(id: string | null): void {
    // The list would hide the graph on a phone.
    const isInside = graphSurface(engine)?.contains(element) === true
    if (isInside && engine.getViewport().width < WIDTH * 2) isOpen = false
    void choose(id)
    if (!isOpen) toggle.focus({ preventScroll: true })
  }

  function draw(): void {
    if (!active || state.destroyed) return
    const theme = engine.getTheme()
    const { width, height } = engine.getViewport()
    const now = [
      ...[choice, isOpen, isSlow, theme, width, height],
      ...[
        options.labels,
        options.layouts,
        state.layout === undefined,
        isLarge()
      ]
    ]
    if (now.every((value, index) => value === drawnWith[index])) return
    drawnWith = now

    const size = rowHeight()
    const inside = graphSurface(engine)?.contains(element) === true
    element.style.cssText = `${PANEL_STYLE}display:flex;flex-direction:column;width:${inside && width > 24 ? `${Math.min(WIDTH, width - 24)}px` : '100%'};${inside && height > 24 ? `max-height:${Math.max(160, height - 24)}px;` : ''}padding:4px;overflow:hidden;`
    paintPanel(element, theme)
    const title = texts().title ?? 'Layout'
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', title)

    const entries = listEntries()
    const current = entries.find(({ id }) => id === choice) ?? entries[0]!
    toggle.style.cssText = `${ROW_STYLE}flex:none;min-height:${size}px;padding:4px 8px;`
    toggle.setAttribute('aria-expanded', String(isOpen))
    const arrow = create(document, 'span', '', isOpen ? '▴' : '▾')
    arrow.setAttribute('aria-hidden', 'true')
    const shown = create(
      document,
      'span',
      'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;opacity:0.75;',
      isSlow ? (texts().arranging ?? 'Arranging…') : current.label
    )
    status.textContent = runs > 0 ? shown.textContent : ''
    toggle.replaceChildren(
      create(document, 'span', 'flex:none;font-weight:600;', title),
      shown,
      arrow
    )

    const { activeElement } = element.getRootNode() as Document | ShadowRoot
    const focused = Array.from(list.children).findIndex((row) =>
      row.contains(activeElement)
    )
    const { scrollTop } = list
    list.style.cssText = `display:${isOpen ? 'block' : 'none'};list-style:none;margin:4px 0 0;padding:4px 0 0;min-height:0;overflow:auto;border-top:1px solid ${theme.edge.stroke};`
    list.setAttribute('aria-label', title)
    list.replaceChildren(
      ...entries.map(({ id, label, hint, icon }) => {
        const isCurrent = id === current.id
        const row = create(document, 'button')
        row.type = 'button'
        row.addEventListener('click', () => pick(id))
        row.style.cssText = `${ROW_STYLE}min-height:${size}px;padding:4px 8px;`
        markRow(row, isCurrent)
        if (isCurrent) row.setAttribute('aria-current', 'true')
        const picture = drawPath(document, icon, 20)
        picture.style.flex = 'none'
        picture.setAttribute('aria-hidden', 'true')
        const words = create(document, 'span', 'min-width:0;')
        words.append(
          create(
            document,
            'span',
            `display:block;${isCurrent ? 'font-weight:600;' : ''}`,
            label
          )
        )
        if (hint)
          words.append(
            create(
              document,
              'span',
              'display:block;font-size:12px;opacity:0.75;',
              hint
            )
          )
        row.append(picture, words)
        const item = create(document, 'li')
        item.append(row)
        return item
      })
    )
    list.scrollTop = scrollTop
    if (focused >= 0)
      list
        .querySelectorAll('button')
        .item(focused)
        ?.focus({ preventScroll: true })
  }

  // ---- Life ----

  const removePart = setViewPart<NodeData, EdgeData, string | null>(
    engine,
    'layout',
    {
      read: () => choice,
      write(next) {
        // A stored view can name a layout that is gone.
        const known = find(next) ? next : null
        if (known !== choice) void choose(known)
      },
      nameOf: (id) => find(id)?.label ?? String(id)
    }
  )
  const stopCovering = keepFitsClearOf(engine, () => element)
  const end = () => {
    active = false
    clearTimeout(timer)
    pickers.delete(state)
  }
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') end()
    else if (type === 'render:after') draw()
  })
  draw()
  if (options.defaultChoice != null)
    void choose(options.defaultChoice, { isFirst: true, isTold: false })

  return Object.assign(
    () => {
      if (active) end()
      state.chosenLayout = undefined
      stopEvents()
      stopCovering()
      removePart()
      toggle.remove()
      list.remove()
      status.remove()
      restoreElement()
    },
    {
      update(next: GraphLayoutPickerOptions<NodeData, EdgeData>) {
        options = next
        draw()
      },
      getChoice: () => choice,
      setChoice: (next: string | null) => choose(next)
    }
  )
}

const pickers = new WeakSet<object>()
