import {
  Component,
  computed,
  effect,
  ElementRef,
  input,
  NgZone,
  inject,
  output,
  signal,
  untracked,
  viewChild,
  type Signal
} from '@angular/core'
import {
  attachGraphContextMenu,
  attachGraphDetails,
  attachGraphFilter,
  attachGraphHiddenNote,
  attachGraphLoading,
  attachGraphNeighborhood,
  attachGraphPopover,
  attachGraphSearch,
  attachGraphStylePicker,
  type GraphContextMenuOptions,
  type GraphContextMenuTexts,
  type GraphDetailsOptions,
  type GraphDetailsPosition,
  type GraphDetailsTexts,
  type GraphEngine,
  type GraphFilterHandle,
  type GraphFilterHidden,
  type GraphFilterOptions,
  type GraphFilterRanges,
  type GraphFilterTexts,
  type GraphHiddenItems,
  type GraphHiddenNoteOptions,
  type GraphHiddenNoteTexts,
  type GraphItem,
  type GraphItemControlOptions,
  type GraphLoadingHandle,
  type GraphLoadingOptions,
  type GraphLoadingTexts,
  type GraphNeighborhoodDirection,
  type GraphNeighborhoodHandle,
  type GraphNeighborhoodOptions,
  type GraphPopoverOptions,
  type GraphPopoverSide,
  type GraphPopoverTexts,
  type GraphSearchControlOptions,
  type GraphSearchHandle,
  type GraphSearchTexts,
  type GraphStyleChoice,
  type GraphStylePickerHandle,
  type GraphStylePickerOptions,
  type GraphStylePickerTexts
} from '@graphspotlight/engine'
import type { GraphId } from '@graphspotlight/core'

import { graphHosts, injectGraphEngine } from './host.js'
import { PANEL_STYLES, type GraphPanelPosition } from './panel.js'

// The components are not generic. `any` lets an app use its own records.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Engine = GraphEngine<any, any>
type SearchOptions = GraphSearchControlOptions<any, any>
type FilterOptions = GraphFilterOptions<any, any>
type PickerOptions = GraphStylePickerOptions<any, any>
type DetailsOptions = GraphDetailsOptions<any, any>
type MenuOptions = GraphContextMenuOptions<any, any>
type PopoverOptions = GraphPopoverOptions<any, any>
type Item = GraphItem<any, any>
/* eslint-enable @typescript-eslint/no-explicit-any */

interface Handle<Options> {
  (): void
  update(options: Options): void
}

/**
 * Connects a control of the engine with the lifetime of a component. Call it in
 * a field or constructor.
 */
function useControl<Options, Attached extends Handle<Options>>(
  engine: Signal<Engine | null | undefined>,
  options: () => Options,
  attach: (engine: Engine, options: Options) => Attached
): Signal<Attached | null> {
  const surrounding = injectGraphEngine()
  const source = computed(() => engine() ?? surrounding())
  const handle = signal<Attached | null>(null)
  const connected = (target: Engine): Options => {
    const host = graphHosts.get(target)
    const reports: GraphItemControlOptions & {
      onError(error: unknown): void
    } = {
      onViewportChange: (viewport) => host?.onViewportChange(viewport),
      onSelectionChange: (selection) => host?.onSelectionChange(selection),
      onError: (error) => host?.onError(error)
    }
    return { ...options(), ...reports }
  }
  // The controls call functions of the app. What they read is not a dependency
  // of these effects.
  effect((onCleanup) => {
    const target = source()
    if (!target) return
    untracked(() => {
      try {
        const attached = attach(target, connected(target))
        handle.set(attached)
        onCleanup(() => {
          handle.set(null)
          attached()
        })
      } catch (error) {
        graphHosts.get(target)?.onError(error)
      }
    })
  })
  effect(() => {
    const target = source()
    if (!target) return
    const next = connected(target)
    const current = handle()
    untracked(() => current?.update(next))
  })
  return handle.asReadonly()
}

