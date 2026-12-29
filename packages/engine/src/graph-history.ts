import type { Point } from '@graphspotlight/core'

import type { GraphEngine } from './graph-engine.js'
import {
  create,
  graphSurface,
  keepAttributes,
  markRow,
  moveCamera,
  nameCloseButton,
  paintPanel,
  PANEL_STYLE,
  placeList,
  ROW_STYLE,
  rowHeight,
  type GraphItemControlOptions,
  type GraphItemSelection,
  UNSEEN_STYLE
} from './graph-items.js'
import type { PathPart } from './graph-path-finder.js'
import type { GraphHiddenItems } from './hidden-items.js'
import {
  describeChange,
  isSameSearch,
  isSameValue,
  partOf,
  stepName,
  type GraphHistoryChange,
  type GraphHistoryPart,
  type HistoryValues
} from './history-steps.js'
import { getViewParts } from './view-parts.js'

export type { GraphHistoryChange, GraphHistoryPart }

/** One step, as plain JSON. */
export interface GraphHistoryStep {
  /** What a person did, such as `Opened Payments`. */
  readonly name: string
  /** How the graph looked after it. Its fields can change in any release. */
  readonly view: Readonly<Record<string, unknown>>
}

/** All steps, as plain JSON. Save it together with a saved view. */
export interface GraphHistoryState {
  /** The oldest first. */
  readonly steps: readonly GraphHistoryStep[]
  /** The place of the step that the graph shows. -1 without steps. */
  readonly current: number
}

export interface GraphHistoryTexts {
  /** Name of the control. Defaults to `History`. */
  readonly group?: string
  readonly back?: string
  readonly forward?: string
  /** Name of the button that opens the list. Defaults to `Steps`. */
  readonly steps?: string
  /** Names a new step. Defaults to texts such as `Selected Orders`. */
  readonly step?: (change: GraphHistoryChange) => string
}

export interface GraphHistoryOptions extends GraphItemControlOptions {
  /**
   * What makes a step. Everything else stays as it is when a person goes back.
   * Defaults to all parts. Read once.
   */
  readonly parts?: readonly GraphHistoryPart[]
  /** Most steps to keep. The oldest go first. Defaults to 50. */
  readonly maxSteps?: number
  /**
   * With the focus on the graph, `<` goes back and `>` goes forward. Defaults to
   * true.
   */
  readonly keys?: boolean
  /** Steps that you stored. Restore the view itself first. */
  readonly defaultState?: GraphHistoryState
  /** Translate the texts. */
  readonly labels?: GraphHistoryTexts
  /** Reports the steps after each change, for example to store them. */
  readonly onHistoryChange?: (state: GraphHistoryState) => void
  /** Receives an error of a step that cannot be restored. */
  readonly onError?: (error: unknown) => void
}

export interface GraphHistoryHandle {
  /** Removes the control. The graph stays as it is. */
  (): void
  update(options: GraphHistoryOptions): void
  /** Returns false when there is no earlier step. */
  back(): boolean
  /** Returns false when there is no later step. */
  forward(): boolean
  /**
   * Goes to the step with this place in the list. The current one shows the graph
   * as it was in this step, for example after `setState`.
   */
  goTo(index: number): boolean
  getState(): GraphHistoryState
  /** Replaces the steps. The graph itself stays as it is. */
  setState(state: GraphHistoryState): void
  /** Forgets all steps and starts again from what the graph shows now. */
  clear(): void
}

interface Camera {
  readonly center: Point
  readonly zoom: number
}

/** The camera has come to rest, or a change is complete. */
const SETTLE_MS = 400
/** A move below this share of the view belongs to the step before it. */
const SMALL_MOVE = 0.25
const SMALL_ZOOM = 1.25
/** What a person does to take the camera over. */
const BY_HAND = ['pointerdown', 'wheel'] as const
/** Controls can also lie outside the graph. The keyboard sends a click too. */
const ANYWHERE = ['pointerdown', 'click'] as const
const CLOSED: PathPart = { isOpen: false, ends: [null, null], index: 0 }

/**
 * Turns an element into buttons that go back and forward through what a person
 * did with the graph: opened groups, filters, a neighborhood, a path, hidden
 * items, selections and moves of the camera. A list names every step. Data and
 * positions stay as they are, so the undo of an editor is independent of it.
 * Works with every renderer.
 */
