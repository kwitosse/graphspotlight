import type { GraphMenuItem } from './context-menu-entries.js'
import type { GraphMenuTarget } from './graph-context-menu.js'
import type { GraphEngine } from './graph-engine.js'
import {
  groupingOf,
  type GraphGroupField,
  type GraphGroupingChoice,
  NO_GROUPING
} from './graph-grouping.js'
import {
  create,
  keepAttributes,
  paintPanel,
  PANEL_STYLE,
  ROW_STYLE,
  rowHeight,
  UNSEEN_STYLE
} from './graph-items.js'
import { editGroupName } from './group-name-field.js'
import { pickGroupBox } from './group-layer.js'
import { groupMembers, groupViewNodeId } from './grouped-view.js'
import { createMenuRow, fieldId } from './menu-row.js'
import { worldToScreen } from '@graphspotlight/renderer/internal'

export interface GraphGroupMenuTexts {
  /** Defaults to `Group 3 selected`. */
  readonly groupSelected?: (count: number) => string
  /** Defaults to `Rename group Payments`. */
  readonly rename?: (name: string) => string
  /** Takes a group apart. Defaults to `Ungroup Payments`. */
  readonly ungroup?: (name: string) => string
  /** First name of a new group. Defaults to `Group 1`. */
  readonly newGroup?: (count: number) => string
  /** Announces the field for the name. Defaults to `Group name`. */
  readonly name?: string
}

/**
 * Entries for a context menu that make a group from the selected nodes, name
 * the group at this place and take it apart. A new group asks for its name.
 * Works with and without a `GraphGroupPicker`, and `GraphHistory` takes every
 * step back.
 */
export function getGroupMenuItems<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  target: GraphMenuTarget<NodeData, EdgeData>,
  texts: GraphGroupMenuTexts = {}
): readonly GraphMenuItem[] {
  const grouping = groupingOf(engine)
  const { grouping: shown } = engine.getViewConfiguration()
  const { nodes, groups = [] } = engine.viewSnapshot()
  const askForName = (groupId: string, before: string) => {
    editGroupName(engine, groupId, before, texts.name ?? 'Group name', (name) =>
      grouping.rename(groupId, name)
    )
  }

  const items: GraphMenuItem[] = []
  // A filter can hide selected nodes. Nobody expects a change to them.
  const selected = new Set(
    engine.getInteractionState().selectedNodeIds.map(String)
  )
  const chosen = nodes.filter(({ key }) => selected.has(key))
  const isOnSelection = target.type !== 'node' || selected.has(target.node.key)
  if (chosen.length > 1 && isOnSelection) {
    // A closed group stands for its nodes.
    const keys = new Set(
      chosen.flatMap(({ key }) => groupMembers(shown, key) ?? [key])
    )
    const ids = engine
      .snapshot()
      .nodes.filter(({ key }) => keys.has(key))
      .map(({ id }) => id)
    const isGroup = groups.some(
      ({ sourceNodeKeys }) =>
        sourceNodeKeys.length === keys.size &&
        sourceNodeKeys.every((key) => keys.has(key))
    )
    if (!isGroup)
      items.push({
        label:
          texts.groupSelected?.(chosen.length) ??
          `Group ${chosen.length} selected`,
        onSelect() {
          let name = ''
          const id = grouping.add(
            ids,
            (count) => (name = texts.newGroup?.(count) ?? `Group ${count}`)
          )
          askForName(id, name)
        }
      })
  }

  // A click on a node means its innermost group, the one with the fewest nodes.
  const findGroup = () => {
    if (target.type === 'edge') return undefined
    if (target.type === 'canvas')
      return pickGroupBox(
        engine,
        worldToScreen(engine.getViewport(), target.position),
        {}
      )
    const { key } = target.node
    const closed = groups.find(({ id }) => groupViewNodeId(id) === key)
    if (closed || (chosen.length > 1 && isOnSelection)) return closed
    return groups
      .filter(({ sourceNodeKeys }) => sourceNodeKeys.includes(key))
      .sort((a, b) => a.sourceNodeKeys.length - b.sourceNodeKeys.length)[0]
  }
  const at = findGroup()
  if (at)
    items.push(
      {
        label: texts.rename?.(at.label) ?? `Rename group ${at.label}`,
        onSelect: () => askForName(at.id, at.label)
      },
      {
        label: texts.ungroup?.(at.label) ?? `Ungroup ${at.label}`,
        onSelect: () => grouping.ungroup(at.id)
      }
    )
  return items
}