/** Runs a listener where Angular notices what it changes. */
function inZone(): (run: () => void) => void {
  const zone = inject(NgZone)
  return (run) => zone.run(run)
}

// An open list covers the details.
const LIST_STYLES = `${PANEL_STYLES}
  :host { display: block; }
  :host([data-position]) { z-index: 102; }
  :host([data-position='static']) { position: static; }
`

/**
 * A search field for the graph. Arrow keys and Enter, or a click, choose a
 * result. The graph then selects it and moves to it. Put it inside
 * `graphspotlight-graph`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-search',
  standalone: true,
  template: '<div #element></div>',
  styles: [LIST_STYLES],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphSearchComponent {
  /** `static` leaves it where you put it, for example in a panel. */
  readonly position = input<GraphPanelPosition | 'static'>('top-left')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * More text that finds an item, besides its label and ID. Defaults to the
   * texts and numbers in `data`.
   */
  readonly searchText = input<SearchOptions['searchText']>()
  /** Also finds edges. */
  readonly edges = input(false)
  /** Results in the list at once. Defaults to 8. */
  readonly maxResults = input<number>()
  /** Zooms in at least this far when it moves to a result. Defaults to 1. */
  readonly zoom = input<number>()
  /** Opens the closed groups around a result instead of leading to them. */
  readonly openGroups = input(false)
  /** Translate the texts. */
  readonly labels = input<GraphSearchTexts>()
  /** A person chose this result. */
  readonly result = output<Item>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()
  private readonly handle = useControl<SearchOptions, GraphSearchHandle>(
    this.engine,
    () => ({
      searchText: this.searchText(),
      edges: this.edges(),
      maxResults: this.maxResults(),
      zoom: this.zoom(),
      openGroups: this.openGroups(),
      labels: this.labels(),
      onResult: (item) => this.run(() => this.result.emit(item))
    }),
    (engine, options) =>
      attachGraphSearch(this.element().nativeElement, engine, options)
  )

  /** Moves the keyboard focus into the field, for example for a shortcut. */
  focus(): void {
    this.handle()?.focus()
  }
}

/**
 * A button that opens lists of the values in your data. Switching a value off
 * hides its nodes or edges, and the others keep their places. Put it inside
 * `graphspotlight-graph`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-filter',
  standalone: true,
  template: '<div #element></div>',
  styles: [LIST_STYLES],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphFilterComponent {
  /** `static` leaves it where you put it, for example in a panel. */
  readonly position = input<GraphPanelPosition | 'static'>('top-right')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /** One list per entry, with the value of a node or an edge. */
  readonly facets = input.required<FilterOptions['facets']>()
  /** Values that start switched off. */
  readonly defaultHidden = input<GraphFilterHidden>()
  /** Ranges that start limited, such as `{ Amount: [100, null] }`. */
  readonly defaultRanges = input<GraphFilterRanges>()
  /** What happens to filtered items. */
  readonly others = input<'hide' | 'fade'>('hide')
  /**
   * Also filters nodes that lose all of their edges through the filter. Nodes
   * that had none before stay.
   */
  readonly hideUnconnected = input(false)
  /** Shows the lists from the start. */
  readonly defaultOpen = input(false)
  /** Translate the texts. */
  readonly labels = input<GraphFilterTexts>()
  readonly hiddenChange = output<GraphFilterHidden>()
  /** The limited ranges. Save them to restore them. */
  readonly rangesChange = output<GraphFilterRanges>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()
  private readonly handle = useControl<FilterOptions, GraphFilterHandle>(
    this.engine,
    () => ({
      facets: this.facets(),
      defaultHidden: this.defaultHidden(),
      defaultRanges: this.defaultRanges(),
      others: this.others(),
      hideUnconnected: this.hideUnconnected(),
      defaultOpen: this.defaultOpen(),
      labels: this.labels(),
      onHiddenChange: (hidden) =>
        this.run(() => this.hiddenChange.emit(hidden)),
      onRangesChange: (ranges) => this.run(() => this.rangesChange.emit(ranges))
    }),
    (engine, options) =>
      attachGraphFilter(this.element().nativeElement, engine, options)
  )

  getHidden(): GraphFilterHidden {
    return this.handle()?.getHidden() ?? {}
  }

  setHidden(hidden: GraphFilterHidden): void {
    this.handle()?.setHidden(hidden)
  }

  getRanges(): GraphFilterRanges {
    return this.handle()?.getRanges() ?? {}
  }

  setRanges(ranges: GraphFilterRanges): void {
    this.handle()?.setRanges(ranges)
  }
}

