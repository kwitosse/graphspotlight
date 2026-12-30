import type { GraphId, Point } from '@graphspotlight/core'
import {
  createGraphAnnotationLayer,
  GraphAnnotationPublicationError,
  worldToScreen,
  type GraphAnnotation,
  type GraphAnnotationAnchor,
  type GraphAnnotationLayer,
  type GraphLayerHandle,
  type GraphNoteState
} from '@graphspotlight/renderer'
import {
  isNote,
  numberNotes,
  parseOpaqueColor,
  readableInk
} from '@graphspotlight/renderer/internal'

import type { GraphEngine } from './graph-engine.js'
import type { NoteChange, NotesHost, GraphNotesSort } from './graph-notes.js'
import { getItemPlace } from './item-place.js'
import { placesAround } from './note-place.js'
import { attachNotePointer } from './note-pointer.js'
import { createViewMover } from './view-mover.js'

/** Moving a node changes the graph with every frame. */
const REFRESH_MS = 120
const ROWS = 100
const WIDTH = 288
const SORTS: readonly GraphNotesSort[] = ['number', 'newest', 'type', 'author']
const SORT_TEXTS = {
  number: 'By number',
  newest: 'Newest first',
  type: 'By type',
  author: 'By author'
}
/** The choice for notes without a type. No type can have this ID. */
const NO_TYPE = ' '
const DEFAULT_COLOR = '#fff5b3'

