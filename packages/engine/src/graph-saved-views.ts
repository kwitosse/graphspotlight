import type { GraphId } from '@graphspotlight/core'

import { keepFitsClearOf } from './covered-areas.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  graphSurface,
  isOnNarrowGraph,
  keepAttributes,
  markRow,
  moveCamera,
  paintPanel,
  PANEL_STYLE,
  ROW_STYLE,
  rowHeight,
  type GraphItemControlOptions
} from './graph-items.js'
import { groupViewNodeId } from './group-node-id.js'
import { prepareLayoutTransition } from './layout-transition.js'
import { getViewParts, setViewPart } from './view-parts.js'
import {
  applyViewValues,
  isGraphReady,
  isLayoutRunning,
  isSameValue,
  type ViewValues
} from './view-values.js'

/** A view that someone saved under a name, as plain JSON. */
export interface GraphNamedView {
  readonly id: string
  readonly name: string
  /**
   * How the graph looked. New releases can add fields, and views that you stored
   * keep working.
   */
  readonly view: Readonly<Record<string, unknown>>
}

export interface GraphSavedViewsTexts {
  /** Name of the control. Defaults to `Views`. */
  readonly title?: string
  /** Defaults to `Save view`. */
  readonly save?: string
  /** Name of the text field. Defaults to `Name`. */
  readonly name?: string
  /** The name that a new view gets at first. Defaults to `View 3`. */
  readonly newName?: (number: number) => string
  /** Confirms a name. Defaults to `Save`. */
  readonly confirm?: string
  /** Defaults to `Cancel`. */
  readonly cancel?: string
  /** Gives a view what the graph shows now. Defaults to `Update`. */
  readonly update?: string
  /** Defaults to `Rename`. */
  readonly rename?: string
  /** Defaults to `Delete`. */
  readonly remove?: string
  /** Defaults to `Opened Payments`. */
  readonly opened?: (name: string) => string
  /** Defaults to `Saved Payments`. */
  readonly saved?: (name: string) => string
  /** Defaults to `Deleted Payments`. */
  readonly removed?: (name: string) => string
  /** Takes back the last change. Defaults to `Undo`. */
  readonly undo?: string
  /** Shows the graph as it was before a view was opened. Defaults to `Go back`. */
  readonly back?: string
  /**
   * There are no views. Defaults to `Save how the graph looks now, and come back
   * to it later.`
   */
  readonly empty?: string
}

export interface GraphSavedViewsOptions extends GraphItemControlOptions {
  /** The views to start with, for example those that you stored. Read once. */
  readonly defaultViews?: readonly GraphNamedView[]
  /** Opens this view once the graph is there, for example from a link. Read once. */
  readonly defaultViewId?: string
  /** Shows the list from the start, unless it would cover a graph on a phone. */
  readonly defaultOpen?: boolean
  /** People can open views, but not change them. */
  readonly readOnly?: boolean
  /**
   * Opening a view puts nodes back where they were. Defaults to true. Without it,
   * new views are smaller, and nodes stay where they are.
   */
  readonly positions?: boolean
  /** Translate the texts. */
  readonly labels?: GraphSavedViewsTexts
  /** Reports the views after each change. Store them here. */
  readonly onViewsChange?: (views: readonly GraphNamedView[]) => void
  /** Receives an error of a view that cannot be read. */
  readonly onError?: (error: unknown) => void
}

export interface GraphSavedViewsHandle {
  /** Removes the control. The graph stays as it is. */
  (): void
  update(options: GraphSavedViewsOptions): void
  /**
   * Saves what the graph shows now. Without a name, it gets one such as `View 3`.
   * Null before the first layout is ready.
   */
  save(name?: string): GraphNamedView | null
  /**
   * Shows the graph as it was in this view. Waits for the first layout when there
   * is none yet. Returns false when there is no such view.
   */
  open(id: string): boolean
  getViews(): readonly GraphNamedView[]
  /** Replaces all views, for example with those from your server. */
  setViews(views: readonly GraphNamedView[]): void
}