export interface GraphGroupPickerTexts {
  /** Name that screen readers announce. Defaults to `Groups`. */
  readonly group?: string
  /** Defaults to `Group by`. */
  readonly groupBy?: string
  /** Name of the second menu. Defaults to `Then by`. */
  readonly thenBy?: string
  /** Brings the ungrouped graph back. Defaults to `None`. */
  readonly none?: string
  /** Defaults to `Open all`. */
  readonly openAll?: string
  /** Defaults to `Close all`. */
  readonly closeAll?: string
  /** Counts groups from selections. Defaults to `2 own groups`. */
  readonly ownGroups?: (count: number) => string
  /** Takes the groups from selections apart. Defaults to `Ungroup`. */
  readonly ungroup?: string
  /**
   * Tells people who cannot see the graph what a choice did. Defaults to
   * `4 groups, 1 closed`.
   */
  readonly result?: (count: number, closed: number) => string
}

export interface GraphGroupPickerOptions<NodeData = unknown> {
  /**
   * What people can group by. The fields of a `GraphStylePicker` fit as well.
   * Keep the list outside of your render.
   */
  readonly fields: readonly GraphGroupField<NodeData>[]
  /**
   * What is grouped at first, such as `{ groupBy: ['Team'] }`, or a choice that
   * you stored.
   */
  readonly defaultGrouping?: Partial<GraphGroupingChoice>
  /** Translate the texts. */
  readonly labels?: GraphGroupPickerTexts
  /** Reports each change, for example to store it. */
  readonly onGroupingChange?: (grouping: GraphGroupingChoice) => void
  /** Receives an error of a value function. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphGroupPickerHandle<NodeData = unknown> {
  /** Removes the control and all groups that people chose. */
  (): void
  update(options: GraphGroupPickerOptions<NodeData>): void
  getGrouping(): GraphGroupingChoice
  /** Changes what you pass. `{ groupBy: [] }` groups by no field. */
  setGrouping(grouping: Partial<GraphGroupingChoice>): void
}

const pickers = new WeakSet<object>()

/**
 * Turns an element into a menu with which people group the nodes by a field of
 * your data, and by a second one inside of the first. `None` brings the graph
 * back as it was. Buttons open and close all groups. Boxes and closed groups
 * need the Canvas renderer.
 */