export function attachGraphHistory<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphHistoryOptions = {}
): GraphHistoryHandle {
  const state = engine['state']
  const document = element.ownerDocument
  const restoreElement = keepAttributes(element, [
    'style',
    'role',
    'aria-label',
    'data-graphspotlight-bar'
  ])
  let options = initialOptions
  validate(options)
  let active = true
  let isOpen = false
  let steps: readonly GraphHistoryStep[] = []
  let current = -1
  const tracks = (part: GraphHistoryPart) =>
    initialOptions.parts?.includes(part) ?? true

  /** What the graph showed at the last look. */
  let known: HistoryValues = {}
  /** What it showed before the current step. */
  let base: HistoryValues = {}
  /** The part whose changes still belong to the current step. */
  let growing: string | null = null
  /** The graph has not come to rest since the last change of the current step. */
  let isFresh = false
  /** The camera may still move because of the current step. */
  let settling = false
  let camera = engine.getViewport()
  /** The camera of the current step when it began to rest. */
  let anchor: Camera = camera
  /** The camera of the step that a person went to. */
  let returning: Camera | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  function toValue(name: string, value: unknown): unknown {
    if (name !== 'path') return value
    // An open panel without both ends shows nothing yet.
    const { isOpen, ends } = value as PathPart
    return isOpen && !ends.includes(null) ? value : CLOSED
  }
  function readValues(): HistoryValues {
    const values: Record<string, unknown> = {}
    for (const [name, part] of getViewParts(engine))
      if (tracks(partOf(name))) values[name] = toValue(name, part.read())
    if (tracks('hidden')) values.hidden = engine.getHiddenItems()
    if (tracks('selection')) {
      const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
      const before = known.selection as GraphItemSelection | undefined
      // The same object as long as nothing changes, so comparing costs nothing.
      values.selection =
        before?.selectedNodeIds === selectedNodeIds &&
        before.selectedEdgeIds === selectedEdgeIds
          ? before
          : { selectedNodeIds, selectedEdgeIds }
    }
    return values
  }
  const readCamera = (): Camera => {
    const { center, zoom } = engine.getViewport()
    return { center, zoom }
  }
  const isBusy = () => engine.getDiagnostics().runtime.activeLayouts > 0
  /** Before the first layout, there is nothing to come back to. */
  const isReady = () =>
    state.concealment === null &&
    engine.getViewState().status === 'current' &&
    engine.snapshot().nodes.length > 0 &&
    !isBusy()

  const toStep = (change: GraphHistoryChange): GraphHistoryStep => ({
    name: options.labels?.step?.(change) ?? stepName(change),
    view: { ...known, ...(tracks('camera') && { camera: readCamera() }) }
  })
  function setCamera(): void {
    if (!tracks('camera') || current < 0) return
    if (isSameValue(steps[current]!.view.camera, readCamera())) return
    steps = steps.map((step, index) =>
      index === current
        ? { ...step, view: { ...step.view, camera: readCamera() } }
        : step
    )
    changed()
  }

  function add(change: GraphHistoryChange, replaces: boolean): void {
    // A new step after going back drops the steps that were ahead.
    steps = [
      ...steps.slice(0, replaces ? current : current + 1),
      toStep(change)
    ]
    steps = steps.slice(-(options.maxSteps ?? 50))
    current = steps.length - 1
    settling = isFresh = true
    rest()
    changed()
  }

  function rest(): void {
    clearTimeout(timer)
    timer = setTimeout(settle, SETTLE_MS)
  }

  /** Looks for something new. Runs with every frame. */
  function look(): void {
    if (!active) return
    if (current < 0) {
      if (!isReady()) return
      known = readValues()
      return add(
        { part: 'start', action: 'change', names: [], count: 0 },
        false
      )
    }
    const viewport = engine.getViewport()
    if (viewport !== camera) {
      if (
        viewport.zoom !== camera.zoom ||
        viewport.center.x !== camera.center.x ||
        viewport.center.y !== camera.center.y
      )
        rest()
      camera = viewport
    }
    const now = readValues()
    // Steps from before a control appeared get what it shows at first.
    const added = [...getViewParts(engine)]
      .filter(([name]) => name in now && !(name in known))
      .map(([name, { first }]) => [name, toValue(name, first)] as const)
    if (added.length > 0) {
      const first = Object.fromEntries(added)
      known = { ...first, ...known }
      steps = steps.map((step) => ({
        ...step,
        view: { ...first, ...step.view }
      }))
    }
    // A control that appears or goes away is no step of a person.
    const name = Object.keys(now).find(
      (name) =>
        name in known &&
        !isSameValue(known[name], now[name]) &&
        // An app that keeps the value itself can answer a step late.
        !isSameValue(now[name], steps[current]!.view[name])
    )
    if (returning || !name) {
      known = now
      return
    }
    const isAlternative =
      growing === name && isSameSearch(name, known[name], now[name])
    const joins = current > 0 && growing === name && (isFresh || isAlternative)
    if (!joins) base = known
    known = now
    growing = name
    if (joins && isSameValue(base[name], now[name])) {
      // Someone took it back at once.
      steps = steps.slice(0, current)
      current--
      growing = null
      changed()
      // The same click can have selected something, which stays.
      known = base
      return look()
    }
    add(describeChange(engine, name, base[name], now[name]), joins)
  }

  /** The graph rests. */
  function settle(): void {
    timer = undefined
    if (!active || current < 0) return
    if (isBusy()) return rest()
    isFresh = false
    if (returning) {
      const target = returning
      returning = null
      known = readValues()
      anchor = target
      // A layout that opened a group moves the camera as well.
      if (!isSameValue(readCamera(), target)) {
        returning = target
        void moveCamera(engine, target, options).finally(() => {
          if (!active || returning !== target) return
          returning = null
          known = readValues()
          camera = engine.getViewport()
        })
      }
      return
    }
    const now = readCamera()
    if (settling) {
      settling = false
      anchor = now
      setCamera()
      return
    }
    if (!tracks('camera')) return
    if (isNear(anchor, now) || current < steps.length - 1) return setCamera()
    growing = null
    add({ part: 'camera', action: 'change', names: [], count: 0 }, false)
  }

  function isNear(a: Camera, b: Camera): boolean {
    const { width, height } = engine.getViewport()
    const distance = Math.hypot(
      a.center.x - b.center.x,
      a.center.y - b.center.y
    )
    const ratio = Math.max(a.zoom / b.zoom, b.zoom / a.zoom)
    return (
      distance * Math.min(a.zoom, b.zoom) <
        SMALL_MOVE * Math.min(width, height) && ratio < SMALL_ZOOM
    )
  }

  function goTo(index: number): boolean {
    if (!active) return false
    look()
    if (!Number.isInteger(index) || !steps[index]) return false
    if (index === current) clearTimeout(timer)
    else if (timer !== undefined && !returning && !isBusy()) {
      // The step that a person leaves keeps the camera of this moment.
      clearTimeout(timer)
      timer = undefined
      setCamera()
    }
    current = index
    growing = null
    settling = false
    const { camera: target, ...values } = steps[index]!.view as {
      readonly camera?: Camera
    } & HistoryValues
    returning = target ?? readCamera()
    try {
      apply(values)
    } catch (error) {
      if (!options.onError) throw error
      options.onError(error)
    }
    if (target) void moveCamera(engine, target, options)
    rest()
    changed()
    return true
  }

  function apply(values: HistoryValues): void {
    const now = readValues()
    const isNew = (name: string) =>
      name in values && !isSameValue(values[name], now[name])
    for (const [name, part] of getViewParts(engine))
      if (isNew(name)) part.write(values[name])
    if (isNew('hidden'))
      engine.setHiddenItems(values.hidden as GraphHiddenItems)
    if (isNew('selection')) {
      const { selectedNodeIds, selectedEdgeIds } =
        values.selection as GraphItemSelection
      const { nodes, edges } = engine.viewSnapshot()
      // The data can have lost some of them.
      const selection: GraphItemSelection = {
        selectedNodeIds: present(selectedNodeIds, [
          ...engine.snapshot().nodes,
          ...nodes
        ]),
        selectedEdgeIds: present(selectedEdgeIds, [
          ...engine.snapshot().edges,
          ...edges
        ])
      }
      if (options.onSelectionChange) options.onSelectionChange(selection)
      else
        engine.setInteractionState({
          ...engine.getInteractionState(),
          ...selection
        })
    }
  }

  const getState = (): GraphHistoryState => ({ steps, current })
  const changed = () => {
    draw()
    options.onHistoryChange?.(getState())
  }

  // The buttons.
  const createButton = (sign: string, action: () => void) => {
    const button = create(document, 'button', '', sign)
    button.type = 'button'
    button.addEventListener('click', action)
    return button
  }
  const back = createButton('←', () => goTo(current - 1))
  const forward = createButton('→', () => goTo(current + 1))
  const toggle = createButton('☰', () => setOpen(!isOpen))
  const list = create(document, 'ol')
  const status = create(document, 'div', UNSEEN_STYLE)
  status.setAttribute('role', 'status')
  let styled: readonly unknown[] = []
  let spoken = -1

  function draw(): void {
    const theme = engine.getTheme()
    const { labels = {} } = options
    if (styled[0] !== theme || styled[1] !== labels) {
      styled = [theme, labels]
      element.style.cssText = `${PANEL_STYLE}position:relative;display:flex;width:max-content;`
      paintPanel(element, theme)
      element.setAttribute('aria-label', labels.group ?? 'History')
      nameCloseButton(back, labels.back ?? 'Back')
      nameCloseButton(forward, labels.forward ?? 'Forward')
      nameCloseButton(toggle, labels.steps ?? 'Steps')
    }
    const size = rowHeight()
    const isAt = { first: current <= 0, last: current >= steps.length - 1 }
    for (const [button, isOff] of [
      [back, isAt.first],
      [forward, isAt.last],
      [toggle, steps.length === 0]
    ] as const) {
      // A disabled button would lose the focus of the keyboard.
      button.setAttribute('aria-disabled', String(isOff))
      button.style.cssText = `${ROW_STYLE}flex:none;justify-content:center;width:${size}px;height:${size}px;padding:0;font-size:16px;${isOff ? 'opacity:0.4;cursor:default;' : ''}`
    }
    toggle.setAttribute('aria-expanded', String(isOpen))
    drawList()
  }

  function drawList(): void {
    list.style.cssText = `${PANEL_STYLE}display:${isOpen ? 'block' : 'none'};position:absolute;z-index:1;width:240px;margin:0;padding:4px;overflow:auto;list-style:none;`
    if (!isOpen) return list.replaceChildren()
    paintPanel(list, engine.getTheme())
    const { activeElement } = element.getRootNode() as Document | ShadowRoot
    const hadFocus = list.contains(activeElement)
    // The newest step is at the top.
    const rows = steps.map(({ name }, index) => {
      const row = create(document, 'button', ROW_STYLE, name)
      row.type = 'button'
      row.style.minHeight = `${rowHeight()}px`
      if (index === current) {
        row.setAttribute('aria-current', 'step')
        row.style.fontWeight = '600'
        markRow(row, true)
      } else if (index > current) row.style.opacity = '0.65'
      row.addEventListener('click', () => goTo(index))
      const entry = create(document, 'li')
      entry.append(row)
      return entry
    })
    list.replaceChildren(...rows.reverse())
    placeList(list, element, graphSurface(engine))
    const row = list.querySelector<HTMLElement>('[aria-current]')
    if (hadFocus) row?.focus({ preventScroll: true })
    row?.scrollIntoView?.({ block: 'nearest' })
  }

  function setOpen(open: boolean): void {
    if (!active) return
    isOpen = open && steps.length > 0
    draw()
    if (isOpen)
      list
        .querySelector<HTMLElement>('[aria-current]')
        ?.focus({ preventScroll: true })
  }

  /** Tells people who cannot see it where they are. */
  function speak(): void {
    if (spoken === current) return
    spoken = current
    status.textContent = steps[current]?.name ?? ''
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      options.keys === false
    )
      return
    const by = event.key === '<' ? -1 : event.key === '>' ? 1 : 0
    if (by === 0 || !isGraphKey(event.target)) return
    if (goTo(current + by)) speak()
    event.preventDefault()
  }
  /** Not a text field above the graph. */
  const isGraphKey = (target: EventTarget | null) => {
    const surface = graphSurface(engine)
    const element = target as HTMLElement
    return (
      element === surface ||
      (element.parentElement === surface &&
        element.hasAttribute('data-graphspotlight-item-list'))
    )
  }
  const onPanelKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !isOpen) return
    // Escape must not also close a dialog around the graph.
    event.preventDefault()
    event.stopPropagation()
    setOpen(false)
    toggle.focus()
  }
  const onLeave = (event: FocusEvent) => {
    if (
      isOpen &&
      event.relatedTarget &&
      !element.contains(event.relatedTarget as Node)
    )
      setOpen(false)
  }
  const takeOver = (event: Event) => {
    // The buttons of the history lie above the graph as well.
    if (element.contains(event.target as Node)) return
    if (isOpen) setOpen(false)
    endReturn()
  }
  /** What comes next is a new step, even right after going back. */
  function endReturn(): void {
    if (!returning) return
    anchor = returning
    returning = null
    known = readValues()
  }
  const onAnywhere = ({ target }: Event) => {
    if (!element.contains(target as Node)) endReturn()
  }
  const surface = graphSurface(engine)
  surface?.addEventListener('keydown', onKeyDown)
  for (const type of BY_HAND) surface?.addEventListener(type, takeOver, true)
  for (const type of ANYWHERE) document.addEventListener(type, onAnywhere, true)
  element.addEventListener('keydown', onPanelKey)
  element.addEventListener('focusout', onLeave)
  element.setAttribute('role', 'group')
  element.setAttribute('data-graphspotlight-bar', '')
  element.append(back, forward, toggle, list, status)

  function end(): void {
    active = false
    returning = null
    clearTimeout(timer)
    for (const type of ANYWHERE)
      document.removeEventListener(type, onAnywhere, true)
  }
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') {
      end()
    } else if (type === 'layout:started') {
      // Where a layout moves the camera belongs to what started it. That can be
      // a new step, which the next frame shows, so `isFresh` stays as it is.
      if (current >= 0 && !returning) settling = true
      if (current >= 0) rest()
    } else if (type === 'render:after' || type === 'hidden:changed') {
      look()
      if (engine.getTheme() !== styled[0]) draw()
    }
  })

  function setState(next: GraphHistoryState): void {
    readState(next)
    steps = [...next.steps]
    current = steps.length === 0 ? -1 : next.current
    known = readValues()
    growing = null
    returning = null
    // `settling` stays: a camera that still moves is no new step.
    camera = engine.getViewport()
    anchor = readCamera()
  }
  if (options.defaultState) setState(options.defaultState)
  draw()
  look()

  return Object.assign(
    () => {
      end()
      stopEvents()
      surface?.removeEventListener('keydown', onKeyDown)
      for (const type of BY_HAND)
        surface?.removeEventListener(type, takeOver, true)
      element.removeEventListener('keydown', onPanelKey)
      element.removeEventListener('focusout', onLeave)
      for (const part of [back, forward, toggle, list, status]) part.remove()
      restoreElement()
    },
    {
      update(next: GraphHistoryOptions) {
        try {
          validate(next)
        } catch (error) {
          if (!next.onError) throw error
          next.onError(error)
          return
        }
        options = next
        if (active) draw()
      },
      back: () => goTo(current - 1),
      forward: () => goTo(current + 1),
      goTo,
      getState() {
        if (active) look()
        return getState()
      },
      setState(next: GraphHistoryState) {
        if (!active) return
        setState(next)
        changed()
      },
      clear() {
        if (!active) return
        steps = []
        current = -1
        growing = null
        look()
        if (current < 0) changed()
      }
    }
  )
}

function present<Id extends string | number>(
  ids: readonly Id[],
  items: readonly { readonly key: string }[]
): readonly Id[] {
  const keys = new Set(items.map(({ key }) => key))
  return ids.filter((id) => keys.has(String(id)))
}

function validate({ maxSteps = 50 }: GraphHistoryOptions): void {
  if (!(Number.isInteger(maxSteps) && maxSteps > 1))
    throw new TypeError(
      'The maxSteps of a history must be a whole number from 2.'
    )
}

/** A stored history can come from anywhere. */
function readState({ steps, current }: GraphHistoryState): void {
  const isValid =
    Array.isArray(steps) &&
    steps.every(
      (step: Partial<GraphHistoryStep> | null) =>
        typeof step?.name === 'string' &&
        typeof step.view === 'object' &&
        step.view !== null
    ) &&
    (steps.length === 0
      ? true
      : Number.isInteger(current) && current >= 0 && current < steps.length)
  if (!isValid)
    throw new TypeError('These are not the steps of a graph history.')
}