/**
 * Two menus with which people choose what the colors and sizes in the graph
 * show, each with its legend. Put it inside `graphspotlight-graph`. Works with
 * every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-style-picker',
  standalone: true,
  template: '<div #element></div>',
  styles: [
    PANEL_STYLES,
    // A long legend scrolls inside the graph.
    `
      :host {
        display: block;
      }
      :host([data-position]) {
        display: flex;
        max-height: calc(100% - 24px);
      }
      :host([data-position='static']) {
        display: block;
        position: static;
        max-height: none;
      }
    `
  ],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphStylePickerComponent {
  /** `static` leaves it where you put it, for example in a panel. */
  readonly position = input<GraphPanelPosition | 'static'>('top-right')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /** What people can choose. Keep the list in a field of your class. */
  readonly fields = input.required<PickerOptions['fields']>()
  /** Also offers the number of edges at a node, with the ID `connections`. */
  readonly connections = input(false)
  /** ID of the field that colors show at first. */
  readonly defaultColorBy = input<string | null>()
  /** ID of the field that sizes show at first. */
  readonly defaultSizeBy = input<string | null>()
  /**
   * Colors for the most common values. All other values share a gray. Defaults
   * to six colors that fit the theme.
   */
  readonly colors = input<readonly string[]>()
  /** Colors of the lowest and the highest number, as `#rrggbb`. */
  readonly gradient = input<readonly [string, string]>()
  /** Translate the texts. */
  readonly labels = input<GraphStylePickerTexts>()
  /** Someone chose another field. */
  readonly choiceChange = output<GraphStyleChoice>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()
  private readonly handle = useControl<PickerOptions, GraphStylePickerHandle>(
    this.engine,
    () => ({
      fields: this.fields(),
      connections: this.connections(),
      defaultColorBy: this.defaultColorBy(),
      defaultSizeBy: this.defaultSizeBy(),
      colors: this.colors(),
      gradient: this.gradient(),
      labels: this.labels(),
      onChoiceChange: (choice) => this.run(() => this.choiceChange.emit(choice))
    }),
    (engine, options) =>
      attachGraphStylePicker(this.element().nativeElement, engine, options)
  )

  getChoice(): GraphStyleChoice {
    return this.handle()?.getChoice() ?? { colorBy: null, sizeBy: null }
  }

  setChoice(choice: Partial<GraphStyleChoice>): void {
    this.handle()?.setChoice(choice)
  }
}

/**
 * Tells how many items `hideItems` and `showOnlyItems` have hidden, with buttons
 * to undo and to show all. Without hidden items, it is not visible. Put it
 * inside `graphspotlight-graph`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-hidden-note',
  standalone: true,
  template: '<div #element></div>',
  styles: [
    PANEL_STYLES,
    `
      :host {
        display: block;
      }
      :host([data-position='bottom']) {
        right: 12px;
        left: 12px;
        width: fit-content;
        margin: 0 auto;
      }
      :host([data-position='static']) {
        position: static;
      }
    `
  ],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphHiddenNoteComponent {
  /**
   * `bottom` is the middle of the lower edge. `static` leaves it where you put
   * it, for example in a panel.
   */
  readonly position = input<GraphPanelPosition | 'bottom' | 'static'>('bottom')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /** Also counts the nodes that filters take away. */
  readonly filtered = input(false)
  /** Translate the texts. */
  readonly labels = input<GraphHiddenNoteTexts>()
  /** What is hidden after each change, for example to store it. */
  readonly hiddenItemsChange = output<GraphHiddenItems>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()

  constructor() {
    useControl<GraphHiddenNoteOptions, Handle<GraphHiddenNoteOptions>>(
      this.engine,
      () => ({
        filtered: this.filtered(),
        labels: this.labels(),
        onHiddenItemsChange: (items) =>
          this.run(() => this.hiddenItemsChange.emit(items))
      }),
      (engine, options) =>
        attachGraphHiddenNote(this.element().nativeElement, engine, options)
    )
  }
}