export function attachGraphGroupPicker<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphGroupPickerOptions<NodeData>
): GraphGroupPickerHandle<NodeData> {
  const state = engine['state']
  if (pickers.has(state))
    throw new Error('This graph already has a group picker.')
  const document = element.ownerDocument
  const restore = keepAttributes(element, ['style', 'role', 'aria-label'])
  let options = initialOptions
  let active = true
  const grouping = groupingOf(engine, options.defaultGrouping)

  function report(error: unknown): void {
    if (options.onError) options.onError(error)
    else throw error
  }

  const outer = createMenuRow(document, (id) => chooseField(0, id))
  const inner = createMenuRow(document, (id) => chooseField(1, id))
  /** A person chose something and waits to hear what it did. */
  let isAsked = false
  const status = create(document, 'div', UNSEEN_STYLE)
  status.setAttribute('role', 'status')
  const createButton = (action: () => void) => {
    const button = create(document, 'button')
    button.type = 'button'
    button.addEventListener('click', () => {
      isAsked = true
      action()
    })
    return button
  }
  const openAll = createButton(() => grouping.setAllClosed(false))
  const closeAll = createButton(() => grouping.setAllClosed(true))
  const buttons = create(document, 'div')
  buttons.append(openAll, closeAll)
  const ownText = create(document, 'span', 'flex:1;padding-left:4px;')
  const ungroup = createButton(() => {
    grouping.set({ ownGroups: [] })
    // The button is gone, and the keyboard goes on in the menu.
    outer.menu.focus({ preventScroll: true })
  })
  const own = create(document, 'div')
  own.append(ownText, ungroup)
  element.append(outer.row, inner.row, buttons, own, status)

  function chooseField(level: number, id: string | null): void {
    const { groupBy } = grouping.choice
    isAsked = true
    grouping.set({
      groupBy:
        id === null
          ? groupBy.slice(0, level)
          : // The same field twice would add nothing.
            [
              ...groupBy.slice(0, level),
              id,
              ...groupBy.slice(level + 1)
            ].filter((field, index) => index === level || field !== id)
    })
  }

  let drawn: readonly unknown[] = []
  function draw(): void {
    const theme = engine.getTheme()
    const { labels = {}, fields: offered } = options
    const { choice } = grouping
    const { groups = [] } = engine.viewSnapshot()
    drawn = [theme, engine.viewSnapshot().groups]
    element.style.cssText = `${PANEL_STYLE}display:block;width:220px;max-width:100%;min-height:0;padding:6px;`
    paintPanel(element, theme)
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', labels.group ?? 'Groups')
    const none = labels.none ?? 'None'
    const fields = offered.filter(({ nodeValue }) => nodeValue)
    const [first = null, second = null] = choice.groupBy
    const others = fields.filter((field) => fieldId(field) !== first)
    outer.name.textContent = labels.groupBy ?? 'Group by'
    inner.name.textContent = labels.thenBy ?? 'Then by'
    outer.fill(none, fields, first)
    inner.fill(none, others, second)
    outer.row.style.display = fields.length > 0 ? 'flex' : 'none'
    inner.row.style.display =
      first !== null && others.length > 0 ? 'flex' : 'none'
    for (const row of [outer, inner]) {
      row.paint(theme)
      row.name.style.minWidth = '60px'
    }
    const buttonStyle = `${ROW_STYLE}flex:1;justify-content:center;width:auto;min-height:${rowHeight()}px;padding:0 4px;text-decoration:underline;`
    openAll.textContent = labels.openAll ?? 'Open all'
    closeAll.textContent = labels.closeAll ?? 'Close all'
    for (const [button, isOff] of [
      [openAll, groups.every(({ collapsed }) => !collapsed)],
      [closeAll, groups.every(({ collapsed }) => collapsed)]
    ] as const) {
      // A disabled button would lose the focus of the keyboard.
      button.setAttribute('aria-disabled', String(isOff))
      button.style.cssText =
        buttonStyle + (isOff ? 'opacity:0.4;cursor:default;' : '')
    }
    buttons.style.cssText = `display:${groups.length > 0 ? 'flex' : 'none'};gap:4px;`
    const count = choice.ownGroups.length
    ownText.textContent =
      labels.ownGroups?.(count) ??
      `${count} own ${count === 1 ? 'group' : 'groups'}`
    ungroup.textContent = labels.ungroup ?? 'Ungroup'
    ungroup.style.cssText = `${buttonStyle}flex:none;`
    own.style.cssText = `display:${count > 0 ? 'flex' : 'none'};align-items:center;`
  }

  function announce(): void {
    isAsked = false
    const { groups = [] } = engine.viewSnapshot()
    const closed = groups.filter(({ collapsed }) => collapsed).length
    const count = groups.length
    status.textContent =
      options.labels?.result?.(count, closed) ??
      (count === 0
        ? 'No groups'
        : `${count} ${count === 1 ? 'group' : 'groups'}, ${closed === 0 ? 'all open' : closed === count ? 'all closed' : `${closed} closed`}`)
  }

  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') active = false
    if (type !== 'render:after') return
    if (
      engine.getTheme() !== drawn[0] ||
      engine.viewSnapshot().groups !== drawn[1]
    )
      draw()
    if (isAsked) announce()
  })
  const stopChanges = grouping.onChange(() => {
    draw()
    options.onGroupingChange?.(grouping.choice)
  })
  pickers.add(state)

  const dispose = () => {
    pickers.delete(state)
    stopEvents()
    stopChanges()
    for (const part of [outer.row, inner.row, buttons, own, status])
      part.remove()
    restore()
    if (!active) return
    active = false
    grouping.set(NO_GROUPING)
    grouping.setFields([])
  }
  try {
    grouping.setFields(options.fields, report)
    if (options.defaultGrouping) grouping.set(options.defaultGrouping)
    draw()
  } catch (error) {
    dispose()
    throw error
  }

  return Object.assign(dispose, {
    update(next: GraphGroupPickerOptions<NodeData>) {
      const previous = options
      options = next
      if (!active) return
      if (previous.fields !== next.fields) grouping.setFields(next.fields)
      if (previous.fields !== next.fields || previous.labels !== next.labels)
        draw()
    },
    getGrouping: () => grouping.choice,
    setGrouping(next: Partial<GraphGroupingChoice>) {
      if (active) grouping.set(next)
    }
  })
}