/** What a history sees of it. The count tells two openings apart. */
export interface OpenedView {
  readonly id: string
  readonly name: string
  readonly count: number
}

type Place = readonly [id: GraphId, x: number, y: number]
/** What the visible part of the graph was. Screens differ in size. */
interface Camera {
  readonly center: { readonly x: number; readonly y: number }
  readonly zoom: number
  readonly width: number
  readonly height: number
}
interface ViewState {
  readonly version: 1
  readonly values: ViewValues
  readonly camera: Camera
  readonly nodes?: readonly Place[]
  readonly groups?: readonly Place[]
  readonly pins?: readonly GraphId[]
}

const WIDTH = 256
/** The graph has come to rest. */
const SETTLE_MS = 400
/** An app has answered a change, for example with other closed groups. */
const ANSWER_MS = 40
/** Rounding is no movement. */
const SAME_PLACE = 0.5
const BY_HAND = ['pointerdown', 'wheel', 'keydown'] as const
/** The name of its own view part, which is no part of a view. */
const OWN_PART = 'view'

/**
 * Turns an element into a list of views that people save under a name and open
 * again: closed groups, filters, hidden items, the selection, the places of the
 * nodes and the camera. Your app stores them. Works with every renderer.
 */
export function attachGraphSavedViews<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphSavedViewsOptions = {}
): GraphSavedViewsHandle {
  const state = engine['state']
  const document = element.ownerDocument
  let options = initialOptions
  let views = readViews(options.defaultViews ?? [])
  const restoreElement = keepAttributes(element, [
    'style',
    'role',
    'aria-label'
  ])
  let active = true
  let isOpen = options.defaultOpen === true && !isOnNarrowGraph(engine, element)
  let current: string | null = null
  let opened: OpenedView | null = null
  let openings = 0
  /** The view that waits for the first layout. */
  let waiting: string | null = null
  /** Someone gave a new view its name before the graph was ready. */
  let isSaveAsked = false
  /** What the form names. Without an ID, it is a new view. */
  let naming: { readonly id?: string } | null = null
  let undo: { readonly text: string; run(): void } | null = null
  /** What the graph should look like once everything has come to rest. */
  let goal: ViewState | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let drawnWith: readonly unknown[] = []

  const texts = () => options.labels ?? {}
  const find = (id: string | null | undefined) =>
    views.find((view) => view.id === id)
  const report = (error: unknown) => {
    if (!options.onError) throw error
    options.onError(error)
  }

  // ---- The graph ----

  function readValues(): ViewValues {
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    return {
      ...Object.fromEntries(
        [...getViewParts(engine)]
          .filter(([name]) => name !== OWN_PART)
          .map(([name, part]) => [name, part.read()])
      ),
      hidden: engine.getHiddenItems(),
      selection: { selectedNodeIds, selectedEdgeIds }
    }
  }

  function capture(withPlaces = options.positions !== false): ViewState {
    const { center, zoom, width, height } =
      state.layoutTransition?.camera ?? engine.getViewport()
    const { syntheticPositions } = engine.getViewConfiguration()
    const captured: ViewState = {
      version: 1,
      values: readValues(),
      camera: { center, zoom, width, height },
      ...(withPlaces && {
        nodes: toPlaces(engine.snapshot().nodes),
        groups: toPlaces(syntheticPositions),
        pins: engine.getPinnedNodeIds()
      })
    }
    // The app gets data of its own, the same as after storing it.
    return JSON.parse(JSON.stringify(captured)) as ViewState
  }

  /**
   * Puts everything where it was, or only nodes that have no place yet. Returns
   * false when it is there already.
   */
  function placeNodes(
    { nodes = [], groups = [] }: ViewState,
    onlyMissing = false
  ): boolean {
    const known = new Map(
      engine.snapshot().nodes.map((node) => [node.key, node])
    )
    const moved = nodes.flatMap(([id, x, y]) => {
      const node = known.get(String(id))
      return node &&
        !isAt(node.position, x, y) &&
        !(onlyMissing && node.position)
        ? [{ id: node.id, position: { x, y } }]
        : []
    })
    if (moved.length > 0) engine.store.updateNodePositions(moved)
    if (onlyMissing) return moved.length > 0
    const { grouping, syntheticPositions } = engine.getViewConfiguration()
    const configured = new Set(
      grouping?.groups.map(({ id }) => groupViewNodeId(id))
    )
    const places = new Map(
      syntheticPositions.map(({ id, position }) => [String(id), position])
    )
    const movedGroups = groups.flatMap(([id, x, y]) =>
      configured.has(String(id)) && !isAt(places.get(String(id)), x, y)
        ? [{ id, position: { x, y } }]
        : []
    )
    if (movedGroups.length > 0) engine.setSyntheticNodePositions(movedGroups)
    return moved.length + movedGroups.length > 0
  }

  /** The same part of the graph on a screen of another size. */
  function toCamera({ center, zoom, width, height }: Camera) {
    const viewport = engine.getViewport()
    const scale =
      viewport.width > 0 && viewport.height > 0 && width > 0 && height > 0
        ? Math.min(viewport.width / width, viewport.height / height)
        : 1
    const { minZoom, maxZoom } = viewport
    return {
      center,
      zoom: Math.min(maxZoom, Math.max(minZoom, zoom * scale))
    }
  }

  /** Moves the nodes and the camera at the same time. */
  function move(next: ViewState, isInstant = false): void {
    state.animation?.cancel()
    const transition = prepareLayoutTransition(state, !isInstant)
    const isMoved = placeNodes(next)
    const camera = toCamera(next.camera)
    const { center, zoom } = engine.getViewport()
    const isSameCamera =
      zoom === camera.zoom &&
      center.x === camera.center.x &&
      center.y === camera.center.y
    if (!isMoved && !isInstant) {
      if (!isSameCamera) void moveCamera(engine, camera, options)
      return
    }
    const viewport = isSameCamera
      ? engine.getViewport()
      : engine.setViewport(camera)
    const movement = transition?.start()
    if (isSameCamera) return
    const tell = () => options.onViewportChange?.(viewport)
    if (movement)
      void movement.finished.then(({ status }) => {
        if (active && status === 'completed') tell()
      })
    else tell()
  }

  function apply(next: ViewState, isInstant = false): void {
    goal = next
    clearTimeout(timer)
    const now = readValues()
    // A control that the view does not know yet goes back to its beginning.
    const first = Object.fromEntries(
      [...getViewParts(engine)]
        .filter(([name]) => name !== OWN_PART)
        .map(([name, part]) => [name, part.first])
    )
    const values = { ...first, ...next.values }
    // With a place, the nodes of an opened group need no layout.
    placeNodes(next, true)
    if (next.pins) engine.setPinnedNodeIds(next.pins)
    // The ring of the keyboard would look like a part of the view.
    engine.setInteractionState({
      ...engine.getInteractionState(),
      focusedNodeId: null,
      focusedEdgeId: null
    })
    applyViewValues(engine, values, now, options)
    const arranges = !isSameValue(values.layout, now.layout)
    const start = () => {
      // A chosen layout already moves the nodes to about these places.
      if (!arranges) move(next, isInstant)
      rest()
    }
    // A component closes and opens groups a moment later, which would end the
    // movement.
    if (isInstant || isSameValue({ ...now, ...values }, now)) start()
    else timer = setTimeout(start, ANSWER_MS)
  }
  function rest(): void {
    clearTimeout(timer)
    timer = setTimeout(settle, SETTLE_MS)
  }
  /** Opening a group can run a layout, which moves nodes and the camera. */
  function settle(): void {
    timer = undefined
    if (!active || !goal) return
    if (isLayoutRunning(engine) || state.animation) return rest()
    const reached = goal
    goal = null
    move(reached)
  }
  /** What a person does next counts more than the view. */
  const takeOver = (event: Event) => {
    if (element.contains(event.target as Node)) return
    goal = null
    clearTimeout(timer)
  }

  // ---- Actions ----

  function setViews(next: readonly GraphNamedView[]): void {
    views = next
    draw()
    options.onViewsChange?.(views)
  }
  function newName(): string {
    const names = new Set(views.map(({ name }) => name))
    const toName = texts().newName ?? ((number: number) => `View ${number}`)
    let number = views.length + 1
    // A text without the number would never end.
    while (names.has(toName(number)) && number < 2 * views.length + 2) number++
    return toName(number)
  }
  function save(name?: string): GraphNamedView | null {
    if (!active || !isGraphReady(engine)) return null
    const saved: GraphNamedView = {
      id: `view-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      name: name?.trim() || newName(),
      view: { ...capture() }
    }
    current = saved.id
    undo = null
    say(texts().saved?.(saved.name) ?? `Saved ${saved.name}`)
    setViews([...views, saved])
    return saved
  }
  function open(id: string, isInstant = false): boolean {
    const view = find(id)
    if (!active || !view) return false
    if (!isGraphReady(engine) && !goal) {
      waiting = id
      return true
    }
    waiting = null
    let next: ViewState
    try {
      next = readState(view)
    } catch (error) {
      report(error)
      return false
    }
    const before = capture(true)
    const was = current
    opened = { id, name: view.name, count: ++openings }
    current = id
    const text = texts().back ?? 'Go back'
    undo = isInstant
      ? null
      : {
          text,
          run() {
            opened = null
            current = was
            apply(before)
          }
        }
    if (!isInstant) say(texts().opened?.(view.name) ?? `Opened ${view.name}`)
    apply(next, isInstant)
    draw()
    return true
  }
  const replace = (id: string, change: Partial<GraphNamedView>) =>
    setViews(
      views.map((view) => (view.id === id ? { ...view, ...change } : view))
    )
  function renew(id: string): void {
    const before = find(id)
    if (!before) return
    undo = {
      text: texts().undo ?? 'Undo',
      run: () => replace(id, { view: before.view })
    }
    say(texts().saved?.(before.name) ?? `Saved ${before.name}`)
    replace(id, { view: { ...capture() } })
  }
  function remove(id: string): void {
    const index = views.findIndex((view) => view.id === id)
    const view = views[index]
    if (!view) return
    const wasCurrent = current === id
    if (wasCurrent) current = null
    undo = {
      text: texts().undo ?? 'Undo',
      run() {
        if (wasCurrent) current = id
        const others = [...views]
        others.splice(index, 0, view)
        setViews(others)
        focusPart(id)
      }
    }
    say(texts().removed?.(view.name) ?? `Deleted ${view.name}`)
    setViews(views.filter((other) => other !== view))
    undoButton.focus({ preventScroll: true })
  }

  // ---- Elements ----

  const button = (action: () => void, text = '') => {
    const made = create(document, 'button', '', text)
    made.type = 'button'
    made.addEventListener('click', action)
    return made
  }
  const toggle = button(() => {
    isOpen = !isOpen
    draw()
  })
  const more = create(document, 'div')
  const hint = create(document, 'div')
  const list = create(document, 'ul')
  const saveButton = button(() => startNaming({}))
  const form = create(document, 'form')
  const field = create(document, 'input')
  field.type = 'text'
  const confirmButton = create(document, 'button')
  confirmButton.type = 'submit'
  const cancelButton = button(() => stopNaming())
  form.append(field, confirmButton, cancelButton)
  const footer = create(document, 'div')
  const status = create(document, 'span')
  status.setAttribute('role', 'status')
  const undoButton = button(() => {
    const step = undo
    undo = null
    say('')
    step?.run()
    draw()
    const { activeElement } = element.getRootNode() as Document | ShadowRoot
    if (!element.contains(activeElement)) toggle.focus({ preventScroll: true })
  })
  footer.append(status, undoButton)
  more.append(hint, list, saveButton, form, footer)
  element.append(toggle, more)

  const say = (text: string) => void (status.textContent = text)

  function startNaming(next: { readonly id?: string }): void {
    if (options.readOnly) return
    naming = next
    undo = null
    say('')
    field.value = find(next.id)?.name ?? newName()
    draw()
    field.focus({ preventScroll: true })
    field.select()
  }
  function stopNaming(): void {
    const id = naming?.id
    naming = null
    draw()
    if (id === undefined) saveButton.focus({ preventScroll: true })
    else focusPart(`${id} rename`)
  }
  function submitName(): void {
    isSaveAsked = false
    const name = field.value.trim()
    if (!naming || name === '') return
    const { id } = naming
    if (id === undefined) {
      const saved = save(name)
      if (!saved) {
        // The first layout still runs, so there is nothing to keep yet.
        isSaveAsked = true
        return
      }
      naming = null
      draw()
      return focusPart(saved.id)
    }
    naming = null
    replace(id, { name })
    focusPart(`${id} rename`)
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    submitName()
  })
  form.addEventListener('keydown', (event) => {
    // Escape in an input method only cancels its composition.
    if (event.isComposing || event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    stopNaming()
  })

  const partSelector = (id: string) => `[data-view="${CSS.escape(id)}"]`
  const focusPart = (id: string) =>
    (list.querySelector<HTMLElement>(partSelector(id)) ?? toggle).focus({
      preventScroll: true
    })

  function choose(id: string): void {
    // The list would hide the graph on a phone.
    const isInside = graphSurface(engine)?.contains(element) === true
    if (isInside && engine.getViewport().width < WIDTH * 2) isOpen = false
    naming = null
    open(id)
    draw()
    focusPart(id)
  }

  function draw(): void {
    if (!active || state.destroyed) return
    const theme = engine.getTheme()
    const { width, height } = engine.getViewport()
    const now = [
      ...[views, current, isOpen, naming, undo, status.textContent, theme],
      ...[width, height, options.labels, options.readOnly]
    ]
    if (now.every((value, index) => value === drawnWith[index])) return
    drawnWith = now

    const size = rowHeight()
    const inside = graphSurface(engine)?.contains(element) === true
    element.style.cssText = `${PANEL_STYLE}display:flex;flex-direction:column;width:${inside && width > 24 ? `${Math.min(WIDTH, width - 24)}px` : '100%'};${inside && height > 24 ? `max-height:${Math.max(160, height - 24)}px;` : ''}padding:4px;overflow:hidden;`
    paintPanel(element, theme)
    const title = texts().title ?? 'Views'
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', title)

    toggle.style.cssText = `${ROW_STYLE}flex:none;min-height:${size}px;padding:4px 8px;`
    toggle.setAttribute('aria-expanded', String(isOpen))
    const shown = find(current)
    const arrow = create(document, 'span', '', isOpen ? '▴' : '▾')
    arrow.setAttribute('aria-hidden', 'true')
    toggle.replaceChildren(
      create(document, 'span', 'flex:none;font-weight:600;', title),
      create(
        document,
        'span',
        'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;opacity:0.75;font-variant-numeric:tabular-nums;',
        shown && !isOpen
          ? shown.name
          : views.length > 0
            ? String(views.length)
            : ''
      ),
      arrow
    )

    more.style.cssText = `display:${isOpen ? 'flex' : 'none'};flex-direction:column;min-height:0;margin-top:4px;padding-top:4px;border-top:1px solid ${theme.edge.stroke};`
    hint.style.cssText = `display:${views.length === 0 && !options.readOnly ? 'block' : 'none'};padding:6px 8px;opacity:0.75;`
    hint.textContent =
      texts().empty ??
      'Save how the graph looks now, and come back to it later.'
    drawForm(size)
    drawList(size)

    footer.style.cssText = `display:${status.textContent || undo ? 'flex' : 'none'};flex:none;align-items:center;gap:8px;padding:0 8px;`
    status.style.cssText = 'flex:1;min-width:0;overflow-wrap:anywhere;'
    undoButton.style.cssText = `${ROW_STYLE}flex:none;width:auto;min-height:${size}px;font-weight:600;text-decoration:underline;`
    undoButton.style.display = undo ? '' : 'none'
    undoButton.textContent = undo?.text ?? ''
  }

  function drawForm(size: number): void {
    form.style.cssText = `display:${naming ? 'flex' : 'none'};flex:none;flex-wrap:wrap;gap:4px;padding:4px 8px;`
    field.setAttribute('aria-label', texts().name ?? 'Name')
    // Smaller letters make a phone zoom the page.
    field.style.cssText = `flex:1 1 100%;box-sizing:border-box;min-width:0;min-height:${size}px;font:inherit;font-size:${size > 40 ? 16 : 13}px;color:inherit;background:transparent;border:1px solid currentColor;border-radius:4px;padding:2px 6px;`
    for (const [made, text] of [
      [confirmButton, texts().confirm ?? 'Save'],
      [cancelButton, texts().cancel ?? 'Cancel']
    ] as const) {
      made.style.cssText = `${ROW_STYLE}flex:1;justify-content:center;min-height:${size}px;border:1px solid currentColor;`
      made.textContent = text
    }
    confirmButton.style.fontWeight = '600'
    saveButton.style.cssText = `${ROW_STYLE}flex:none;min-height:${size}px;padding:4px 8px;font-weight:600;`
    if (naming || options.readOnly) saveButton.style.display = 'none'
    saveButton.textContent = `+ ${texts().save ?? 'Save view'}`
  }

  function drawList(size: number): void {
    const { activeElement } = element.getRootNode() as Document | ShadowRoot
    const focused =
      list.contains(activeElement) &&
      (activeElement as HTMLElement).dataset.view
    const { scrollTop } = list
    list.style.cssText = `display:${views.length > 0 ? 'block' : 'none'};list-style:none;margin:0;padding:0;min-height:0;overflow:auto;`
    list.setAttribute('aria-label', texts().title ?? 'Views')
    list.replaceChildren(
      ...views.map(({ id, name }) => {
        const isCurrent = id === current
        const row = button(() => choose(id), name)
        row.dataset.view = id
        row.style.cssText = `${ROW_STYLE}min-height:${size}px;padding:4px 8px;overflow-wrap:anywhere;${isCurrent ? 'font-weight:600;' : ''}`
        markRow(row, isCurrent)
        if (isCurrent) row.setAttribute('aria-current', 'true')
        const entry = create(document, 'li')
        entry.append(row)
        if (isCurrent && !options.readOnly) entry.append(rowActions(id, size))
        return entry
      })
    )
    list.scrollTop = scrollTop
    if (focused)
      list
        .querySelector<HTMLElement>(partSelector(focused))
        ?.focus({ preventScroll: true })
  }

  function rowActions(id: string, size: number): HTMLElement {
    const made = create(
      document,
      'div',
      'display:flex;flex-wrap:wrap;gap:2px;padding:0 2px 4px;'
    )
    made.append(
      ...(
        [
          ['update', texts().update ?? 'Update', renew],
          [
            'rename',
            texts().rename ?? 'Rename',
            (id: string) => startNaming({ id })
          ],
          ['remove', texts().remove ?? 'Delete', remove]
        ] as const
      ).map(([part, text, action]) => {
        const entry = button(() => action(id), text)
        entry.dataset.view = `${id} ${part}`
        entry.style.cssText = `${ROW_STYLE}width:auto;min-height:${size}px;padding:2px 6px;text-decoration:underline;`
        return entry
      })
    )
    return made
  }

  // ---- Life ----

  const removePart = setViewPart<NodeData, EdgeData, OpenedView | null>(
    engine,
    OWN_PART,
    {
      read: () => opened,
      // A history went to another step, which now decides how the graph looks.
      write(next) {
        opened = next
        current = next?.id ?? null
        goal = null
        undo = null
        say('')
        draw()
      }
    }
  )
  for (const type of BY_HAND) document.addEventListener(type, takeOver, true)
  const stopCovering = keepFitsClearOf(engine, () => element)
  const end = () => {
    active = false
    clearTimeout(timer)
    for (const type of BY_HAND)
      document.removeEventListener(type, takeOver, true)
  }
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') end()
    else if (type === 'render:after') {
      if (waiting !== null && isGraphReady(engine)) open(waiting, true)
      if (isSaveAsked && isGraphReady(engine)) submitName()
      draw()
    }
  })
  draw()
  if (options.defaultViewId !== undefined) open(options.defaultViewId, true)

  return Object.assign(
    () => {
      end()
      stopEvents()
      stopCovering()
      removePart()
      toggle.remove()
      more.remove()
      restoreElement()
    },
    {
      update(next: GraphSavedViewsOptions) {
        options = next
        if (options.readOnly) naming = null
        draw()
      },
      save,
      open: (id: string) => open(id),
      getViews: () => views,
      setViews(next: readonly GraphNamedView[]) {
        if (!active) return
        const read = readViews(next)
        naming = null
        undo = null
        say('')
        setViews(read)
      }
    }
  )
}

const round = (value: number) => Math.round(value * 10) / 10

const toPlaces = (
  items: readonly {
    readonly id: GraphId
    readonly position: { readonly x: number; readonly y: number } | null
  }[]
): readonly Place[] =>
  items.flatMap(({ id, position }) =>
    position ? [[id, round(position.x), round(position.y)] as const] : []
  )

const isAt = (
  position: { readonly x: number; readonly y: number } | null | undefined,
  x: number,
  y: number
) =>
  !!position &&
  Math.abs(position.x - x) < SAME_PLACE &&
  Math.abs(position.y - y) < SAME_PLACE

/** Stored views can come from anywhere. */
function readViews(
  views: readonly GraphNamedView[]
): readonly GraphNamedView[] {
  const ids = new Set<string>()
  const isValid =
    Array.isArray(views) &&
    views.every((view: Partial<GraphNamedView> | null) => {
      if (
        typeof view?.id !== 'string' ||
        typeof view.name !== 'string' ||
        typeof view.view !== 'object' ||
        view.view === null ||
        ids.has(view.id)
      )
        return false
      ids.add(view.id)
      return true
    })
  if (!isValid)
    throw new TypeError(
      'Saved views must be a list of views from onViewsChange, each with its own id.'
    )
  return [...views]
}

function readState({ name, view }: GraphNamedView): ViewState {
  const { version, values, camera, nodes, groups, pins } =
    view as Partial<ViewState>
  const isNumber = (value: unknown) => Number.isFinite(value)
  const isPlaces = (places: unknown) =>
    places === undefined ||
    (Array.isArray(places) &&
      places.every(
        (place) =>
          Array.isArray(place) && isNumber(place[1]) && isNumber(place[2])
      ))
  const isValid =
    version === 1 &&
    typeof values === 'object' &&
    values !== null &&
    [camera?.center?.x, camera?.center?.y, camera?.zoom].every(isNumber) &&
    camera!.zoom > 0 &&
    isPlaces(nodes) &&
    isPlaces(groups) &&
    (pins === undefined || Array.isArray(pins))
  if (!isValid)
    throw new TypeError(
      `The saved view "${name}" cannot be read. Pass on what onViewsChange reported, without changes.`
    )
  return view as unknown as ViewState
}
