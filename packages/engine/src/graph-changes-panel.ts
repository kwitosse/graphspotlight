import {
  createGraphStore,
  type GraphId,
  type GraphSnapshot,
  type Point
} from '@graphspotlight/core'
import {
  createEdgeBadges,
  worldToScreen,
  type ViewportState
} from '@graphspotlight/renderer'
import { renderColorScheme } from '@graphspotlight/renderer/internal'

import {
  CHANGE_COLORS,
  CHANGE_SIGNS,
  createChangedScene
} from './changed-scene.js'
import type {
  ChangesHost,
  GraphChangeKind,
  GraphChangeSet,
  GraphChangesVersion
} from './graph-changes.js'
import type { GraphEngine } from './graph-engine.js'
import type { GraphItem } from './graph-items.js'
import {
  compareVersions,
  type ChangedField,
  type ChangedItem
} from './version-comparison.js'

/** Moving a node changes the graph with every frame. */
const REFRESH_MS = 120
const ROWS = 100
/** A change closer to the edge of the picture than this moves the camera. */
const MARGIN = 48
const WIDTH = 288
/** A press that moves further is a drag. */
const MAX_PRESS_PX = 5
const MAX_TEXT = 200
const KINDS: readonly GraphChangeKind[] = ['added', 'removed', 'changed']
const VERSIONS: readonly GraphChangesVersion[] = ['before', 'both', 'after']
const HIDDEN_TEXT =
  'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;'