/**
 * A panel for the selected node or edge, with its data and its neighbors. It
 * closes with the selection. On phones it sits along the bottom. Its content
 * appears below the data. Put it inside `graphspotlight-graph`. Works with every
 * renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-details',
  standalone: true,
  // Hidden until an item is selected.
  template: '<div #element style="display: none"><ng-content /></div>',
  styles: [
    ':host { display: block; }',
    // Above the other controls. Only the panel itself takes the pointer.
    ':host([data-inside]) { position: absolute; inset: 12px 12px calc(12px + var(--graphspotlight-bottom, 0px)); z-index: 101; display: flex; pointer-events: none; }'
  ],
  host: { '[attr.data-inside]': 'engine() === undefined ? "" : null' }
})
export class GraphDetailsComponent {
  /** Corner of the graph. */
  readonly position = input<GraphDetailsPosition>('top-right')
  /**
   * Only needed outside the graph: the engine from its `ready` output. The
   * panel then stays where you put it.
   */
  readonly engine = input<Engine | null>()
  /** Lists the texts and numbers in `data`. */
  readonly fields = input(true)
  /** Lists the neighbors as buttons that lead to them. */
  readonly connections = input(true)
  /** Names the neighbors inside closed groups and opens these on a press. */
  readonly openGroups = input(false)
  /** Translate the texts. */
  readonly labels = input<GraphDetailsTexts>()
  /** The item for your own content. Null when the panel closes. */
  readonly itemChange = output<Item | null>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()

  constructor() {
    useControl<DetailsOptions, Handle<DetailsOptions>>(
      this.engine,
      () => ({
        position: this.position(),
        fields: this.fields(),
        connections: this.connections(),
        openGroups: this.openGroups(),
        labels: this.labels(),
        onItemChange: (item) => this.run(() => this.itemChange.emit(item))
      }),
      (engine, options) =>
        attachGraphDetails(this.element().nativeElement, engine, options)
    )
  }
}

/**
 * Opens your entries on a right click, a long press, the menu key or Shift+F10.
 * Put it inside `graphspotlight-graph`. Use either this or the `contextMenu`
 * output.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-context-menu',
  standalone: true,
  template: '',
  styles: [':host { display: none; }']
})
export class GraphContextMenuComponent {
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * The entries for a node, an edge or the background. Without entries, the
   * browser shows its own menu.
   */
  readonly items = input.required<MenuOptions['items']>()
  /** Translate the names that screen readers announce. */
  readonly labels = input<GraphContextMenuTexts>()

  private readonly run = inZone()

  constructor() {
    useControl<MenuOptions, Handle<MenuOptions>>(
      this.engine,
      () => {
        const items = this.items()
        return {
          labels: this.labels(),
          items: (target, engine) =>
            items(target, engine).map((entry) =>
              typeof entry === 'object' && entry !== null
                ? { ...entry, onSelect: () => this.run(entry.onSelect) }
                : entry
            )
        }
      },
      attachGraphContextMenu
    )
  }
}

