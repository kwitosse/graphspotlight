import type { GraphId, GraphSnapshot } from '@graphspotlight/core'
import type {
  GraphLayerContext,
  HtmlGraphLayer,
  RenderNode
} from '@graphspotlight/renderer'
import { nodeBodyExtent } from '@graphspotlight/renderer/internal'
import { groupRectangles } from './group-layer.js'
import { groupViewNodeId } from './grouped-view.js'
import {
  getTreeBranches,
  type GraphTreeBranch,
  type GraphTreeTraversal
} from './tree-collapse.js'
import type { GraphViewSnapshot } from './view.js'

export interface CollapseControl<Id> {
  readonly id: Id
  readonly key: string
  readonly name: string
  readonly collapsed: boolean
  readonly text: string
  /** More about it, for example why something failed. */
  readonly title?: string
  /** Screen position of the left edge or the center. */
  readonly x: number
  readonly y: number
  readonly align: 'start' | 'center'
}

// Half the size of a node, 6 pixels across. Many smaller nodes would leave no
// room for their buttons. A phone shows a small graph with nodes of 8 pixels.
const MIN_NODE_PIXELS = 3
const MAX_CONTROLS = 300
// Keeps the click target large enough for touch around a small sign.
export const TARGET_PIXELS = 24
const MAX_NUDGE = 8

export function nodeCorner<N, E>(
  layer: GraphLayerContext<N, E>,
  node: RenderNode<N>
): { x: number; y: number } | null {
  const { zoom } = layer.viewport
  const extent = nodeBodyExtent(node)
  if (
    !node.style.visible ||
    node.style.opacity <= 0 ||
    // Nodes without a place lie on top of each other, but a single one does not.
    (node.needsLayout && layer.snapshot.nodes.length > 1) ||
    Math.min(extent.x, extent.y) * zoom < MIN_NODE_PIXELS
  )
    return null
  const center = layer.worldToScreen(node.position)
  // The corner of a large circle is outside of it and can cover other names.
  if (
    node.style.shape === 'ellipse' &&
    Math.min(extent.x, extent.y) * zoom > TARGET_PIXELS
  )
    return { x: center.x, y: center.y - (extent.y * zoom) / 2 }
  // On a small node, the button moves outward so that the middle stays free. A
  // click there selects the node.
  const offset = (half: number) =>
    Math.max(half * zoom * 0.85, TARGET_PIXELS / 2 + half * zoom * 0.5)
  return {
    x: center.x + offset(extent.x),
    y: center.y - offset(extent.y)
  }
}

/**
 * Moves the button of a closed group or branch a little when the button of an
 * open group covers its edge. Both then keep a full click target. Buttons that
 * lie further over each other stay: a large step would look like a jump.
 */
function makeRoom(
  { x, y }: { readonly x: number; readonly y: number },
  fixed: readonly { readonly x: number; readonly y: number }[]
): { x: number; y: number } {
  for (const other of fixed) {
    const [dx, dy] = [x - (other.x + TARGET_PIXELS / 2), y - other.y]
    const [overX, overY] = [dx, dy].map(
      (distance) => TARGET_PIXELS - Math.abs(distance)
    ) as [number, number]
    const over = Math.min(overX, overY)
    if (over <= 0 || over > MAX_NUDGE) continue
    if (overX <= overY) x += Math.sign(dx) * overX
    else y += Math.sign(dy) * overY
  }
  return { x, y }
}

export function createCollapseControlLayer<Id, N, E>(
  id: string,
  read: (layer: GraphLayerContext<N, E>) => Iterable<CollapseControl<Id>>,
  onToggle: (id: Id) => void,
  /** The button with the keyboard focus is gone. Receives those that stay. */
  onFocusLost?: (
    id: Id,
    others: readonly { readonly id: Id; readonly button: HTMLElement }[]
  ) => void
): HtmlGraphLayer<N, E> {
  let update: ((layer: GraphLayerContext<N, E>) => void) | null = null
  return {
    id,
    type: 'html',
    coordinates: 'screen',
    input: 'exclusive',
    wheel: 'graph',
    mount(root, context) {
      const { ownerDocument } = root
      const mounted = new Map<
        string,
        {
          button: HTMLButtonElement
          sign: HTMLElement
          control: CollapseControl<Id>
        }
      >()
      const create = (control: CollapseControl<Id>) => {
        const button = ownerDocument.createElement('button')
        button.type = 'button'
        button.style.cssText = `position:absolute;left:0;top:0;box-sizing:border-box;min-width:${TARGET_PIXELS}px;height:${TARGET_PIXELS}px;padding:0;border:0;background:none;cursor:pointer;display:flex;align-items:center;justify-content:center;white-space:nowrap;`
        const sign = ownerDocument.createElement('span')
        sign.style.cssText =
          'box-sizing:border-box;min-width:16px;height:16px;padding:0 4px;border:1px solid;border-radius:8px;font-size:11px;line-height:14px;text-align:center;'
        button.append(sign)
        const entry = { button, sign, control }
        button.addEventListener('click', () => onToggle(entry.control.id))
        mounted.set(control.key, entry)
        root.append(button)
        return entry
      }
      update = (layer) => {
        const { width, height } = layer.viewport
        const { theme } = layer.snapshot
        const kept = new Set<string>()
        const controls: CollapseControl<Id>[] = []
        for (const control of read(layer)) {
          const { x, y } = control
          if (
            x < -TARGET_PIXELS ||
            y < -TARGET_PIXELS ||
            x > width + TARGET_PIXELS ||
            y > height + TARGET_PIXELS
          )
            continue
          if (controls.length >= MAX_CONTROLS) break
          controls.push(control)
        }
        const fixed = controls.filter(({ align }) => align === 'start')
        for (const control of controls) {
          const { x, y } =
            control.align === 'start' ? control : makeRoom(control, fixed)
          kept.add(control.key)
          const entry = mounted.get(control.key) ?? create(control)
          entry.control = control
          const { button, sign } = entry
          // A name has to contain the visible text, here the number of hidden
          // nodes. Speech control finds the button by it.
          button.setAttribute(
            'aria-label',
            /\d/.test(control.text)
              ? `${control.name} ${control.text}`
              : control.name
          )
          button.title = control.title ?? ''
          button.setAttribute('aria-expanded', String(!control.collapsed))
          // The number on a closed group is wider, so it cannot hide the button
          // of the open group around it.
          button.style.zIndex = control.align === 'start' ? '1' : ''
          const shift = control.align === 'center' ? '-50%' : '0'
          button.style.transform = `translate(${x}px,${y}px) translate(${shift},-50%)`
          if (sign.textContent !== control.text) sign.textContent = control.text
          sign.style.background = theme.backgroundColor
          sign.style.color = theme.label.fill
          sign.style.borderColor = theme.edge.stroke
          sign.style.fontFamily = theme.label.fontFamily
        }
        const { activeElement } = root.getRootNode() as Document | ShadowRoot
        let lost: CollapseControl<Id> | undefined
        for (const [key, { button, control }] of mounted)
          if (!kept.has(key)) {
            if (button === activeElement) lost = control
            button.remove()
            mounted.delete(key)
          }
        if (lost)
          onFocusLost?.(
            lost.id,
            Array.from(mounted.values(), ({ button, control }) => ({
              id: control.id,
              button
            }))
          )
      }
      update(context)
      return () => {
        update = null
      }
    },
    update(_root, layer) {
      update?.(layer)
    }
  }
}