/** The part of the control that loads on its own. */
export function createNotesPanel<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  host: NotesHost
) {
  const { tools } = host
  const { create, ROW_STYLE, rowHeight } = tools
  const state = engine['state']
  const document = element.ownerDocument
  const bringIntoView = createViewMover(engine, element, tools)

  let options = host.options
  let registry = options.notes
  let isOpen =
    options.defaultOpen === true && !tools.isOnNarrowGraph(engine, element)
  let typeFilter = ''
  let stateFilter: GraphNoteState | '' = options.defaultState ?? ''
  let sort: GraphNotesSort = options.defaultSort ?? 'number'
  let current: string | null = null
  let rowCount = ROWS
  let removed: { note: GraphAnnotation; index: number } | null = null
  /** The note that the form writes. Without an ID, it is a new one. */
  let draft: { id?: string; anchor: GraphAnnotationAnchor } | null = null
  let isActive = true
  let timer: ReturnType<typeof setTimeout> | undefined
  let drawnWith: readonly unknown[] = []
  let stopOpening: (() => void) | undefined

  // ---- Elements ----

  const button = (action: () => void) => {
    const made = create(document, 'button')
    made.type = 'button'
    made.addEventListener('click', action)
    return made
  }
  const toggle = button(() => {
    isOpen = !isOpen
    draw()
  })
  const more = create(document, 'div')
  const choices = create(document, 'div')
  const createSelect = (change: (value: string) => void) => {
    const select = create(document, 'select')
    select.addEventListener('change', () => {
      change(select.value)
      rowCount = ROWS
      filter()
      draw()
    })
    return select
  }
  const typeSelect = createSelect((value) => (typeFilter = value))
  const stateSelect = createSelect(
    (value) => (stateFilter = value as typeof stateFilter)
  )
  const sortSelect = createSelect((value) => (sort = value as GraphNotesSort))
  choices.append(typeSelect, stateSelect, sortSelect)
  const actions = create(document, 'div')
  const addButton = button(() => startNote())
  const allButton = button(() => shrinkAll())
  actions.append(addButton, allButton)
  const form = create(document, 'form')
  const formPlace = create(document, 'div')
  const textarea = create(document, 'textarea')
  textarea.rows = 3
  const formType = create(document, 'select')
  const saveButton = create(document, 'button')
  saveButton.type = 'submit'
  const cancelButton = button(() => closeForm())
  form.append(formPlace, textarea, formType, saveButton, cancelButton)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    save()
  })
  textarea.addEventListener('input', () => {
    saveButton.disabled = textarea.value.trim() === ''
  })
  form.addEventListener('keydown', (event) => {
    // Escape in an input method only cancels its composition.
    if (event.isComposing) return
    if (event.key === 'Escape') closeForm()
    else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) save()
    else return
    event.preventDefault()
    event.stopPropagation()
  })
  const list = create(document, 'div')
  const footer = create(document, 'div')
  const status = create(document, 'span')
  status.setAttribute('role', 'status')
  const undoButton = button(() => undoRemoval())
  footer.append(status, undoButton)
  more.append(choices, actions, form, list, footer)
  const parts = [toggle, more]
  element.append(...parts)

  // ---- Notes ----

  const texts = () => options.labels ?? {}
  const annotations = () => registry.getState().annotations
  const find = (id: string | null | undefined) =>
    annotations().find((note) => note.id === id)
  const stateOf = (note: GraphAnnotation): GraphNoteState =>
    note.state ?? 'open'
  const typeOf = (note: GraphAnnotation) =>
    options.types?.find(({ id }) => id === note.type)
  const typeName = (note: GraphAnnotation) =>
    typeOf(note)?.name ?? note.type ?? ''
  const matches = (note: GraphAnnotation) =>
    (typeFilter === '' ||
      (typeFilter === NO_TYPE
        ? note.type === undefined
        : note.type === typeFilter)) &&
    (stateFilter === '' || stateOf(note) === stateFilter)

  /** Runs a change of the registry. False when the registry refuses it. */
  function change(run: () => void): boolean {
    status.textContent = ''
    try {
      run()
    } catch (error) {
      // The change is made, but another listener failed.
      if (error instanceof GraphAnnotationPublicationError) host.report(error)
      else {
        status.textContent = error instanceof Error ? error.message : ''
        draw()
        return false
      }
    }
    return true
  }
  const edit = (id: string, next: NoteChange) => {
    const note = find(id)
    return (
      note !== undefined && change(() => registry.upsert({ ...note, ...next }))
    )
  }

  function sorted(): readonly GraphAnnotation[] {
    const found = annotations().filter((note) => isNote(note) && matches(note))
    if (sort === 'number') return found
    if (sort === 'newest')
      return found.sort(
        (a, b) => (b.createdAt ?? -Infinity) - (a.createdAt ?? -Infinity) || 0
      )
    const order = options.types?.map(({ id }) => id) ?? []
    /** Notes without a value come last. */
    const rank = (note: GraphAnnotation) => {
      if (note.type === undefined) return Infinity
      const place = order.indexOf(note.type)
      return place < 0 ? order.length : place
    }
    if (sort === 'type')
      return found.sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)))
    return found.sort((a, b) =>
      a.author === b.author
        ? 0
        : a.author === undefined
          ? 1
          : b.author === undefined
            ? -1
            : a.author.localeCompare(b.author)
    )
  }

  // ---- The graph ----

  let layer: GraphAnnotationLayer
  let ownLayer: GraphLayerHandle | null = null
  let layerWith: readonly unknown[] = []
  function connectLayer(): void {
    const { fontFamily } = engine.getTheme().label
    const next = [
      registry,
      options.layer,
      JSON.stringify([options.types ?? [], fontFamily])
    ]
    if (next.every((value, index) => value === layerWith[index])) return
    // Types that are wrong leave the old layer in place.
    const made =
      options.layer ??
      createGraphAnnotationLayer({
        id: 'graphspotlight-notes',
        registry,
        sourceContext: () => ({
          source: engine.snapshot(),
          view: engine.viewSnapshot()
        }),
        makeRoom: true,
        numbers: true,
        leaders: true,
        style: { fontFamily },
        ...(options.types && { types: options.types })
      })
    disconnectLayer()
    layerWith = next
    layer = made
    if (options.layer) return
    const { renderer } = state
    const layers = renderer && tools.getGraphLayers(renderer)
    if (!layers) throw tools.missingLayersError('GraphNotes')
    ownLayer = layers.addLayer(made)
    filter()
    layer.setCurrent(current)
  }
  function disconnectLayer(): void {
    if (ownLayer) ownLayer.dispose()
    // An app keeps its own layer.
    else if (layerWith.length > 0) {
      layer.setFilter(null)
      layer.setCurrent(null)
    }
    ownLayer = null
  }
  /** The graph shows the same notes as the list. */
  function filter(): void {
    layer.setFilter(
      typeFilter === '' && stateFilter === ''
        ? null
        : (note) => !isNote(note) || matches(note)
    )
  }
  function setCurrent(id: string | null): void {
    current = id
    layer.setCurrent(id)
  }

  const itemOf = (anchor: GraphAnnotationAnchor) =>
    anchor.type === 'world'
      ? undefined
      : tools.findItem(engine.snapshot(), anchor.type, anchor.id)

  /** What the graph shows for the owner of a note: itself, or its closed group. */
  function readShown() {
    const view = engine.getViewState()
    if (view.status !== 'current') return null
    const { provenance, nodes, edges } = view.snapshot
    const own = new Set<string>()
    const groups = new Map<string, (typeof nodes)[number]>()
    provenance.nodes.forEach((item, index) => {
      if (item.kind === 'source')
        for (const key of item.sourceNodeKeys) own.add(`node ${key}`)
      else {
        for (const key of item.sourceNodeKeys)
          groups.set(`node ${key}`, nodes[index]!)
        for (const key of item.sourceEdgeKeys)
          groups.set(`edge ${key}`, nodes[index]!)
      }
    })
    provenance.edges.forEach((item, index) => {
      if (item.kind === 'source' && edges[index])
        for (const key of item.sourceEdgeKeys) own.add(`edge ${key}`)
    })
    return { own, groups }
  }
  const keyOf = (anchor: GraphAnnotationAnchor) =>
    anchor.type === 'world' ? '' : `${anchor.type} ${anchor.id}`

  function placeOf(anchor: GraphAnnotationAnchor): Point | undefined {
    if (anchor.type === 'world') return anchor.position
    const item = itemOf(anchor)
    if (!item) return undefined
    const ends = item.type === 'node' ? [item.node] : [item.source, item.target]
    const [from, to = from] = ends.map((node) => node?.position)
    if (!from || !to) return undefined
    return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
  }

  function goTo(id: string): void {
    const note = find(id)
    if (!note || state.destroyed) return
    stopOpening?.()
    stopOpening = undefined
    // The app can ask for a note that a choice hides.
    if (!matches(note)) typeFilter = stateFilter = ''
    filter()
    setCurrent(id)
    rowCount = Math.max(rowCount, sorted().indexOf(note) + 1)
    const { anchor } = note
    const item = itemOf(anchor)
    const shown = readShown()
    const isShown = shown?.own.has(keyOf(anchor))
    const point = placeOf(anchor)
    if (anchor.type === 'world' || isShown) {
      if (item) tools.selectItem(engine, item, options)
    } else {
      if (options.openGroups && item?.type === 'node')
        stopOpening = tools.openItem(engine, item.node.key, options)
      const group = shown?.groups.get(keyOf(anchor))
      if (!stopOpening && group) {
        tools.selectItem(engine, { type: 'node', node: group }, options)
        tools.showItem(engine, { type: 'node', node: group }, options)
      }
    }
    // The list would hide the place on a phone.
    const isInside = tools.graphSurface(engine)?.contains(element) === true
    if (isInside && engine.getViewport().width < WIDTH * 2) isOpen = false
    draw()
    if (point && (anchor.type === 'world' || isShown)) {
      const { zoom, width, height } = engine.getViewport()
      const drawn = layer
        .getResolution()
        ?.annotations.find(({ annotation }) => annotation === note)
      const { x: dx, y: dy } = drawn?.center
        ? {
            x: drawn.center.x - drawn.anchor!.x,
            y: drawn.center.y - drawn.anchor!.y
          }
        : { x: 0, y: 0 }
      // A paper far away must not push its node out of the view.
      const isNear = Math.abs(dx) < width / 3 && Math.abs(dy) < height / 3
      const paper = isNear
        ? [{ x: point.x + dx / zoom, y: point.y + dy / zoom }]
        : []
      bringIntoView([point, ...paper], options)
    }
  }

  /** Where a note next to its node or edge can stand. The best place first. */
  function placesFor(note: GraphAnnotation) {
    const { anchor } = note
    if (anchor.type === 'world') return []
    const place = getItemPlace(state, anchor)
    const point = placeOf(anchor)
    if (!place || !point) return [{ x: 0, y: -60 }]
    const { left, top, right, bottom } = place.bounds
    const isNode = anchor.type === 'node'
    const center = isNode
      ? worldToScreen(engine.getViewport(), point)
      : { x: left, y: top }
    return placesAround(
      center,
      layer.measure(note),
      isNode
        ? { width: right - left, height: bottom - top }
        : { width: 0, height: 0 },
      tools.createPresentationSnapshot(state),
      layer.getResolution(),
      note.id
    )
  }

  // ---- Actions ----

  function selectedAnchor(): GraphAnnotationAnchor {
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    const chosen: readonly { type: 'node' | 'edge'; id: GraphId }[] = [
      ...selectedNodeIds.map((id) => ({ type: 'node' as const, id })),
      ...selectedEdgeIds.map((id) => ({ type: 'edge' as const, id }))
    ]
    const only = chosen.length === 1 ? chosen[0]! : undefined
    // A closed group is no part of the data.
    if (only && itemOf(only)) return only
    return { type: 'world', position: { ...engine.getViewport().center } }
  }

  function startNote(anchor?: GraphAnnotationAnchor): void {
    if (options.readOnly) return
    openForm({ anchor: anchor ?? selectedAnchor() })
  }
  function openForm(next: NonNullable<typeof draft>): void {
    const note = find(next.id)
    draft = next
    isOpen = true
    removed = null
    status.textContent = ''
    textarea.value = note?.text ?? ''
    const type = note ? note.type : typeFilter
    draw()
    formType.value = type && type !== NO_TYPE ? type : NO_TYPE
    saveButton.disabled = textarea.value.trim() === ''
    textarea.focus()
  }
  function closeForm(): void {
    const id = draft?.id
    draft = null
    status.textContent = ''
    draw()
    if (id === undefined) addButton.focus()
    else focusRow(id)
  }
  function save(): void {
    const text = textarea.value.trim()
    if (!draft || text === '') return
    const type = formType.value === NO_TYPE ? undefined : formType.value
    const { id } = draft
    const existing = find(id)
    let note: GraphAnnotation
    if (existing) {
      note = { ...existing, text, type }
    } else {
      const { author } = options
      note = {
        id: id ?? `note-${Date.now().toString(36)}-${randomPart()}`,
        text,
        anchor: draft.anchor,
        ...(type !== undefined && { type }),
        ...(author && { author }),
        createdAt: Date.now(),
        state: 'open'
      }
      const [screenOffset] = placesFor(note)
      if (screenOffset) note = { ...note, screenOffset }
    }
    if (!change(() => registry.upsert(note))) return
    draft = null
    if (!matches(note)) typeFilter = stateFilter = ''
    filter()
    if (!existing) goTo(note.id)
    else draw()
    focusRow(note.id)
  }

  function remove(id: string): void {
    const index = annotations().findIndex((note) => note.id === id)
    const note = annotations()[index]
    if (!note) return
    const place = sorted().indexOf(note)
    if (!change(() => registry.remove(id))) return
    removed = { note, index }
    if (current === id) setCurrent(null)
    status.textContent = texts().removed ?? 'Note deleted'
    draw()
    const next = sorted()[Math.min(place, sorted().length - 1)]
    if (next) focusRow(next.id)
    else undoButton.focus()
  }
  function undoRemoval(): void {
    if (!removed) return
    const { note, index } = removed
    const others = [...annotations()]
    others.splice(index, 0, note)
    if (!change(() => registry.replace(others))) return
    removed = null
    status.textContent = ''
    if (!matches(note)) typeFilter = stateFilter = ''
    filter()
    setCurrent(note.id)
    draw()
    focusRow(note.id)
  }

  /** What is done makes room for the rest. */
  const setState = (id: string, next: GraphNoteState) =>
    edit(id, { state: next, collapsed: next === 'done' })

  function shrinkAll(): void {
    const shown = new Set(sorted())
    const collapsed = [...shown].some((note) => !note.collapsed)
    change(() =>
      registry.replace(
        annotations().map((note) =>
          shown.has(note) ? { ...note, collapsed } : note
        )
      )
    )
  }

  /** Puts a note elsewhere without a pointer: to the next side of its owner. */
  function move(id: string): void {
    const note = find(id)
    if (!note) return
    if (note.anchor.type === 'world') {
      const position = { ...engine.getViewport().center }
      edit(id, { anchor: { type: 'world', position } })
      return
    }
    const places = placesFor(note)
    const { x, y } = note.screenOffset ?? { x: 0, y: 0 }
    const turn = (point: Point) => Math.atan2(point.y, point.x)
    /** Clockwise, so that every side has its turn. */
    const after = (point: Point) => {
      const angle = turn(point) - turn({ x, y })
      return angle > 0.1 ? angle : angle + 2 * Math.PI
    }
    const [next] = [...places].sort((a, b) => after(a) - after(b))
    if (next) edit(id, { screenOffset: next })
  }

  const surface = tools.graphSurface(engine)
  const stopPointer =
    surface &&
    attachNotePointer(surface, {
      layer: () => layer,
      canDrag: () => !options.readOnly,
      press({ id }) {
        const note = find(id)
        if (!note) return
        setCurrent(id)
        edit(id, { collapsed: !note.collapsed })
        draw()
      },
      drag(from, by) {
        const { anchor, screenOffset = { x: 0, y: 0 }, shape } = from
        const { zoom } = engine.getViewport()
        current = from.id
        layer.setCurrent(from.id)
        edit(
          from.id,
          anchor.type === 'world' && !shape
            ? {
                anchor: {
                  type: 'world',
                  position: {
                    x: anchor.position.x + by.x / zoom,
                    y: anchor.position.y + by.y / zoom
                  }
                }
              }
            : {
                screenOffset: {
                  x: screenOffset.x + by.x,
                  y: screenOffset.y + by.y
                }
              }
        )
      }
    })

  // ---- Drawing ----

  const focusRow = (id: string) =>
    (
      list.querySelector<HTMLElement>(
        `[data-note="${CSS.escape(`${id} row`)}"]`
      ) ?? toggle
    ).focus({ preventScroll: true })

  function timeText(time: number): string {
    try {
      return (
        options.formatTime?.(time) ??
        new Date(time).toLocaleDateString(undefined, { dateStyle: 'medium' })
      )
    } catch (error) {
      host.report(error)
      return ''
    }
  }

  function placeText(
    { anchor }: GraphAnnotation,
    shown: ReturnType<typeof readShown>
  ): string {
    if (anchor.type === 'world') return ''
    const item = itemOf(anchor)
    if (!item) return texts().missing ?? 'No longer in the graph'
    const name = tools.listName(item)
    return shown && !shown.own.has(keyOf(anchor))
      ? `${name} (${texts().hidden ?? 'hidden'})`
      : name
  }

  function fillSelect(
    select: HTMLSelectElement,
    entries: readonly (readonly [value: string, text: string])[],
    value: string
  ): void {
    const theme = engine.getTheme()
    select.replaceChildren(
      ...entries.map(([value, text]) => {
        const option = create(document, 'option', '', text)
        option.value = value
        // Windows paints the open list itself.
        option.style.background = theme.backgroundColor
        option.style.color = theme.label.fill
        return option
      })
    )
    select.value = value
  }

  function draw(): void {
    if (!isActive || state.destroyed) return
    const theme = engine.getTheme()
    const { width, height } = engine.getViewport()
    const { activeElement } = element.getRootNode() as Document | ShadowRoot
    const all = annotations().filter(isNote)
    const notes = sorted()
    const shown = readShown()
    const places = new Map(
      notes.slice(0, rowCount).map((note) => [note.id, placeText(note, shown)])
    )
    const now = [
      ...[annotations(), JSON.stringify([...places]), current, isOpen, draft],
      ...[typeFilter, stateFilter, sort, rowCount, removed, theme],
      ...[width, height, options.labels, options.types, options.readOnly],
      ...[options.formatTime, status.textContent, draft && draftPlace()]
    ]
    if (now.every((value, index) => value === drawnWith[index])) return
    drawnWith = now

    const size = rowHeight()
    const inside = tools.graphSurface(engine)?.contains(element) === true
    element.style.cssText = `${tools.PANEL_STYLE}display:flex;flex-direction:column;width:${inside && width > 24 ? `${Math.min(WIDTH, width - 24)}px` : '100%'};${inside && height > 24 ? `max-height:${Math.max(160, height - 24)}px;` : ''}padding:4px;overflow:hidden;`
    tools.paintPanel(element, theme)
    const { title = 'Notes' } = texts()
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', title)

    const openCount = all.filter((note) => stateOf(note) === 'open').length
    toggle.style.cssText = `${ROW_STYLE}flex:none;min-height:${size}px;padding:4px 8px;`
    toggle.setAttribute('aria-expanded', String(isOpen))
    const arrow = create(document, 'span', '', isOpen ? '▴' : '▾')
    arrow.setAttribute('aria-hidden', 'true')
    toggle.replaceChildren(
      create(document, 'span', 'flex:1;font-weight:600;', title),
      create(
        document,
        'span',
        'opacity:0.75;font-variant-numeric:tabular-nums;',
        texts().openCount?.(openCount) ?? `${openCount} open`
      ),
      arrow
    )

    more.style.cssText = `display:${isOpen ? 'flex' : 'none'};flex-direction:column;min-height:0;margin-top:4px;padding-top:4px;border-top:1px solid ${theme.edge.stroke};`
    drawChoices(all, size)
    drawForm(size)

    footer.style.cssText = `display:${status.textContent || removed ? 'flex' : 'none'};flex:none;align-items:center;gap:8px;padding:4px 8px;`
    status.style.flex = '1'
    undoButton.style.cssText = `${ROW_STYLE}flex:none;width:auto;min-height:${size}px;font-weight:600;text-decoration:underline;`
    undoButton.style.display = removed ? '' : 'none'
    undoButton.textContent = texts().undo ?? 'Undo'

    const focused =
      list.contains(activeElement) &&
      (activeElement as HTMLElement).dataset.note
    if (isOpen) drawList(notes, all, places)
    if (!focused || !isOpen) return
    const same = list.querySelector<HTMLElement>(
      `[data-note="${CSS.escape(focused)}"]`
    )
    // The filter can take the note away that someone just marked as done.
    ;(same ?? list.querySelector<HTMLElement>('[data-note]') ?? toggle).focus({
      preventScroll: true
    })
  }

  function drawChoices(all: readonly GraphAnnotation[], size: number): void {
    const { types = [] } = options
    const unknown = [
      ...new Set(
        all.flatMap(({ type }) =>
          type === undefined || types.some(({ id }) => id === type) ? [] : type
        )
      )
    ].map((id) => [id, id] as const)
    const known = [
      ...types.map(({ id, name }) => [id, name] as const),
      ...unknown
    ]
    // The last note of an unknown type can be gone.
    if (
      typeFilter !== '' &&
      typeFilter !== NO_TYPE &&
      !known.some(([id]) => id === typeFilter)
    ) {
      typeFilter = ''
      filter()
    }
    const { sorts = {} } = texts()
    const none = [NO_TYPE, texts().noType ?? 'No type'] as const
    fillSelect(
      typeSelect,
      [['', texts().allTypes ?? 'All types'], ...known, none],
      typeFilter
    )
    fillSelect(
      stateSelect,
      [
        ['', texts().allStates ?? 'Open and done'],
        ['open', texts().open ?? 'Open'],
        ['done', texts().done ?? 'Done']
      ],
      stateFilter
    )
    fillSelect(
      sortSelect,
      SORTS.map((value) => [value, sorts[value] ?? SORT_TEXTS[value]]),
      sort
    )
    const field = `flex:1 1 40%;min-width:0;min-height:${size}px;font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:4px;padding:2px 4px;`
    choices.style.cssText = `display:${all.length > 0 ? 'flex' : 'none'};flex:none;flex-wrap:wrap;gap:4px;padding:2px 8px;`
    for (const [select, name] of [
      [typeSelect, texts().type ?? 'Type'],
      [stateSelect, texts().state ?? 'State'],
      [sortSelect, texts().sort ?? 'Sort']
    ] as const) {
      select.setAttribute('aria-label', name)
      select.style.cssText = field
    }
    if (known.length === 0) typeSelect.style.display = 'none'
    const chosen = formType.value
    fillSelect(formType, [none, ...known], chosen || NO_TYPE)
    formType.setAttribute('aria-label', texts().type ?? 'Type')
    formType.style.cssText = `${field}flex:1 1 100%;`
    if (known.length === 0) formType.style.display = 'none'

    actions.style.cssText = `display:${draft ? 'none' : 'flex'};flex:none;gap:4px;padding:2px 4px;`
    const shown = sorted()
    const canShrink = shown.some((note) => !note.collapsed)
    for (const [made, text] of [
      [addButton, texts().add ?? 'Add note'],
      [
        allButton,
        canShrink
          ? (texts().shrinkAll ?? 'Shrink all')
          : (texts().expandAll ?? 'Show all texts')
      ]
    ] as const) {
      made.style.cssText = `${ROW_STYLE}flex:1;justify-content:center;min-height:${size}px;`
      made.textContent = text
    }
    addButton.style.fontWeight = '600'
    if (options.readOnly) addButton.style.display = 'none'
    if (shown.length < 2) allButton.style.display = 'none'
  }

  const draftPlace = () => {
    if (!draft || draft.id !== undefined) return ''
    const item = itemOf(draft.anchor)
    if (!item) return texts().atCenter ?? 'In the middle of the view'
    const name = tools.listName(item)
    return texts().at?.(name) ?? `At ${name}`
  }
  function drawForm(size: number): void {
    form.style.cssText = `display:${draft ? 'flex' : 'none'};flex:none;flex-wrap:wrap;gap:4px;padding:4px 8px;`
    formPlace.style.cssText =
      'flex:1 1 100%;font-weight:600;overflow-wrap:anywhere;'
    formPlace.textContent = draftPlace()
    textarea.setAttribute('aria-label', texts().text ?? 'Text')
    // Smaller letters make a phone zoom the page.
    textarea.style.cssText = `flex:1 1 100%;box-sizing:border-box;min-width:0;resize:vertical;font:inherit;font-size:${size > 40 ? 16 : 13}px;color:inherit;background:transparent;border:1px solid currentColor;border-radius:4px;padding:6px;`
    for (const [made, text] of [
      [saveButton, texts().save ?? 'Save'],
      [cancelButton, texts().cancel ?? 'Cancel']
    ] as const) {
      made.style.cssText = `${ROW_STYLE}flex:1;justify-content:center;min-height:${size}px;border:1px solid currentColor;`
      made.textContent = text
    }
    saveButton.style.fontWeight = '600'
  }

  function badge(note: GraphAnnotation, number: number): HTMLElement {
    const color = note.color ?? typeOf(note)?.color ?? DEFAULT_COLOR
    return create(
      document,
      'span',
      `flex:none;box-sizing:border-box;min-width:22px;padding:2px 6px;background:${color};color:${readableInk(parseOpaqueColor(color))};border-radius:11px;text-align:center;font-weight:700;font-size:12px;font-variant-numeric:tabular-nums;`,
      String(number)
    )
  }

  function drawList(
    notes: readonly GraphAnnotation[],
    all: readonly GraphAnnotation[],
    places: ReadonlyMap<string, string>
  ): void {
    const { scrollTop } = list
    list.style.cssText = 'overflow:auto;min-height:0;margin-top:2px;'
    const size = rowHeight()
    if (notes.length === 0) {
      list.replaceChildren(
        create(
          document,
          'div',
          'padding:8px;opacity:0.75;',
          all.length === 0
            ? (texts().empty ?? 'No notes yet')
            : (texts().noMatch ?? 'No matching notes')
        )
      )
      return
    }
    const numbers = numberNotes(annotations())
    const rows = create(document, 'ul', 'list-style:none;margin:0;padding:0;')
    rows.setAttribute('aria-label', texts().title ?? 'Notes')
    rows.append(
      ...notes.slice(0, rowCount).map((note) => {
        const { id, author, createdAt } = note
        const isCurrent = id === current
        const isDone = stateOf(note) === 'done'
        const row = button(() => goTo(id))
        row.dataset.note = `${id} row`
        row.style.cssText = `${ROW_STYLE}align-items:flex-start;min-height:${size}px;padding:4px 8px;`
        tools.markRow(row, isCurrent)
        if (isCurrent) row.setAttribute('aria-current', 'true')
        const words = create(document, 'span', 'flex:1;min-width:0;')
        const facts = [
          ...(isDone ? [`✓ ${texts().done ?? 'Done'}`] : []),
          typeName(note),
          places.get(id) ?? '',
          author ?? '',
          createdAt === undefined ? '' : timeText(createdAt)
        ].filter(Boolean)
        words.append(
          create(
            document,
            'span',
            isCurrent
              ? 'display:block;white-space:pre-wrap;'
              : 'display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;',
            note.text
          ),
          create(
            document,
            'span',
            'display:block;font-size:12px;opacity:0.75;',
            facts.join(' · ')
          )
        )
        row.append(badge(note, numbers.get(id)!), words)
        const entry = create(document, 'li')
        entry.append(row)
        if (isCurrent) entry.append(rowActions(note, size))
        return entry
      })
    )
    const sections: HTMLElement[] = [rows]
    if (notes.length > rowCount) {
      const next = button(() => {
        const first = notes[rowCount]!.id
        rowCount += ROWS
        draw()
        focusRow(first)
      })
      next.style.cssText = `${ROW_STYLE}min-height:${size}px;padding:4px 8px;text-decoration:underline;`
      next.textContent = texts().more ?? 'Show more'
      sections.push(next)
    }
    list.replaceChildren(...sections)
    list.scrollTop = scrollTop
    if (current !== scrolledTo)
      list
        .querySelector('[aria-current]')
        ?.scrollIntoView?.({ block: 'nearest' })
    scrolledTo = current
  }
  let scrolledTo: string | null = null

  function rowActions(note: GraphAnnotation, size: number): HTMLElement {
    const { id, collapsed } = note
    const isDone = stateOf(note) === 'done'
    const made = create(
      document,
      'div',
      'display:flex;flex-wrap:wrap;gap:2px;padding:0 4px 4px 36px;'
    )
    const entries: [name: string, text: string, action: () => void][] = [
      [
        'shrink',
        collapsed
          ? (texts().expand ?? 'Show text')
          : (texts().shrink ?? 'Shrink'),
        () => edit(id, { collapsed: !collapsed })
      ]
    ]
    if (!options.readOnly) {
      entries.unshift([
        'state',
        isDone
          ? (texts().reopen ?? 'Open again')
          : (texts().markDone ?? 'Mark as done'),
        () => setState(id, isDone ? 'open' : 'done')
      ])
      if (!collapsed)
        entries.push(['move', texts().move ?? 'Move', () => move(id)])
      entries.push(
        [
          'edit',
          texts().edit ?? 'Edit',
          () => openForm({ id, anchor: note.anchor })
        ],
        ['remove', texts().remove ?? 'Delete', () => remove(id)]
      )
    }
    made.append(
      ...entries.map(([name, text, action]) => {
        const entry = button(action)
        entry.dataset.note = `${id} ${name}`
        entry.style.cssText = `${ROW_STYLE}width:auto;min-height:${size}px;padding:2px 6px;text-decoration:underline;`
        entry.textContent = text
        return entry
      })
    )
    return made
  }

  // ---- Life ----

  function refresh(): void {
    clearTimeout(timer)
    timer = undefined
    if (!isActive || state.destroyed) return
    // Another theme can have another font.
    connectLayer()
    draw()
  }
  const refreshSoon = () => {
    timer ??= setTimeout(refresh, REFRESH_MS)
  }
  const onNotes = () => {
    if (current !== null && !find(current)) setCurrent(null)
    // An older deletion no longer has its place in the list.
    if (removed && find(removed.note.id)) removed = null
    draw()
  }
  let stopNotes = () => {}
  function update(): void {
    options = host.options
    try {
      if (options.notes !== registry) {
        registry = options.notes
        draft = null
        removed = null
        current = null
        stopNotes()
        stopNotes = registry.subscribe(onNotes)
      }
      connectLayer()
      if (options.readOnly) draft = null
      filter()
      layer.setCurrent(current)
    } catch (error) {
      host.report(error)
      return
    }
    draw()
  }
  connectLayer()
  stopNotes = registry.subscribe(onNotes)
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'render:after') refreshSoon()
  })
  const stopCovering = tools.keepFitsClearOf(engine, () =>
    element.style.display === 'none' ? null : element
  )
  filter()
  draw()

  return {
    update,
    goTo,
    startNote,
    remove() {
      isActive = false
      clearTimeout(timer)
      stopOpening?.()
      stopEvents()
      stopNotes()
      stopCovering()
      stopPointer?.()
      for (const part of parts) part.remove()
      if (!state.destroyed) disconnectLayer()
    }
  }
}

const randomPart = () => Math.random().toString(36).slice(2, 8)
