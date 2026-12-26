import type { Model, State } from '../../python/js/src/model'
import widget from '../../python/js/src/widget'
import type { Graph, GraphNode, Positions } from '../src/graph'
import { create, renderDetails } from './details'
import { toWidget } from './look'

/** Height of the toolbar and the legend. */
const CHROME = 80
/** Below this, the names in the boxes are too small to read. */
const READABLE = 0.7

export interface ViewEvents {
  /** The user selected something, or nothing. */
  selected?: (graph: Graph, nodes: readonly GraphNode[]) => void
  moved?: (positions: Positions) => void
  ask?: ((graph: Graph, nodes: readonly GraphNode[]) => void) | undefined
  saveImage?: ((title: string, dataUrl: string) => void) | undefined
  /** Missing where there is no larger place. */
  enlarge?: (() => void) | undefined
}

/** The notebook widget with a heading and a strip for details. */
export class GraphView {
  private readonly state: State
  private readonly listeners = new Map<
    string,
    Set<(content?: unknown) => void>
  >()
  private readonly heading = create('h1')
  private readonly status = create('p', 'status')
  private readonly holder = create('div', 'graph')
  private readonly details = create('section', 'details')
  private graph: Graph | undefined
  private wheelZoom = false
  /** Number of nodes at the last change of the height. */
  private heightFor = 0
  /** From top to bottom, because the place is too narrow for a row. */
  private turned = false
  /** Show everything as soon as the new nodes have their places. */
  private fitNext = false

  constructor(
    element: HTMLElement,
    readonly events: ViewEvents
  ) {
    this.details.setAttribute('aria-live', 'polite')
    this.status.setAttribute('role', 'status')
    element.append(this.heading, this.status, this.holder, this.details)
    this.heading.hidden = this.holder.hidden = this.details.hidden = true
    this.state = {
      _positions: {},
      _selection: { nodes: [], edges: [] }
    } as unknown as State
  }

  /** Text in place of the graph, or above an older one. Empty hides it. */
  say(text: string): void {
    this.status.textContent = text
    this.status.hidden = !text
  }

  show(graph: Graph, positions: Positions = {}): void {
    const first = !this.graph
    this.graph = graph
    this.say('')
    this.heading.textContent = graph.title
    this.heading.hidden = this.holder.hidden = false
    this.apply()
    if (Object.keys(positions).length > 0) this.state._positions = positions
    this.state._selection = { nodes: graph.highlight, edges: [] }
    this.showDetails()
    if (first) {
      // Known nodes appear where the user left them. New ones join them after
      // that, because the widget arranges an incomplete start from scratch.
      const { nodes, edges } = this.state._graph
      const known = nodes.filter(({ id }) => id in positions)
      const partial = known.length > 0 && known.length < nodes.length
      if (partial)
        this.state._graph = {
          nodes: known,
          edges: edges.filter(
            ({ source, target }) => source in positions && target in positions
          )
        }
      widget.render({ model: this.model, el: this.holder })
      const { enlarge } = this.events
      if (enlarge) this.addEnlarge(enlarge)
      if (!partial) return
      this.state._graph = { nodes, edges }
      this.fitNext = true
      this.emit('change:_graph')
    } else this.emit('change:_graph')
  }

  /** In a page of its own, the wheel zooms instead of scrolling the chat. */
  setWheelZoom(wheelZoom: boolean): void {
    this.wheelZoom = wheelZoom
    if (!this.graph) return
    this.apply()
    this.emit('change:_options')
  }

  private apply(): void {
    const { data, options } = toWidget(this.graph!, {
      // The style sheet decides about the height.
      height: 0,
      wheelZoom: this.wheelZoom
    })
    this.state._graph = data
    this.state._options = this.turned
      ? { ...options, direction: options.direction === 'RL' ? 'BT' : 'TB' }
      : options
  }

  /** Processes with many steps get a higher card, so that they are readable. */
  private adaptHeight(positions: Positions): boolean {
    const { layout, direction, nodes } = this.graph!
    if (layout !== 'layers' || this.heightFor === nodes.length) return false
    const range = (axis: 0 | 1) => {
      const values = Object.values(positions).map((point) => point[axis])
      return Math.max(...values) - Math.min(...values)
    }
    const { clientWidth } = this.holder
    const scale = Math.min(1, clientWidth / (range(0) + 220))
    if (
      !this.turned &&
      (direction === 'LR' || direction === 'RL') &&
      clientWidth > 0 &&
      scale < READABLE &&
      // Boxes need about three times as much room next to each other.
      range(1) * 3 < range(0)
    ) {
      this.turned = true
      this.apply()
      // Arranges the graph again, which ends up here once more.
      this.emit('change:_options')
      return false
    }
    this.heightFor = nodes.length
    const height = Math.round((range(1) + 90) * scale) + CHROME
    this.holder.style.setProperty('--wanted', `${height}px`)
    return true
  }

  private readonly select = (id: string): void => {
    this.state._selection = { nodes: [id], edges: [] }
    this.emit('change:_selection')
    this.onSelection()
  }

  private onSelection(): void {
    this.showDetails()
    this.events.selected?.(this.graph!, this.selectedNodes())
  }

  private selectedNodes(): GraphNode[] {
    const { nodes } = this.state._selection
    return this.graph!.nodes.filter(({ id }) => nodes.includes(id))
  }

  private showDetails(): void {
    const graph = this.graph!
    const { ask } = this.events
    renderDetails(this.details, graph, this.state._selection.nodes, {
      select: this.select,
      ask: ask && ((nodes) => ask(graph, nodes))
    })
  }

  private addEnlarge(enlarge: () => void): void {
    const button = create('button', 'enlarge')
    button.type = 'button'
    button.title = 'Full screen'
    button.setAttribute('aria-label', 'Full screen')
    button.innerHTML =
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 7l5-5M10 2h4v4M7 9l-5 5M6 14H2v-4"/></svg>'
    button.addEventListener('click', enlarge)
    this.holder.querySelector('.graphspotlight-bar')!.append(button)
  }

  private emit(event: string, content?: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(content)
  }

  private readonly model: Model = {
    get: (name) => this.state[name],
    set: (name, value) => {
      this.state[name] = value
      if (name === '_selection') this.onSelection()
      if (name !== '_positions') return
      this.events.moved?.(value as Positions)
      if (this.adaptHeight(value as Positions) || this.fitNext)
        // The canvas learns about its new size before the next frame.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => this.emit('msg:custom', { type: 'fit' }))
        )
      this.fitNext = false
    },
    save_changes: () => {},
    on: (event, handler) => {
      const handlers = this.listeners.get(event) ?? new Set()
      handlers.add(handler as (content?: unknown) => void)
      this.listeners.set(event, handlers)
    },
    off: (event, handler) => {
      this.listeners.get(event)?.delete(handler as (content?: unknown) => void)
    },
    save_image: (dataUrl) => this.events.saveImage?.(this.graph!.title, dataUrl)
  }
}