/**
 * Buttons that close and open the groups of `engine.setViewGroups`. The button
 * of an open group sits on the top border of its background, so pass the same
 * paddings as to `createGroupBackgroundLayer`. A closed group shows how many
 * nodes it contains.
 */
export function createGroupControlLayer<N = unknown, E = unknown>(options: {
  readonly id?: string
  readonly snapshot: () => GraphViewSnapshot<N, E>
  readonly onToggle: (groupId: string) => void
  readonly padding?: number
  readonly nestedPadding?: number
}): HtmlGraphLayer<N, E> {
  const { padding = 16, nestedPadding = 0 } = options
  return createCollapseControlLayer<string, N, E>(
    options.id ?? 'graphora-group-controls',
    function* (layer) {
      const { groups = [], provenance } = options.snapshot()
      if (groups.length === 0) return
      const nodes = new Map(
        layer.snapshot.nodes.map((node) => [node.key, node])
      )
      const open = new Map(
        groupRectangles(groups, layer, padding, nestedPadding).map(
          (rectangle) => [rectangle.group.id, rectangle]
        )
      )
      const shown = new Map(
        provenance.nodes.map((node) => [node.visibleKey, node.sourceNodeKeys])
      )
      for (const { id, label, collapsed, sourceNodeKeys } of groups) {
        const rectangle = open.get(id)
        const node = collapsed ? nodes.get(groupViewNodeId(id)) : undefined
        const corner = node && nodeCorner(layer, node)
        const control = { id, key: id, name: label, collapsed }
        const all = sourceNodeKeys.length
        const visible = shown.get(groupViewNodeId(id))?.length ?? all
        if (
          rectangle &&
          !nodes.get(rectangle.group.visibleNodeKeys[0]!)?.needsLayout
        ) {
          const { x, y } = layer.worldToScreen(rectangle)
          yield {
            ...control,
            text: '−',
            x: x + 4,
            y,
            align: 'start'
          }
        } else if (corner)
          yield {
            ...control,
            // A filter can hide some of the nodes inside.
            text: `+${visible < all ? `${visible}/` : ''}${all}`,
            ...corner,
            align: 'center'
          }
      }
    },
    options.onToggle
  )
}

/**
 * Buttons that close and open the branches of a tree. Use it together with
 * `createTreeCollapseFilter` and the same collapsed nodes.
 */
export function createTreeControlLayer<N = unknown, E = unknown>(options: {
  readonly id?: string
  readonly snapshot: () => GraphSnapshot<N, E>
  readonly collapsedNodeIds: () => readonly GraphId[]
  /** Which way the edges point. Defaults to `outgoing`, parent to child. */
  readonly traversal?: GraphTreeTraversal
  readonly onToggle: (nodeId: GraphId) => void
}): HtmlGraphLayer<N, E> {
  let source: { nodes: unknown; edges: unknown; collapsed: unknown } | undefined
  let branches: ReadonlyMap<string, GraphTreeBranch> = new Map()
  return createCollapseControlLayer<GraphId, N, E>(
    options.id ?? 'graphora-tree-controls',
    function* (layer) {
      const snapshot = options.snapshot()
      const collapsed = options.collapsedNodeIds()
      const { nodes, edges } = snapshot
      if (
        source?.nodes !== nodes ||
        source.edges !== edges ||
        source.collapsed !== collapsed
      ) {
        source = { nodes, edges, collapsed }
        branches = new Map(
          getTreeBranches(snapshot, collapsed, options.traversal).map(
            (branch) => [branch.key, branch]
          )
        )
      }
      for (const node of layer.snapshot.nodes) {
        const branch = branches.get(node.key)
        const corner = branch && nodeCorner(layer, node)
        if (!corner) continue
        yield {
          id: branch.id,
          key: branch.key,
          name: branch.label,
          collapsed: branch.collapsed,
          text: branch.collapsed ? `+${branch.hiddenCount || ''}` : '−',
          ...corner,
          align: 'center'
        }
      }
    },
    options.onToggle
  )
}