/** The part of the control that loads with the first comparison. */
export function createChangesPanel<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  host: ChangesHost<NodeData, EdgeData>
) {
  type Item = ChangedItem<NodeData, EdgeData>
  type Snapshot = Pick<GraphSnapshot<NodeData, EdgeData>, 'nodes' | 'edges'>
  const { tools } = host
  const { create, nameCloseButton, ROW_STYLE, rowHeight } = tools
  const state = engine['state']
  const document = element.ownerDocument
  const scene = createChangedScene(state, tools)

  let options = host.options
  let version = host.part.version
  let unchanged = host.part.unchanged
  let before: Snapshot | null = null
  let changes: readonly Item[] = []
  let comparedWith: readonly unknown[] = []
  let current: string | null = null
  let isOpen = options.defaultOpen === true
  let rowCount = ROWS
  let hides = false
  /** A layout runs and needs every item. */
  let suspended = engine.getDiagnostics().runtime.activeLayouts > 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let shownWith: readonly unknown[] = []
  let drawnWith: readonly unknown[] = []
  let { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
  let stopOpening: (() => void) | undefined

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
  const versions = create(document, 'div')
  versions.setAttribute('role', 'group')
  const versionButtons = VERSIONS.map((value) =>
    button(() => host.change({ version: value }))
  )
  versions.append(...versionButtons)
  const steps = create(document, 'div')
  const back = button(() => step(-1))
  const place = create(document, 'span')
  const forward = button(() => step(1))
  steps.append(back, place, forward)
  const details = create(document, 'div')
  const more = create(document, 'div')
  const choice = create(document, 'label')
  const choiceText = create(document, 'span')
  const select = create(document, 'select')
  const choices = (['show', 'fade', 'hide'] as const).map((value) => {
    const option = create(document, 'option')
    option.value = value
    return option
  })
  select.append(...choices)
  select.addEventListener('change', () =>
    host.change({ unchanged: select.value as typeof unchanged })
  )
  choice.append(choiceText, select)
  const list = create(document, 'div')
  more.append(choice, list)
  const status = create(document, 'div', HIDDEN_TEXT)
  status.setAttribute('role', 'status')
  const parts = [toggle, versions, steps, details, more, status]
  element.append(...parts)

  const texts = () => options.labels ?? {}
  const kindName = (kind: GraphChangeKind) =>
    texts()[kind] ??
    { added: 'New', removed: 'Removed', changed: 'Changed' }[kind]
  const itemOf = (item: Item) => (item.after ?? item.before)!
  const nameOf = (item: Item) => tools.itemName(itemOf(item))

  function readBefore(): Snapshot | null {
    const { before } = options
    if (!before) return null
    // A snapshot has checked items with a key.
    return 'version' in before
      ? before
      : createGraphStore<NodeData, EdgeData>(before).snapshot()
  }

  function compare(): void {
    const { nodes, edges } = engine.snapshot()
    const now = [options.before, options.fields, nodes, edges]
    if (
      now.length === comparedWith.length &&
      now.every((value, index) => value === comparedWith[index])
    )
      return
    const isOther = comparedWith[0] !== options.before
    comparedWith = now
    let found: readonly Item[] = []
    try {
      if (isOther) before = readBefore()
      if (before)
        found = compareVersions(
          before,
          { nodes, edges },
          options.fields
        ).filter(
          // What a person opened to look around is no change of the data.
          ({ kind, after }) =>
            kind !== 'added' ||
            !after ||
            !state.openNeighbors?.has(
              after.type,
              after.type === 'node' ? after.node.key : after.edge.key
            )
        )
    } catch (error) {
      before = null
      host.report(error)
    }
    const isSame =
      !isOther &&
      found.length === changes.length &&
      found.every((item, index) => isSameChange(item, changes[index]!))
    // Moving a node makes new records, but changes nothing here.
    if (isSame) return
    changes = found
    if (isOther) {
      rowCount = ROWS
      current = null
    }
    if (!changes.some(({ id }) => id === current)) current = null
    const idsOf = (kind: GraphChangeKind, type: 'node' | 'edge') =>
      changes.flatMap((change): readonly GraphId[] => {
        const item = itemOf(change)
        if (change.kind !== kind || item.type !== type) return []
        return [item.type === 'node' ? item.node.id : item.edge.id]
      })
    const report: GraphChangeSet | null = before && {
      addedNodeIds: idsOf('added', 'node'),
      removedNodeIds: idsOf('removed', 'node'),
      changedNodeIds: idsOf('changed', 'node'),
      addedEdgeIds: idsOf('added', 'edge'),
      removedEdgeIds: idsOf('removed', 'edge'),
      changedEdgeIds: idsOf('changed', 'edge')
    }
    options.onChangesChange?.(report)
  }

  /** Brings the picture in line with the comparison and the choices. */
  function show(): void {
    const now = [before, changes, version, unchanged, current, suspended]
    if (now.every((value, index) => value === shownWith[index])) return
    shownWith = now
    const compares = before !== null && changes.length > 0
    scene.set(
      before && compares
        ? { changes, before, version, fades: unchanged === 'fade', current }
        : null
    )
    filter()
    showRemoved()
    // A frame cannot be made while a filter has an error.
    if (!state.destroyed) engine.invalidateRender()
  }

  /** A fitted graph makes room for removed nodes outside of the view, once per layout. */
  let fittedFor: Snapshot | null = null
  function showRemoved(): void {
    if (fittedFor === before || suspended || tools.awaitsHostSize(state)) return
    const removedItems = changes.filter(
      ({ kind, before }) => kind === 'removed' && before?.type === 'node'
    )
    const viewport = engine.getViewport()
    const places = removedItems.flatMap(
      (item) => scene.findPlace(item).points ?? []
    )
    // The graph can still wait for its first layout.
    if (places.length === 0) return
    fittedFor = before
    const isOutside = places.some((place) => {
      const { x, y } = worldToScreen(viewport, place)
      return x < 0 || y < 0 || x > viewport.width || y > viewport.height
    })
    if (isOutside && version !== 'after') tools.repeatLastFit(state)
  }

  function filter(): void {
    if (suspended) return
    const hidesNew = version === 'before'
    const hidesOld = version === 'both' && unchanged === 'hide'
    const hid = hides
    hides = before !== null && changes.length > 0 && (hidesNew || hidesOld)
    if (!hides) {
      if (hid) tools.setControlFilters(state, 'changes', [], true)
      return
    }
    const nodes = new Set<string>()
    const edges = new Set<string>()
    for (const { kind, after, before } of changes)
      for (const item of [after, before])
        if (hidesNew && kind !== 'added') continue
        else if (item?.type === 'node') nodes.add(item.node.key)
        else if (item && (item === after || kind !== 'added')) {
          if (item === after) edges.add(item.edge.key)
          if (hidesNew) continue
          // An edge says little without its nodes.
          nodes.add(item.edge.sourceKey).add(item.edge.targetKey)
        }
    // The neighbors tell where a removed node was.
    if (hidesOld)
      for (const { sourceKey, targetKey } of before!.edges)
        if (removed.has(sourceKey) || removed.has(targetKey))
          nodes.add(sourceKey).add(targetKey)
    const result = tools.setControlFilters(
      state,
      'changes',
      [
        {
          id: 'graphspotlight-changes-nodes',
          kind: 'node-filter',
          predicate: ({ key }) => nodes.has(key) !== hidesNew
        },
        {
          id: 'graphspotlight-changes-edges',
          kind: 'edge-filter',
          predicate: ({ key }) => edges.has(key) !== hidesNew
        }
      ],
      true
    )
    if (!result.ok) host.report(result.error)
  }
  /** Keys of the removed nodes. */
  let removed: ReadonlySet<string> = new Set()

  function refresh(): void {
    clearTimeout(timer)
    timer = undefined
    if (state.destroyed) return
    options = host.options
    ;({ version, unchanged } = host.part)
    compare()
    removed = new Set(
      changes.flatMap(({ kind, before }) =>
        kind === 'removed' && before?.type === 'node' ? before.node.key : []
      )
    )
    show()
    draw()
  }

  /** Goes to a change, in a version that has it. */
  function goTo(item: Item): void {
    if (state.destroyed) return
    stopOpening?.()
    stopOpening = undefined
    current = item.id
    const isMissing =
      (item.kind === 'removed' && version === 'after') ||
      (item.kind === 'added' && version === 'before')
    // The history and the buttons learn about it too.
    if (isMissing) host.change({ version: 'both' })
    const { points, visibleKey, groupKey } = scene.findPlace(item)
    const { after } = item
    const inGroup = groupKey !== undefined
    if (options.openGroups && inGroup && after?.type === 'node')
      stopOpening = tools.openItem(engine, after.node.key, options)
    if (!stopOpening) {
      const view = engine.getViewState()
      const { nodes, edges } =
        view.status === 'current' ? view.snapshot : { nodes: [], edges: [] }
      const node = nodes.find(({ key }) => key === visibleKey)
      const edge = edges.find(({ key }) => key === visibleKey)
      const drawn: GraphItem<NodeData, EdgeData> | null =
        node && (inGroup || after?.type === 'node')
          ? { type: 'node', node }
          : edge
            ? { type: 'edge', edge, source: undefined, target: undefined }
            : null
      tools.selectItem(engine, drawn, options)
    }
    readSelection()
    show()
    status.textContent = `${kindName(item.kind)}: ${nameOf(item)}, ${positionText()}`
    // The list would hide the change on a phone.
    const isInside = tools.graphSurface(engine)?.contains(element) === true
    if (isInside && engine.getViewport().width < WIDTH * 2) isOpen = false
    draw()
    // The panel has another height now.
    if (!stopOpening && points) bringIntoView(points)
  }

  /** Where the camera goes at the moment. */
  let target: Pick<ViewportState, 'center' | 'zoom'> | null = null

  /** The parts of the graph beside the panel, the largest one first. */
  function freeAreas({ width, height }: ViewportState) {
    const all = { left: 0, top: 0, right: width, bottom: height }
    const surface = tools.graphSurface(engine)
    if (!surface?.contains(element)) return [all]
    const frame = surface.getBoundingClientRect()
    const panel = element.getBoundingClientRect()
    const sizeOf = ({ left, top, right, bottom }: typeof all) =>
      Math.max(0, right - left) * Math.max(0, bottom - top)
    return [
      { ...all, left: panel.right - frame.left },
      { ...all, right: panel.left - frame.left },
      { ...all, top: panel.bottom - frame.top },
      { ...all, bottom: panel.top - frame.top }
    ].sort((a, b) => sizeOf(b) - sizeOf(a))
  }

  /** Moves the camera only when the change is out of sight. */
  function bringIntoView(points: readonly Point[]): void {
    if (tools.awaitsHostSize(state)) return
    const viewport = { ...engine.getViewport(), ...target }
    const areas = freeAreas(viewport)
    const isVisible = points.every((point) => {
      const { x, y } = worldToScreen(viewport, point)
      return areas.some(({ left, top, right, bottom }) => {
        const marginX = Math.min(MARGIN, (right - left) / 4)
        const marginY = Math.min(MARGIN, (bottom - top) / 4)
        return (
          x >= left + marginX &&
          x <= right - marginX &&
          y >= top + marginY &&
          y <= bottom - marginY
        )
      })
    })
    if (isVisible) return
    const { left, top, right, bottom } = areas[0]!
    const [width, height] = [right - left, bottom - top]
    if (width <= 0 || height <= 0) return
    const xs = points.map(({ x }) => x)
    const ys = points.map(({ y }) => y)
    const [minX, maxX] = [Math.min(...xs), Math.max(...xs)]
    const [minY, maxY] = [Math.min(...ys), Math.max(...ys)]
    const fit = Math.min(
      (width * 0.6) / Math.max(1, maxX - minX),
      (height * 0.6) / Math.max(1, maxY - minY)
    )
    const zoom = Math.max(viewport.minZoom, Math.min(viewport.zoom, fit))
    const next = {
      center: {
        x: (minX + maxX) / 2 - (left + right - viewport.width) / 2 / zoom,
        y: (minY + maxY) / 2 - (top + bottom - viewport.height) / 2 / zoom
      },
      zoom
    }
    target = next
    void tools
      .moveCamera(engine, next, options)
      .catch(() => undefined)
      .then(() => {
        if (target === next) target = null
      })
  }

  function step(by: number): void {
    if (changes.length === 0) return
    const at = changes.findIndex(({ id }) => id === current)
    const next = at < 0 ? (by > 0 ? 0 : -1) : at + by
    const item = changes[(next + changes.length) % changes.length]!
    rowCount = Math.max(rowCount, changes.indexOf(item) + 1)
    goTo(item)
  }

  const positionText = () => {
    const at = changes.findIndex(({ id }) => id === current) + 1
    if (at === 0) return ''
    return (
      texts().position?.(at, changes.length) ?? `${at} of ${changes.length}`
    )
  }

  const countText = () =>
    texts().count?.(changes.length) ??
    `${changes.length} ${changes.length === 1 ? 'change' : 'changes'}`

  function valueText({ name, isOwn }: ChangedField, value: unknown): string {
    const { none = 'none' } = texts()
    const own = !isOwn && options.formatValue?.(value, name)
    if (typeof own === 'string') return own
    if (value === undefined || value === null || value === '') return none
    if (isOwn && (name === 'source' || name === 'target'))
      return tools.nodeName(value as Parameters<typeof tools.nodeName>[0])
    if (value instanceof Date)
      return Number.isNaN(value.getTime())
        ? String(value)
        : value.toISOString().replace('T00:00:00.000Z', '')
    if (typeof value === 'number') return String(value)
    const isList =
      Array.isArray(value) &&
      value.every((entry) => /^(string|number|boolean)$/.test(typeof entry))
    let text: string
    try {
      text = isList
        ? value.join(', ') || none
        : typeof value === 'object'
          ? JSON.stringify(value)
          : String(value as string)
    } catch {
      // The object leads back to itself.
      text = '…'
    }
    return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text
  }
  const fieldText = ({ name, isOwn }: ChangedField) =>
    texts().field?.(name) ??
    (isOwn
      ? { label: 'Name', source: 'From', target: 'To', directed: 'Directed' }[
          name
        ]
      : undefined) ??
    (name ? tools.fieldName(name) : 'Data')

  function sign(kind: GraphChangeKind, count?: number): HTMLElement {
    const colors = CHANGE_COLORS[renderColorScheme(engine.getTheme())]
    const mark = create(
      document,
      'span',
      `flex:none;min-width:16px;text-align:center;font-weight:700;font-variant-numeric:tabular-nums;color:${colors[kind]};`,
      `${CHANGE_SIGNS[kind]}${count === undefined ? '' : ` ${count}`}`
    )
    mark.setAttribute('aria-hidden', 'true')
    return mark
  }

  function draw(): void {
    const theme = engine.getTheme()
    const { labels } = options
    const { width, height } = engine.getViewport()
    const now = [
      ...[before, changes, version, unchanged, current, isOpen, rowCount],
      ...[theme, labels, options.formatValue, width, height]
    ]
    if (now.every((value, index) => value === drawnWith[index])) return
    drawnWith = now
    const { activeElement } = element.getRootNode() as Document | ShadowRoot
    const focused =
      list.contains(activeElement) &&
      (activeElement as HTMLElement).dataset.change

    if (!before) {
      element.style.display = 'none'
      return
    }
    const inside = tools.graphSurface(engine)?.contains(element) === true
    const has = changes.length > 0
    const size = rowHeight()
    element.style.cssText = `${tools.PANEL_STYLE}display:flex;flex-direction:column;width:${inside && width > 24 ? `${Math.min(WIDTH, width - 24)}px` : '100%'};${inside && height > 24 ? `max-height:${Math.max(160, height - 24)}px;` : ''}padding:4px;overflow:hidden;`
    tools.paintPanel(element, theme)
    const { title = 'Changes' } = texts()
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', title)

    toggle.style.cssText = `${ROW_STYLE}flex:none;min-height:${size}px;padding:4px 8px;font-weight:600;gap:10px;`
    toggle.setAttribute('aria-expanded', String(isOpen && has))
    const counts = KINDS.map((kind) => ({
      kind,
      count: changes.filter((item) => item.kind === kind).length
    })).filter(({ count }) => count > 0)
    const name = create(
      document,
      'span',
      HIDDEN_TEXT,
      [
        title,
        ...(has
          ? counts.map(({ kind, count }) => `${kindName(kind)} ${count}`)
          : [texts().noChanges ?? 'No changes'])
      ].join(', ')
    )
    toggle.disabled = !has
    toggle.style.cursor = has ? 'pointer' : 'default'
    const caption = create(
      document,
      'span',
      'flex:1;',
      has ? title : (texts().noChanges ?? 'No changes')
    )
    caption.setAttribute('aria-hidden', 'true')
    toggle.replaceChildren(
      name,
      caption,
      ...counts.map(({ kind, count }) => sign(kind, count)),
      ...(has ? [create(document, 'span', '', isOpen ? '▴' : '▾')] : [])
    )
    toggle.lastElementChild!.setAttribute('aria-hidden', 'true')

    versions.style.cssText = `display:${has ? 'flex' : 'none'};flex:none;gap:2px;margin:2px 4px;`
    versions.setAttribute('aria-label', texts().version ?? 'Version')
    versionButtons.forEach((made, index) => {
      const value = VERSIONS[index]!
      const isOn = value === version
      made.style.cssText = `${ROW_STYLE}flex:1;justify-content:center;min-height:${size}px;padding:0 4px;${isOn ? 'font-weight:600;' : ''}`
      tools.markRow(made, isOn)
      made.setAttribute('aria-pressed', String(isOn))
      made.textContent =
        texts()[value] ??
        { before: 'Before', both: 'Both', after: 'After' }[value]
    })

    steps.style.cssText = `display:${has ? 'flex' : 'none'};flex:none;align-items:center;`
    for (const [made, text, name] of [
      [back, '‹', texts().previous ?? 'Previous change'],
      [forward, '›', texts().next ?? 'Next change']
    ] as const) {
      made.style.cssText = `${ROW_STYLE}flex:none;justify-content:center;width:${size}px;height:${size}px;padding:0;font-size:18px;`
      made.textContent = text
      nameCloseButton(made, name)
    }
    place.style.cssText =
      'flex:1;text-align:center;font-variant-numeric:tabular-nums;'
    place.textContent = positionText() || countText()
    drawDetails()

    more.style.cssText = `display:${isOpen && has ? 'flex' : 'none'};flex-direction:column;min-height:0;margin-top:4px;border-top:1px solid ${theme.edge.stroke};`
    choice.style.cssText = `display:flex;flex:none;align-items:center;gap:8px;min-height:${size}px;padding:4px 8px;`
    choiceText.style.flex = '1'
    choiceText.textContent = texts().unchanged ?? 'Unchanged'
    select.style.cssText =
      'font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:4px;padding:2px 4px;'
    // Phones zoom into the page for a smaller text.
    if (size > 40) select.style.fontSize = '16px'
    select.disabled = version !== 'both'
    choices.forEach((option) => {
      const value = option.value as typeof unchanged
      option.textContent =
        texts()[value] ?? { show: 'Show', fade: 'Fade', hide: 'Hide' }[value]
      // Windows paints the open list itself.
      option.style.background = theme.backgroundColor
      option.style.color = theme.label.fill
    })
    select.value = unchanged
    if (isOpen && has) drawList()
    if (focused)
      list
        .querySelector<HTMLElement>(`[data-change="${CSS.escape(focused)}"]`)
        ?.focus({ preventScroll: true })
  }

  function drawDetails(): void {
    const item = changes.find(({ id }) => id === current)
    details.style.cssText = `display:${item ? 'block' : 'none'};flex:none;max-height:40%;overflow:auto;padding:2px 8px 6px;`
    if (!item) return details.replaceChildren()
    const head = create(document, 'div', 'display:flex;gap:6px;')
    const heading = create(
      document,
      'div',
      'flex:1;font-weight:600;overflow-wrap:anywhere;',
      nameOf(item)
    )
    heading.setAttribute('role', 'heading')
    heading.setAttribute('aria-level', '3')
    head.append(
      sign(item.kind),
      heading,
      create(document, 'span', 'opacity:0.75;', kindName(item.kind))
    )
    const { points } = scene.findPlace(item)
    const rows = create(document, 'dl', 'margin:4px 0 0;')
    for (const field of item.fields) {
      const entry = create(
        document,
        'dd',
        'margin:0 0 4px;overflow-wrap:anywhere;'
      )
      const old = create(
        document,
        'del',
        'opacity:0.75;',
        valueText(field, field.before)
      )
      const next = create(
        document,
        'ins',
        'text-decoration:none;font-weight:600;',
        valueText(field, field.after)
      )
      const arrow = create(document, 'span', '', ' → ')
      entry.append(old, arrow, next)
      rows.append(
        create(
          document,
          'dt',
          'opacity:0.75;font-size:12px;',
          fieldText(field)
        ),
        entry
      )
    }
    const isHidden =
      !points &&
      !(item.kind === 'removed' && version === 'after') &&
      !(item.kind === 'added' && version === 'before')
    details.replaceChildren(
      head,
      ...(item.fields.length > 0 ? [rows] : []),
      ...(isHidden
        ? [
            create(
              document,
              'div',
              'opacity:0.75;',
              texts().hidden ?? 'Hidden by a filter'
            )
          ]
        : [])
    )
  }

  function drawList(): void {
    const { scrollTop } = list
    list.style.cssText = 'overflow:auto;min-height:0;'
    const shown = changes.slice(0, rowCount)
    const sections: HTMLElement[] = KINDS.flatMap((kind) => {
      const own = shown.filter((item) => item.kind === kind)
      if (own.length === 0) return []
      const name = `${kindName(kind)} (${changes.filter((item) => item.kind === kind).length})`
      const heading = create(
        document,
        'div',
        'padding:6px 8px 2px;font-size:12px;opacity:0.75;',
        name
      )
      const rows = create(document, 'ul', 'list-style:none;margin:0;padding:0;')
      rows.setAttribute('aria-label', name)
      rows.append(
        ...own.map((item) => {
          const row = button(() => goTo(item))
          row.dataset.change = item.id
          row.style.cssText = `${ROW_STYLE}min-height:${rowHeight()}px;padding:4px 8px;`
          const isCurrent = item.id === current
          tools.markRow(row, isCurrent)
          if (isCurrent) row.setAttribute('aria-current', 'true')
          row.append(
            sign(kind),
            create(document, 'span', 'flex:1;', nameOf(item))
          )
          const entry = create(document, 'li')
          entry.append(row)
          return entry
        })
      )
      return [heading, rows]
    })
    if (shown.length < changes.length) {
      const next = button(() => {
        const first = changes[rowCount]!.id
        rowCount += ROWS
        draw()
        list
          .querySelector<HTMLElement>(`[data-change="${CSS.escape(first)}"]`)
          ?.focus()
      })
      next.style.cssText = `${ROW_STYLE}min-height:${rowHeight()}px;padding:4px 8px;text-decoration:underline;`
      next.textContent = texts().more ?? 'Show more'
      sections.push(next)
    }
    list.replaceChildren(...sections)
    list.scrollTop = scrollTop
    list.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest' })
  }

  /** Follows a selection in the graph. */
  function readSelection(): boolean {
    const interaction = engine.getInteractionState()
    if (
      interaction.selectedNodeIds === selectedNodeIds &&
      interaction.selectedEdgeIds === selectedEdgeIds
    )
      return false
    ;({ selectedNodeIds, selectedEdgeIds } = interaction)
    return true
  }
  function follow(): void {
    const [nodeId, edgeId] = [selectedNodeIds[0], selectedEdgeIds[0]]
    if (selectedNodeIds.length + selectedEdgeIds.length !== 1) return
    const item = changes.find(({ after }) =>
      after?.type === 'node'
        ? after.node.id === nodeId
        : after !== undefined && after.edge.id === edgeId
    )
    if (!item || item.id === current) return
    current = item.id
    show()
    draw()
  }

  /** Removed items are no items of the graph, so its clicks pass over them. */
  let pressed: { x: number; y: number } | null = null
  const surface = tools.graphSurface(engine)
  const onPress = ({ clientX, clientY }: PointerEvent) => {
    pressed = { x: clientX, y: clientY }
  }
  const onClick = (event: MouseEvent) => {
    const { renderer } = state
    if (
      !surface ||
      !renderer ||
      !state.decoration ||
      element.contains(event.target as Node) ||
      !pressed ||
      Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >
        MAX_PRESS_PX ||
      engine.getViewState().status !== 'current'
    )
      return
    const area = surface.getBoundingClientRect()
    const point = { x: event.clientX - area.left, y: event.clientY - area.top }
    const picked = renderer.pick(point)
    const id =
      picked?.type === 'node' || picked?.type === 'edge'
        ? scene.findExtra(
            picked.type,
            picked.type === 'node' ? picked.node.key : picked.edge.key
          )
        : null
    const item = changes.find((change) => change.id === id)
    if (item) goTo(item)
  }
  surface?.addEventListener('pointerdown', onPress, true)
  surface?.addEventListener('click', onClick)

  const layer = state.renderer && tools.getGraphLayers(state.renderer)
  const signs = layer?.addLayer({
    ...createEdgeBadges({
      id: 'graphspotlight-changes',
      size: 14,
      badges: (edge) => {
        const kind = scene.signOf(edge as never)
        return (
          kind && [
            {
              text: CHANGE_SIGNS[kind],
              color: CHANGE_COLORS[renderColorScheme(engine.getTheme())][kind]
            }
          ]
        )
      }
    }),
    bounds: () => scene.bounds()
  })

  function suspend(): void {
    if (!suspended) {
      suspended = true
      if (hides) tools.setControlFilters(state, 'changes', [])
      hides = false
    }
    globalThis.queueMicrotask(resume)
  }
  function resume(): void {
    if (state.destroyed || removedPanel || !suspended) return
    if (engine.getDiagnostics().runtime.activeLayouts > 0) return
    suspended = false
    // The filters are off since `suspend`, even in the middle of `show`.
    shownWith = []
    scene.remember()
    scene.place()
    refresh()
  }
  let removedPanel = false
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (
      type === 'layout:completed' ||
      type === 'layout:stale' ||
      type === 'layout:cancelled' ||
      type === 'layout:error'
    )
      globalThis.queueMicrotask(() => {
        if (type === 'layout:completed') fittedFor = null
        if (suspended) resume()
        else if (!state.destroyed && !removedPanel) {
          scene.place()
          showRemoved()
          engine.invalidateRender()
        }
      })
    else if (type === 'render:after') {
      if (readSelection()) follow()
      draw()
    }
  })
  const stopGraph = engine.on('graph:changed', ({ reason }) => {
    if (reason === 'position:update') return
    scene.remember()
    timer ??= setTimeout(refresh, REFRESH_MS)
  })
  const stopCovering = tools.keepFitsClearOf(engine, () =>
    element.style.display === 'none' ? null : element
  )

  return {
    refresh,
    step,
    suspend,
    remove() {
      removedPanel = true
      clearTimeout(timer)
      stopOpening?.()
      stopEvents()
      stopGraph()
      stopCovering()
      surface?.removeEventListener('pointerdown', onPress, true)
      surface?.removeEventListener('click', onClick)
      for (const part of parts) part.remove()
      if (state.destroyed) return
      signs?.dispose()
      scene.set(null)
      if (hides) tools.setControlFilters(state, 'changes', [], true)
      engine.invalidateRender()
    }
  }
}

function isSameChange(a: ChangedItem, b: ChangedItem): boolean {
  if (a.id !== b.id || a.fields.length !== b.fields.length) return false
  const recordOf = ({ after, before }: ChangedItem) => {
    const item = (after ?? before)!
    return item.type === 'node' ? item.node : item.edge
  }
  const [one, other] = [recordOf(a), recordOf(b)]
  return (
    one.label === other.label &&
    one.data === other.data &&
    a.fields.every(
      ({ name, after }, index) =>
        name === b.fields[index]!.name &&
        Object.is(after, b.fields[index]!.after)
    )
  )
}