/**
 * Shows only what is within a number of steps of a node, and hides or fades the
 * rest. Nodes keep their places, and the camera returns when it ends.
 * Put it inside `graphspotlight-graph`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-neighborhood',
  standalone: true,
  template: '',
  styles: [':host { display: none; }']
})
export class GraphNeighborhoodComponent {
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * The node in the middle, or a group, which stands for all of its members.
   * `null` shows the whole graph again.
   */
  readonly nodeId = input.required<GraphId | null | undefined>()
  /**
   * How many edges away from the node the neighborhood reaches. `Infinity`
   * follows them to the end.
   */
  readonly steps = input(1)
  /** `out` finds what the node leads to, `in` what leads to it. */
  readonly direction = input<GraphNeighborhoodDirection>('both')
  /** What happens to everything else. */
  readonly others = input<'hide' | 'fade'>('hide')
  /** Moves the camera to the neighborhood, and back when it ends. */
  readonly fitToView = input(true)

  constructor() {
    useControl<GraphNeighborhoodOptions, GraphNeighborhoodHandle>(
      this.engine,
      () => ({
        nodeId: this.nodeId(),
        steps: this.steps(),
        direction: this.direction(),
        others: this.others(),
        fitToView: this.fitToView()
      }),
      attachGraphNeighborhood
    )
  }
}

/**
 * A popover at the selected node or edge, or at the one that `nodeId` or
 * `edgeId` names. It follows its item when the camera or the node moves, and
 * stays inside the graph. Its content appears below the data. Put it inside
 * `graphspotlight-graph`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-popover',
  standalone: true,
  // Hidden until it has an item.
  template: '<div #element style="display: none"><ng-content /></div>',
  styles: [':host { display: block; }']
})
export class GraphPopoverComponent {
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * The node that the popover belongs to. `null` closes it. Without `nodeId` and
   * `edgeId`, it belongs to the node or edge that is selected on its own.
   */
  readonly nodeId = input<GraphId | null>()
  /** The edge that the popover belongs to. `null` closes it. */
  readonly edgeId = input<GraphId | null>()
  /** The preferred side. Without enough room there, it takes another one. */
  readonly side = input<GraphPopoverSide>('top')
  /** Shows the name of the item and a button that closes the popover. */
  readonly header = input(true)
  /** Lists the texts and numbers in `data`. */
  readonly fields = input(true)
  /** Translate the texts. */
  readonly labels = input<GraphPopoverTexts>()
  /** A person closed it. Set `nodeId` or `edgeId` to `null` here. */
  readonly closed = output()
  /** The item for your own content. Null when the popover closes. */
  readonly itemChange = output<Item | null>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()

  constructor() {
    useControl<PopoverOptions, Handle<PopoverOptions>>(
      this.engine,
      () => ({
        nodeId: this.nodeId(),
        edgeId: this.edgeId(),
        side: this.side(),
        header: this.header(),
        fields: this.fields(),
        labels: this.labels(),
        onClose: () => this.run(() => this.closed.emit()),
        onItemChange: (item) => this.run(() => this.itemChange.emit(item))
      }),
      (engine, options) =>
        attachGraphPopover(this.element().nativeElement, engine, options)
    )
  }
}

/**
 * Tells people that the graph is on its way while its first layout runs. It
 * appears after a short delay, and only while there is nothing else to see. Its
 * content replaces the sign and the text. Put it inside `graphspotlight-graph`.
 * Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-loading',
  standalone: true,
  template: '<div #element style="visibility: hidden"><ng-content /></div>',
  styles: [':host { display: block; }']
})
export class GraphLoadingComponent {
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /** Milliseconds before it appears. Defaults to 300. */
  readonly delayMs = input<number>()
  /** Translate the text. */
  readonly labels = input<GraphLoadingTexts>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')

  constructor() {
    useControl<GraphLoadingOptions, GraphLoadingHandle>(
      this.engine,
      () => ({ delayMs: this.delayMs(), labels: this.labels() }),
      (engine, options) =>
        attachGraphLoading(this.element().nativeElement, engine, options)
    )
  }
}
