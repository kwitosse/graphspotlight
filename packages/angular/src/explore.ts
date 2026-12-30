import {
  ApplicationRef,
  Component,
  computed,
  contentChild,
  DestroyRef,
  effect,
  ElementRef,
  input,
  NgZone,
  inject,
  output,
  signal,
  TemplateRef,
  untracked,
  viewChild,
  type EmbeddedViewRef,
  type Signal
} from '@angular/core'
import {
  attachGraphChanges,
  attachGraphAnalysis,
  attachGraphContextMenu,
  attachGraphDescription,
  attachGraphDetails,
  attachGraphExpand,
  attachGraphFilter,
  attachGraphGrid,
  attachGraphGroupPicker,
  attachGraphHiddenNote,
  attachGraphHistory,
  attachGraphLoading,
  attachGraphLayoutPicker,
  attachGraphMergedEdges,
  attachGraphNeighborhood,
  attachGraphNotes,
  attachGraphSavedViews,
  attachGraphPathFinder,
  attachGraphPatternFinder,
  attachGraphPopover,
  attachGraphSearch,
  attachGraphStylePicker,
  attachGraphTable,
  attachGraphToolbar,
  type GraphContextMenuHandle,
  type GraphChangeSet,
  type GraphChangesHandle,
  type GraphChangesOptions,
  type GraphChangesTexts,
  type GraphChangesVersion,
  type GraphAnalysisChange,
  type GraphAnalysisHandle,
  type GraphAnalysisOptions,
  type GraphAnalysisTexts,
  type GraphContextMenuOptions,
  type GraphContextMenuTexts,
  type GraphDescriptionOptions,
  type GraphDetailsOptions,
  type GraphDetailsPosition,
  type GraphDetailsTexts,
  type GraphExpandHandle,
  type GraphExpandOptions,
  type GraphExpandTexts,
  type GraphEngine,
  type GraphFilterHandle,
  type GraphFilterHidden,
  type GraphFilterOptions,
  type GraphFilterRanges,
  type GraphFilterTexts,
  type GraphGridHandle,
  type GraphGridOptions,
  type GraphGroupingChoice,
  type GraphGroupPickerHandle,
  type GraphGroupPickerOptions,
  type GraphGroupPickerTexts,
  type GraphHiddenItems,
  type GraphHiddenNoteOptions,
  type GraphHiddenNoteTexts,
  type GraphHistoryHandle,
  type GraphHistoryOptions,
  type GraphHistoryPart,
  type GraphHistoryState,
  type GraphHistoryTexts,
  type GraphItem,
  type GraphItemControlOptions,
  type GraphLoadingHandle,
  type GraphLoadingOptions,
  type GraphLoadingTexts,
  type GraphMenuEntry,
  type GraphMenuTarget,
  type GraphNeighborhoodDirection,
  type GraphNeighborhoodFocus,
  type GraphNeighborhoodHandle,
  type GraphMergedEdgesHandle,
  type GraphMergedEdgesOptions,
  type GraphNeighborhoodOptions,
  type GraphPathFinderChange,
  type GraphPathFinderHandle,
  type GraphNamedView,
  type GraphNotesHandle,
  type GraphNotesOptions,
  type GraphLayoutPickerHandle,
  type GraphLayoutPickerOptions,
  type GraphLayoutPickerTexts,
  type GraphSavedViewsHandle,
  type GraphSavedViewsOptions,
  type GraphSavedViewsTexts,
  type GraphPathFinderOptions,
  type GraphPathFinderTexts,
  type GraphPatternFinderChange,
  type GraphPatternFinderHandle,
  type GraphPatternFinderOptions,
  type GraphPatternFinderTarget,
  type GraphPatternFinderTexts,
  type GraphPopoverOptions,
  type GraphPopoverSide,
  type GraphPopoverTexts,
  type GraphSearchControlOptions,
  type GraphSearchHandle,
  type GraphSearchTexts,
  type GraphStyleChoice,
  type GraphStylePickerHandle,
  type GraphStylePickerOptions,
  type GraphStylePickerTexts,
  type GraphSummary,
  type GraphTableOptions,
  type GraphTableSort,
  type GraphTableTexts,
  type GraphToolbarOptions,
  type GraphToolbarTexts
} from '@graphspotlight/engine'
import {
  isEmptyElement,
  mapMenuEntries,
  NO_GROUPING
} from '@graphspotlight/engine/internal'
import type { GraphId } from '@graphspotlight/core'
import type {
  GraphAnnotationAnchor,
  GraphAnnotations,
  GraphItemRef
} from '@graphspotlight/renderer'

import { graphHosts, injectGraphEngine } from './host.js'
import { PANEL_STYLES, stackHost, type GraphPanelPosition } from './panel.js'

// The components are not generic. `any` lets an app use its own records.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Engine = GraphEngine<any, any>
type SearchOptions = GraphSearchControlOptions<any, any>
type FilterOptions = GraphFilterOptions<any, any>
type PickerOptions = GraphStylePickerOptions<any, any>
type LayoutOptions = GraphLayoutPickerOptions<any, any>
type GroupOptions = GraphGroupPickerOptions<any>
type DetailsOptions = GraphDetailsOptions<any, any>
type MenuOptions = GraphContextMenuOptions<any, any>
type MenuTarget = GraphMenuTarget<any, any>
type ExpandOptions = GraphExpandOptions<any, any>
type MergeOptions = GraphMergedEdgesOptions<any>
type PopoverOptions = GraphPopoverOptions<any, any>
type ChangesOptions = GraphChangesOptions<any, any>
type PathOptions = GraphPathFinderOptions<any>
type PatternOptions = GraphPatternFinderOptions<any, any>
type TableOptions = GraphTableOptions<any, any>
type ToolbarOptions = GraphToolbarOptions<any, any>
type AnalysisOptions = GraphAnalysisOptions<any, any>
type Item = GraphItem<any, any>
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface Handle<Options> {
  (): void
  update(options: Options): void
}

/**
 * Connects a control of the engine with the lifetime of a component. Call it in
 * a field or constructor.
 */
export function useControl<Options, Attached extends Handle<Options>>(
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
export function inZone(): <Result>(run: () => Result) => Result {
  const zone = inject(NgZone)
  return (run) => zone.run(run)
}

// An open list covers the details.
const LIST_STYLES = `${PANEL_STYLES}
  :host { display: block; }
  :host([data-position]) { z-index: calc(102 + var(--graphspotlight-order, 0)); }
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

  constructor() {
    stackHost(this.position)
  }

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

  constructor() {
    stackHost(this.position)
  }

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
        max-height: calc(100% - 24px - var(--graphspotlight-taken, 0px));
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

  constructor() {
    stackHost(this.position)
  }

  getChoice(): GraphStyleChoice {
    return this.handle()?.getChoice() ?? { colorBy: null, sizeBy: null }
  }

  setChoice(choice: Partial<GraphStyleChoice>): void {
    this.handle()?.setChoice(choice)
  }
}

/**
 * A menu with which people group the nodes by a field of your data, and by a
 * second one inside of the first. `None` brings the graph back as it was. Add
 * `getGroupMenuItems` to the entries of a context menu for groups from a
 * selection. Put it inside `graphspotlight-graph`. Needs the Canvas renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-group-picker',
  standalone: true,
  template: '<div #element></div>',
  styles: [
    PANEL_STYLES,
    `
      :host {
        display: block;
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
export class GraphGroupPickerComponent {
  /** `static` leaves it where you put it, for example in a panel. */
  readonly position = input<GraphPanelPosition | 'static'>('top-left')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /** What people can group by. Keep the list in a field of your class. */
  readonly fields = input.required<GroupOptions['fields']>()
  /** What is grouped at first, or a choice that you stored. */
  readonly defaultGrouping = input<Partial<GraphGroupingChoice>>()
  /** Translate the texts. */
  readonly labels = input<GraphGroupPickerTexts>()
  /** The groups changed, for example to store them. */
  readonly groupingChange = output<GraphGroupingChoice>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()
  private readonly handle = useControl<GroupOptions, GraphGroupPickerHandle>(
    this.engine,
    () => ({
      fields: this.fields(),
      defaultGrouping: this.defaultGrouping(),
      labels: this.labels(),
      onGroupingChange: (grouping) =>
        this.run(() => this.groupingChange.emit(grouping))
    }),
    (engine, options) =>
      attachGraphGroupPicker(this.element().nativeElement, engine, options)
  )

  constructor() {
    stackHost(this.position)
  }

  getGrouping(): GraphGroupingChoice {
    return this.handle()?.getGrouping() ?? NO_GROUPING
  }

  setGrouping(grouping: Partial<GraphGroupingChoice>): void {
    this.handle()?.setGrouping(grouping)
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
    stackHost(this.position)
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

/** What the template in a context menu gets. */
export interface GraphContextMenuContext {
  /** What the menu is for: `let-target`. */
  readonly $implicit: MenuTarget
  /** Closes the menu: `let-close="close"`. */
  readonly close: () => void
}

/**
 * Opens your entries on a right click, a long press, the menu key or Shift+F10.
 * Entries can have an icon, a shortcut, a check mark and a submenu. An
 * `<ng-template let-target let-close="close">` in it shows your own content above
 * them. Put it inside `graphspotlight-graph`. Use either this or the
 * `contextMenu` output.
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
   * browser shows its own menu. A promise shows a sign until they are there. A key
   * press in the graph also calls it, to find the `shortcut` of an entry.
   */
  readonly items = input<MenuOptions['items']>()
  /** Translate the texts. */
  readonly labels = input<GraphContextMenuTexts>()
  /** What the menu has opened for, and null when it closes. */
  readonly openChange = output<MenuTarget | null>()

  private readonly template =
    contentChild<TemplateRef<GraphContextMenuContext>>(TemplateRef)
  private readonly application = inject(ApplicationRef)
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef)
  private readonly run = inZone()
  private view: EmbeddedViewRef<GraphContextMenuContext> | null = null
  private readonly handle = useControl<MenuOptions, GraphContextMenuHandle>(
    this.engine,
    () => {
      const items = this.items()
      const template = this.template()
      return {
        labels: this.labels(),
        items:
          items &&
          ((target, engine) =>
            mapMenuEntries(items(target, engine), (item) => {
              const onSelect = 'onSelect' in item && item.onSelect
              return onSelect
                ? { ...item, onSelect: () => this.run(onSelect) }
                : item
            })),
        content: template && ((target) => this.draw(template, target)),
        onOpenChange: (target) => {
          if (target === null) this.clear()
          this.run(() => this.openChange.emit(target))
        }
      }
    },
    attachGraphContextMenu
  )

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clear())
  }

  /**
   * Opens the menu for a node or an edge, or for the background with `null`. With
   * `anchor`, such as a button, the menu opens at this element, and a second call
   * closes it. Returns false when no menu is open afterwards.
   */
  open(item: GraphItemRef | null, anchor?: Element): boolean {
    return this.handle()?.open(item, anchor) ?? false
  }

  close(): void {
    this.handle()?.close()
  }

  private draw(
    template: TemplateRef<GraphContextMenuContext>,
    target: MenuTarget
  ): HTMLElement | null {
    const element = this.host.nativeElement.ownerDocument.createElement('div')
    this.run(() => {
      const view = template.createEmbeddedView({
        $implicit: target,
        close: () => this.close()
      })
      this.view = view
      this.application.attachView(view)
      view.detectChanges()
      element.append(...(view.rootNodes as Node[]))
    })
    if (!isEmptyElement(element)) return element
    this.clear()
    return null
  }

  private clear(): void {
    this.view?.destroy()
    this.view = null
  }
}

/**
 * Lets people grow the graph: a button on a node, or a double click, loads its
 * neighbors, shows them beside it and closes them again. Everything else keeps
 * its place. Put it inside
 * `graphspotlight-graph`. The buttons need the Canvas or WebGL renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-expand',
  standalone: true,
  template: '',
  styles: [':host { display: none; }']
})
export class GraphExpandComponent {
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * Returns the neighbors of a node and the edges to them, for example from your
   * server. All at once or in parts, with `next`.
   */
  readonly load = input.required<ExpandOptions['load']>()
  /**
   * How many neighbors a node has in all. The button then shows how many are
   * missing.
   */
  readonly neighborCount = input<ExpandOptions['neighborCount']>()
  /** Most nodes that appear in one step. Defaults to 25. */
  readonly pageSize = input<number>()
  /** `active` stands for the node under the pointer and the selected ones. */
  readonly buttons = input<'active' | 'all' | 'none'>('active')
  /** Opens and closes a node on a double click. */
  readonly doubleClick = input(true)
  /** Moves the camera to new nodes outside of the view, only as far as needed. */
  readonly fitToView = input(true)
  /** Moves other nodes aside where new ones find no place near their node. */
  readonly makeRoom = input(false)
  /** Nodes that are open at first. Read once. */
  readonly defaultOpened = input<readonly GraphId[]>()
  /** Translate the texts. */
  readonly labels = input<GraphExpandTexts>()
  /** The opened nodes after each change. */
  readonly openedChange = output<readonly GraphId[]>()

  private readonly run = inZone()
  private readonly handle = useControl<ExpandOptions, GraphExpandHandle>(
    this.engine,
    () => {
      const load = this.load()
      return {
        load: (request) => this.run(() => load(request)),
        neighborCount: this.neighborCount(),
        pageSize: this.pageSize(),
        buttons: this.buttons(),
        doubleClick: this.doubleClick(),
        fitToView: this.fitToView(),
        makeRoom: this.makeRoom(),
        defaultOpened: this.defaultOpened(),
        labels: this.labels(),
        onOpenedChange: (nodeIds) =>
          this.run(() => this.openedChange.emit(nodeIds))
      }
    },
    attachGraphExpand
  )

  /** Shows neighbors of a node, or the next part of them. */
  open(nodeId: GraphId): void {
    this.handle()?.open(nodeId)
  }

  /** Hides the neighbors that no other opened node needs. */
  close(nodeId: GraphId): void {
    this.handle()?.close(nodeId)
  }

  getOpened(): readonly GraphId[] {
    return this.handle()?.getOpened() ?? []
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
  /**
   * A history went back or forward to another neighborhood. Keep it in your own
   * state.
   */
  readonly focusChange = output<GraphNeighborhoodFocus>()

  private readonly run = inZone()

  constructor() {
    useControl<GraphNeighborhoodOptions, GraphNeighborhoodHandle>(
      this.engine,
      () => ({
        nodeId: this.nodeId(),
        steps: this.steps(),
        direction: this.direction(),
        others: this.others(),
        fitToView: this.fitToView(),
        onFocusChange: (focus) => this.run(() => this.focusChange.emit(focus))
      }),
      attachGraphNeighborhood
    )
  }
}

/**
 * A button that finds the paths between two nodes. People choose both by a click
 * in the graph or by name, and go through the alternatives. The graph fades
 * everything else. Put it inside `graphspotlight-graph`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-path-finder',
  standalone: true,
  template: '<div #element></div>',
  styles: [LIST_STYLES],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphPathFinderComponent {
  /** `static` leaves it where you put it, for example in a panel. */
  readonly position = input<GraphPanelPosition | 'static'>('top-left')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * The start. A new value opens the panel. People can choose another one, which
   * `pathChange` reports. The ID of a closed group stands for its members.
   */
  readonly sourceId = input<GraphId | null>()
  /** The end, like `sourceId`. */
  readonly targetId = input<GraphId | null>()
  /** More nodes to connect with these two. Needs `connect`. */
  readonly moreIds = input<readonly GraphId[]>()
  /** `connectNodes` of `@graphspotlight/analytics`, for more than two nodes. */
  readonly connect = input<PathOptions['connect']>()
  /**
   * `out` follows the edges in their direction, `in` against it. Edges without a
   * direction count both ways. Defaults to `both`.
   */
  readonly direction = input<GraphNeighborhoodDirection>()
  /**
   * What an edge costs, a number from 0. The first path is then the one with the
   * least sum instead of the fewest steps.
   */
  readonly weight = input<PathOptions['weight']>()
  /** Text for the sum of the weights, for example `12 ms`. */
  readonly formatWeight = input<PathOptions['formatWeight']>()
  /** Most edges in a path. Defaults to no limit. */
  readonly maxSteps = input<number>()
  /** Most paths to go through. Defaults to 10. */
  readonly maxPaths = input<number>()
  /** Moves the camera to each path. */
  readonly fitToView = input(true)
  /**
   * A press on a node of the path opens the closed groups around it. Otherwise it
   * leads to the closed group.
   */
  readonly openGroups = input(false)
  /** Shows the panel from the start. */
  readonly defaultOpen = input(false)
  /** Translate the texts. */
  readonly labels = input<GraphPathFinderTexts>()
  /** The start, the end and the path in the graph after each change. */
  readonly pathChange = output<GraphPathFinderChange>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()
  private readonly handle = useControl<PathOptions, GraphPathFinderHandle>(
    this.engine,
    () => ({
      sourceId: this.sourceId(),
      targetId: this.targetId(),
      moreIds: this.moreIds(),
      connect: this.connect(),
      direction: this.direction(),
      weight: this.weight(),
      formatWeight: this.formatWeight(),
      maxSteps: this.maxSteps(),
      maxPaths: this.maxPaths(),
      fitToView: this.fitToView(),
      openGroups: this.openGroups(),
      defaultOpen: this.defaultOpen(),
      labels: this.labels(),
      onPathChange: (change) => this.run(() => this.pathChange.emit(change))
    }),
    (engine, options) =>
      attachGraphPathFinder(this.element().nativeElement, engine, options)
  )

  constructor() {
    stackHost(this.position)
  }

  /** Opens the panel, for example from a menu entry. */
  open(ends?: {
    readonly sourceId?: GraphId | null
    readonly targetId?: GraphId | null
    readonly moreIds?: readonly GraphId[]
  }): void {
    this.handle()?.open(ends)
  }

  close(): void {
    this.handle()?.close()
  }
}

/**
 * Shows what differs between an earlier version and the graph. New, removed and
 * changed items get a color and a sign, and removed ones appear pale at their old
 * place, without entering the data. A list names the old and the new values, and
 * a switch goes back to either version. Put it inside `graphspotlight-graph`. Works with every
 * renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-changes',
  standalone: true,
  template: '<div #element></div>',
  styles: [LIST_STYLES],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphChangesComponent {
  /** `static` leaves it where you put it, for example in a panel. */
  readonly position = input<GraphPanelPosition | 'static'>('top-left')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * The earlier version, as data or from `engine.snapshot()`. The graph itself is
   * the later one. Null compares nothing and hides the control. Keep the same
   * object while it is the same version.
   */
  readonly before = input<ChangesOptions['before']>()
  /** What shows first. Defaults to `both`. */
  readonly defaultVersion = input<GraphChangesVersion>()
  /**
   * What happens to everything that is the same, while both versions show.
   * People can choose another one. Defaults to `fade`.
   */
  readonly defaultUnchanged = input<ChangesOptions['defaultUnchanged']>()
  /**
   * Going to a node inside of a closed group opens the group. Otherwise it leads
   * to the closed group.
   */
  readonly openGroups = input(false)
  /** Shows the list of all changes from the start. */
  readonly defaultOpen = input(false)
  /**
   * The values to compare and to show, by their name. Defaults to everything in
   * `data` and `attributes`. Names, ends and directions always count, places
   * never.
   */
  readonly fields = input<ChangesOptions['fields']>()
  /** Text for a value of the data. Undefined uses the default. */
  readonly formatValue = input<ChangesOptions['formatValue']>()
  /** Translate the texts. */
  readonly labels = input<GraphChangesTexts>()
  /** What differs, and null while there is nothing to compare. */
  readonly changesChange = output<GraphChangeSet | null>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()
  private readonly handle = useControl<ChangesOptions, GraphChangesHandle>(
    this.engine,
    () => ({
      before: this.before(),
      defaultVersion: this.defaultVersion(),
      defaultUnchanged: this.defaultUnchanged(),
      openGroups: this.openGroups(),
      defaultOpen: this.defaultOpen(),
      fields: this.fields(),
      formatValue: this.formatValue(),
      labels: this.labels(),
      onChangesChange: (changes) =>
        this.run(() => this.changesChange.emit(changes))
    }),
    (engine, options) =>
      attachGraphChanges(this.element().nativeElement, engine, options)
  )

  constructor() {
    stackHost(this.position)
  }

  /** Goes to the next change, and from the last one to the first. */
  next(): void {
    this.handle()?.next()
  }

  previous(): void {
    this.handle()?.previous()
  }

  setVersion(version: GraphChangesVersion): void {
    this.handle()?.setVersion(version)
  }
}

/**
 * Notes on the graph, and a list of all of them. People filter the notes by type
 * and state, sort them, go to their place, write new ones and mark them as done.
 * A press on a note in the graph shrinks it to a badge with its number. Put it
 * inside `graphspotlight-graph`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-notes',
  standalone: true,
  template: '<div #element></div>',
  styles: [LIST_STYLES],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphNotesComponent {
  /** `static` leaves it where you put it, for example in a panel. */
  readonly position = input<GraphPanelPosition | 'static'>('top-left')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * The notes, from `createGraphAnnotations`. Your app keeps them: `subscribe`
   * tells about changes, and `capture` gives them as JSON. Keep the same object.
   */
  readonly notes = input.required<GraphAnnotations>()
  /** What kinds of notes there are. Without any, nobody has to choose one. */
  readonly types = input<GraphNotesOptions['types']>()
  /** Name of the person at the screen. New notes get it as their author. */
  readonly author = input<GraphNotesOptions['author']>()
  /** People can read and shrink notes, but not change them. */
  readonly readOnly = input(false)
  /** Shows the list from the start. */
  readonly defaultOpen = input(false)
  /** Which notes show first. Defaults to all of them. */
  readonly defaultState = input<GraphNotesOptions['defaultState']>()
  /** Defaults to `number`, the order of the registry. */
  readonly defaultSort = input<GraphNotesOptions['defaultSort']>()
  /** Going to a node inside of a closed group opens the group. */
  readonly openGroups = input(false)
  /** Text for the time of a note. Defaults to the date in the browser language. */
  readonly formatTime = input<GraphNotesOptions['formatTime']>()
  /** Only for an app that already shows the same notes with its own layer. */
  readonly layer = input<GraphNotesOptions['layer']>()
  /** Translate the texts. */
  readonly labels = input<GraphNotesOptions['labels']>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly handle = useControl<GraphNotesOptions, GraphNotesHandle>(
    this.engine,
    () => ({
      notes: this.notes(),
      types: this.types(),
      author: this.author(),
      readOnly: this.readOnly(),
      defaultOpen: this.defaultOpen(),
      defaultState: this.defaultState(),
      defaultSort: this.defaultSort(),
      openGroups: this.openGroups(),
      formatTime: this.formatTime(),
      layer: this.layer(),
      labels: this.labels()
    }),
    (engine, options) =>
      attachGraphNotes(this.element().nativeElement, engine, options)
  )

  constructor() {
    stackHost(this.position)
  }

  /** Selects a note and moves the camera to its place. */
  goTo(id: string): void {
    this.handle()?.goTo(id)
  }

  /**
   * Opens the form for a new note. Without an anchor, the note goes to the
   * selected node or edge.
   */
  add(anchor?: GraphAnnotationAnchor): void {
    this.handle()?.add(anchor)
  }
}

/**
 * A list of layouts from which people choose how the graph is arranged, such as
 * from top to bottom or in rings around the selected node. Nodes move to their
 * new places, and `Original` brings back how the graph looked before. New data
 * keeps the chosen layout. Each layout only loads when someone chooses it. Put it
 * inside `graphspotlight-graph`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-layout-picker',
  standalone: true,
  template: '<div #element></div>',
  styles: [LIST_STYLES],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphLayoutPickerComponent {
  /** `static` leaves it where you put it, for example in a panel. */
  readonly position = input<GraphPanelPosition | 'static'>('top-left')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /** What people can choose besides the layout of the graph itself. */
  readonly layouts = input<LayoutOptions['layouts']>()
  /** The layout to start with, for example one that you stored. Read once. */
  readonly defaultChoice = input<string | null>()
  /** Shows the list from the start. */
  readonly defaultOpen = input(false)
  /** How a layout runs after someone chose it. */
  readonly layoutOptions = input<LayoutOptions['layoutOptions']>()
  /** Translate the texts. */
  readonly labels = input<GraphLayoutPickerTexts>()
  /** Someone chose a layout. Null is the one of the graph. */
  readonly choiceChange = output<string | null>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()
  private readonly handle = useControl<LayoutOptions, GraphLayoutPickerHandle>(
    this.engine,
    () => ({
      layouts: this.layouts(),
      defaultChoice: this.defaultChoice(),
      defaultOpen: this.defaultOpen(),
      layoutOptions: this.layoutOptions(),
      labels: this.labels(),
      onChoiceChange: (choice) => this.run(() => this.choiceChange.emit(choice))
    }),
    (engine, options) =>
      attachGraphLayoutPicker(this.element().nativeElement, engine, options)
  )

  constructor() {
    stackHost(this.position)
  }

  /** The ID of the chosen layout, or null for the one of the graph itself. */
  getChoice(): string | null {
    return this.handle()?.getChoice() ?? null
  }

  /**
   * Arranges the graph with this layout. Null goes back to how the graph looked
   * before. The current choice arranges the graph again.
   */
  setChoice(choice: string | null): Promise<void> {
    return this.handle()?.setChoice(choice) ?? Promise.resolve()
  }
}

/**
 * A list of views that people save under a name and open again: closed groups,
 * filters, hidden items, the selection, the places of the nodes and the camera.
 * Your app stores them on `viewsChange`. Put it inside `graphspotlight-graph`.
 * Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-saved-views',
  standalone: true,
  template: '<div #element></div>',
  styles: [LIST_STYLES],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphSavedViewsComponent {
  /** `static` leaves it where you put it, for example in a panel. */
  readonly position = input<GraphPanelPosition | 'static'>('top-left')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /** The views to start with, for example those that you stored. Read once. */
  readonly defaultViews = input<readonly GraphNamedView[]>()
  /** Opens this view once the graph is there. Read once. */
  readonly defaultViewId = input<string>()
  /** Shows the list from the start. */
  readonly defaultOpen = input(false)
  /** People can open views, but not change them. */
  readonly readOnly = input(false)
  /** Opening a view puts nodes back where they were. */
  readonly positions = input(true)
  /** Translate the texts. */
  readonly labels = input<GraphSavedViewsTexts>()
  /** The views after each change. Store them here. */
  readonly viewsChange = output<readonly GraphNamedView[]>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()
  private readonly handle = useControl<
    GraphSavedViewsOptions,
    GraphSavedViewsHandle
  >(
    this.engine,
    () => ({
      defaultViews: this.defaultViews(),
      defaultViewId: this.defaultViewId(),
      defaultOpen: this.defaultOpen(),
      readOnly: this.readOnly(),
      positions: this.positions(),
      labels: this.labels(),
      onViewsChange: (views) => this.run(() => this.viewsChange.emit(views))
    }),
    (engine, options) =>
      attachGraphSavedViews(this.element().nativeElement, engine, options)
  )

  constructor() {
    stackHost(this.position)
  }

  /**
   * Saves what the graph shows now. Without a name, it gets one such as `View 3`.
   * Null before the first layout is ready.
   */
  save(name?: string): GraphNamedView | null {
    return this.handle()?.save(name) ?? null
  }

  /**
   * Shows the graph as it was in this view. Returns false when there is no such
   * view.
   */
  open(id: string): boolean {
    return this.handle()?.open(id) ?? false
  }

  getViews(): readonly GraphNamedView[] {
    return this.handle()?.getViews() ?? []
  }

  /** Replaces all views, for example with those from your server. */
  setViews(views: readonly GraphNamedView[]): void {
    this.handle()?.setViews(views)
  }
}

/**
 * Buttons that go back and forward through what a person did with the graph:
 * opened groups, filters, a neighborhood, a path, hidden items, selections and
 * moves of the camera. A list names every step. It is independent of the undo of
 * an editor. Put it inside `graphspotlight-graph`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-history',
  standalone: true,
  template: '<div #element></div>',
  styles: [
    LIST_STYLES,
    `
      :host([data-position='top']) {
        right: 12px;
        left: 12px;
        width: fit-content;
        margin: 0 auto;
      }
    `
  ],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphHistoryComponent {
  /**
   * `top` is the middle of the upper edge. `static` leaves it where you put it,
   * for example in a panel.
   */
  readonly position = input<GraphPanelPosition | 'top' | 'static'>('top')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * What makes a step. Everything else stays as it is when a person goes back.
   * Defaults to all parts. Read once.
   */
  readonly parts = input<readonly GraphHistoryPart[]>()
  /** Most steps to keep. The oldest go first. Defaults to 50. */
  readonly maxSteps = input<number>()
  /** With the focus on the graph, `<` goes back and `>` goes forward. */
  readonly keys = input(true)
  /** Steps that you stored. Restore the view itself first. */
  readonly defaultState = input<GraphHistoryState>()
  /** Translate the texts. */
  readonly labels = input<GraphHistoryTexts>()
  /** The steps after each change, for example to store them. */
  readonly historyChange = output<GraphHistoryState>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()
  private readonly handle = useControl<GraphHistoryOptions, GraphHistoryHandle>(
    this.engine,
    () => ({
      parts: this.parts(),
      maxSteps: this.maxSteps(),
      keys: this.keys(),
      defaultState: this.defaultState(),
      labels: this.labels(),
      onHistoryChange: (state) => this.run(() => this.historyChange.emit(state))
    }),
    (engine, options) =>
      attachGraphHistory(this.element().nativeElement, engine, options)
  )

  constructor() {
    stackHost(this.position)
  }

  /** Returns false when there is no earlier step. */
  back(): boolean {
    return this.handle()?.back() ?? false
  }

  /** Returns false when there is no later step. */
  forward(): boolean {
    return this.handle()?.forward() ?? false
  }

  /**
   * Goes to the step with this place in the list. The current one shows the graph
   * as it was in this step, for example after `setState`.
   */
  goTo(index: number): boolean {
    return this.handle()?.goTo(index) ?? false
  }

  /** Null while there is no graph. */
  getState(): GraphHistoryState | null {
    return this.handle()?.getState() ?? null
  }

  /** Replaces the steps. The graph itself stays as it is. */
  setState(state: GraphHistoryState): void {
    this.handle()?.setState(state)
  }

  /** Forgets all steps and starts again from what the graph shows now. */
  clear(): void {
    this.handle()?.clear()
  }
}

/**
 * Shows the description of the graph in words to everyone. Without it, the graph
 * gives the same text to screen readers only. It follows filters and groups. Put
 * it inside `graphspotlight-graph`, or below the graph with `engine`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-description',
  standalone: true,
  template: '<div #element></div>',
  styles: [
    PANEL_STYLES,
    `
      :host {
        display: block;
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
export class GraphDescriptionComponent {
  /** `static` leaves it where you put it. */
  readonly position = input<GraphPanelPosition | 'static'>('bottom-left')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /** Returns your own text, for example in another language. */
  readonly text = input<(summary: GraphSummary) => string>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')

  constructor() {
    stackHost(this.position)
    useControl<GraphDescriptionOptions, Handle<GraphDescriptionOptions>>(
      this.engine,
      () => ({ text: this.text() }),
      (engine, options) =>
        attachGraphDescription(this.element().nativeElement, engine, options)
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
 * A toolbar at everything that is selected, or at the items that `nodeIds` and
 * `edgeIds` name. It takes the same entries as the context menu, follows its
 * items, and stays inside the graph. Alt+F10 leads from the graph to it. Its
 * content comes before the buttons. Put it inside `graphspotlight-graph`. Works
 * with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-toolbar',
  standalone: true,
  // Hidden until there are items.
  template: '<div #element style="display: none"><ng-content /></div>',
  styles: [':host { display: block; }']
})
export class GraphToolbarComponent {
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * The buttons for these items, with the same entries as in a context menu. An
   * entry with an icon shows only the icon and tells its label on hover and
   * focus. An entry with `items` opens a menu.
   */
  readonly items = input<ToolbarOptions['items']>()
  /** An empty list closes the toolbar. Defaults to what is selected. */
  readonly nodeIds = input<readonly GraphId[]>()
  /** The edges that the toolbar belongs to. */
  readonly edgeIds = input<readonly GraphId[]>()
  /** The preferred side. Without enough room there, it takes another one. */
  readonly side = input<GraphPopoverSide>('top')
  /** Translate the texts. */
  readonly labels = input<GraphToolbarTexts>()
  /** The items for your own content. Empty when the toolbar closes. */
  readonly itemsChange = output<readonly Item[]>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()

  constructor() {
    useControl<ToolbarOptions, Handle<ToolbarOptions>>(
      this.engine,
      () => {
        const items = this.items()
        return {
          items:
            items &&
            ((selected, engine) =>
              mapMenuEntries(items(selected, engine), (item) => {
                const onSelect = 'onSelect' in item && item.onSelect
                return onSelect
                  ? { ...item, onSelect: () => this.run(onSelect) }
                  : item
              }) as readonly GraphMenuEntry[]),
          nodeIds: this.nodeIds(),
          edgeIds: this.edgeIds(),
          side: this.side(),
          labels: this.labels(),
          onItemsChange: (next) => this.run(() => this.itemsChange.emit(next))
        }
      },
      (engine, options) =>
        attachGraphToolbar(this.element().nativeElement, engine, options)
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
  /** Milliseconds until a button offers the faster automatic layout. */
  readonly cancelAfterMs = input<number>()
  /** Translate the text. */
  readonly labels = input<GraphLoadingTexts>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')

  constructor() {
    useControl<GraphLoadingOptions, GraphLoadingHandle>(
      this.engine,
      () => ({
        delayMs: this.delayMs(),
        cancelAfterMs: this.cancelAfterMs(),
        labels: this.labels()
      }),
      (engine, options) =>
        attachGraphLoading(this.element().nativeElement, engine, options)
    )
  }
}

/**
 * A grid of dots or lines behind the graph. It moves and scales with the camera
 * and stays calm while people zoom. Exports leave it out unless they get
 * `backdrop: true`. Put it inside `graphspotlight-graph`. Works with Canvas and
 * WebGL.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-grid',
  standalone: true,
  template: '',
  styles: [':host { display: none; }']
})
export class GraphGridComponent {
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /** Defaults to `dots`. */
  readonly pattern = input<GraphGridOptions['pattern']>()
  /**
   * Distance in graph units, or one for each direction, as in
   * `snapDrag: { grid }`. Defaults to 20.
   */
  readonly size = input<GraphGridOptions['size']>()
  /** Defaults to the color of edges in the theme. */
  readonly color = input<string>()
  /** From 0 to 1. */
  readonly opacity = input<number>()
  /** Diameter of a dot or width of a line in CSS pixels. */
  readonly thickness = input<number>()

  constructor() {
    useControl<GraphGridOptions, GraphGridHandle>(
      this.engine,
      () => ({
        pattern: this.pattern(),
        size: this.size(),
        color: this.color(),
        opacity: this.opacity(),
        thickness: this.thickness()
      }),
      attachGraphGrid
    )
  }
}

/**
 * Draws all edges in one direction between the same two nodes as one line that
 * gets wider with their number. A double click shows each of them. Your graph
 * stays as it is. Put it inside
 * `graphspotlight-graph`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-merged-edges',
  standalone: true,
  template: '',
  styles: [':host { display: none; }']
})
export class GraphMergedEdgesComponent {
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * Edges with different values get a line of their own, for example one for
   * each kind. Without it, all edges in one direction between two nodes share a
   * line.
   */
  readonly by = input<MergeOptions['by']>()
  /**
   * What the width of a line stands for, for example a sum of money. Defaults to
   * the number of edges.
   */
  readonly amount = input<MergeOptions['amount']>()
  /**
   * The label of a line, or false for none. Defaults to `Transfer ×12` when all
   * edges have the label `Transfer`, otherwise to `×12`. A function also labels
   * edges that have a line for themselves.
   */
  readonly label = input<MergeOptions['label']>()
  /** The `data` of a line, for your style rules, the details and the tooltip. */
  readonly data = input<MergeOptions['data']>()
  /**
   * One line for both directions, with an arrowhead at each end that an edge
   * leads to.
   */
  readonly bothWays = input(false)
  /** Fewer edges than this stay on their own. Defaults to 2. */
  readonly minEdges = input<number>()
  /** Wider lines for larger amounts. */
  readonly showAmount = input(true)
  /** Opens a line and merges it again on a double click. */
  readonly doubleClick = input(true)
  /** Lines that are open at first, as `getOpened` returned them. Read once. */
  readonly defaultOpened = input<readonly GraphId[]>()
  /** The ids of the open lines after each change. */
  readonly openedChange = output<readonly GraphId[]>()

  private readonly run = inZone()
  private readonly handle = useControl<MergeOptions, GraphMergedEdgesHandle>(
    this.engine,
    () => ({
      by: this.by(),
      amount: this.amount(),
      label: this.label(),
      data: this.data(),
      bothWays: this.bothWays(),
      minEdges: this.minEdges(),
      showAmount: this.showAmount(),
      doubleClick: this.doubleClick(),
      defaultOpened: this.defaultOpened(),
      onOpenedChange: (edgeIds) =>
        this.run(() => this.openedChange.emit(edgeIds))
    }),
    attachGraphMergedEdges
  )

  /** Shows each edge of a line. Takes the id of the line or of an edge in it. */
  open(edgeId: GraphId): void {
    this.handle()?.open(edgeId)
  }

  /** Draws the edges as one line again. Without an id, all of them. */
  close(edgeId?: GraphId): void {
    this.handle()?.close(edgeId)
  }

  getOpened(): readonly GraphId[] {
    return this.handle()?.getOpened() ?? []
  }
}

/**
 * A table of the nodes and edges, for a place next to `graphspotlight-graph`. It
 * lists what the graph shows, and both share the selection. People sort by a
 * column, move the camera with a double click, and copy the rows or save them as
 * CSV. It fills its parent. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-table',
  standalone: true,
  template: '<div #element></div>',
  styles: [':host { display: block; height: 100%; }']
})
export class GraphTableComponent {
  /** The engine from the `ready` output of the graph. */
  readonly engine = input<Engine | null>()
  /**
   * Columns of the node table. Defaults to the name and the texts, numbers and
   * dates in `data`. `false` leaves the table out.
   */
  readonly nodeColumns = input<TableOptions['nodeColumns']>()
  /** Columns of the edge table, like `nodeColumns`. */
  readonly edgeColumns = input<TableOptions['edgeColumns']>()
  /** The table that shows first. Defaults to `nodes`. */
  readonly defaultItems = input<'nodes' | 'edges'>()
  /** How the first table starts. Defaults to the order of the data. */
  readonly defaultSort = input<GraphTableSort>()
  /** Zooms in to at least this value on the way to a single row. Defaults to 1. */
  readonly zoom = input<number>()
  /** A double click on a node in a closed group opens the group. */
  readonly openGroups = input(false)
  /** Name of the saved file. Defaults to `nodes.csv` or `edges.csv`. */
  readonly fileName = input<string>()
  /** Translate the texts. */
  readonly labels = input<GraphTableTexts>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')

  constructor() {
    useControl<TableOptions, Handle<TableOptions>>(
      this.engine,
      () => ({
        nodeColumns: this.nodeColumns(),
        edgeColumns: this.edgeColumns(),
        defaultItems: this.defaultItems(),
        defaultSort: this.defaultSort(),
        zoom: this.zoom(),
        openGroups: this.openGroups(),
        fileName: this.fileName(),
        labels: this.labels()
      }),
      (engine, options) =>
        attachGraphTable(this.element().nativeElement, engine, options)
    )
  }
}

/**
 * A menu of questions about the graph, such as which nodes connect the others.
 * The answer colors or sizes the graph, with a legend, one sentence that explains
 * it, and a list that leads to the first ten. It counts only what filters leave
 * visible. Put it inside `graphspotlight-graph`. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-analysis',
  standalone: true,
  template: '<div #element></div>',
  styles: [
    PANEL_STYLES,
    // A long answer scrolls. The buttons in the other corners stay free.
    `
      :host {
        display: block;
      }
      :host([data-position]) {
        display: flex;
        max-width: calc(100% - 108px);
        max-height: max(50%, 100% - 160px);
      }
      :host([data-position='static']) {
        display: block;
        position: static;
        max-width: none;
        max-height: none;
      }
    `
  ],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphAnalysisComponent {
  /** `static` leaves it where you put it, for example in a panel. */
  readonly position = input<GraphPanelPosition | 'static'>('top-left')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /**
   * What people can ask, for example `createConnectorsQuestion()` of
   * `@graphspotlight/analytics`. Keep the list in a field of your class.
   */
  readonly questions = input.required<AnalysisOptions['questions']>()
  /** ID of the question that is answered at first. */
  readonly defaultQuestion = input<string | null>()
  /** Zooms in to at least this value on the way to a single item. Defaults to 1. */
  readonly zoom = input<number>()
  /**
   * A press on a node in a closed group opens the group. Otherwise it leads to
   * the closed group.
   */
  readonly openGroups = input(false)
  /** Translate the texts. The questions have their own. */
  readonly labels = input<GraphAnalysisTexts>()
  /** Each new answer, also when the graph has changed. */
  readonly answerChange = output<GraphAnalysisChange>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()
  private readonly handle = useControl<AnalysisOptions, GraphAnalysisHandle>(
    this.engine,
    () => ({
      questions: this.questions(),
      defaultQuestion: this.defaultQuestion(),
      zoom: this.zoom(),
      openGroups: this.openGroups(),
      labels: this.labels(),
      onAnswerChange: (change) => this.run(() => this.answerChange.emit(change))
    }),
    (engine, options) =>
      attachGraphAnalysis(this.element().nativeElement, engine, options)
  )

  constructor() {
    stackHost(this.position)
  }

  /** Asks the question with this ID. Null takes the answer away. */
  ask(questionId: string | null): void {
    this.handle()?.ask(questionId)
  }

  /** The question that has an answer or is being answered. */
  getQuestion(): string | null {
    return this.handle()?.getQuestion() ?? null
  }
}

/**
 * A button that finds all places with the same structure. People select a few
 * nodes, choose what has to be equal, and go through the places. They can also
 * search for shapes such as triangles. Put it inside `graphspotlight-graph`. Works
 * with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-pattern-finder',
  standalone: true,
  template: '<div #element></div>',
  styles: [LIST_STYLES],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export class GraphPatternFinderComponent {
  /** `static` leaves it where you put it, for example in a panel. */
  readonly position = input<GraphPanelPosition | 'static'>('top-left')
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<Engine | null>()
  /** `findPatternInSlices` of `@graphspotlight/analytics`. */
  readonly find = input.required<PatternOptions['find']>()
  /**
   * Shapes that people can search for, for example `createTriangleSearch()` of
   * `@graphspotlight/analytics`.
   */
  readonly shapes = input<PatternOptions['shapes']>()
  /** What can have to be equal. Defaults to the fields in your data. */
  readonly fields = input<PatternOptions['fields']>()
  /**
   * IDs of the fields that have to be equal at first. Defaults to the kind of the
   * nodes and edges.
   */
  readonly defaultFields = input<readonly string[]>()
  /** Most places to find. Defaults to 1000. */
  readonly maxMatches = input<number>()
  /** Moves the camera to places outside of the view. */
  readonly fitToView = input(true)
  /**
   * A press on a node of a place opens the closed groups around it. Otherwise it
   * leads to the closed group.
   */
  readonly openGroups = input(false)
  /** Shows the panel from the start. */
  readonly defaultOpen = input(false)
  /** Translate the texts. */
  readonly labels = input<GraphPatternFinderTexts>()
  /** What the panel shows after each change, or null without a search. */
  readonly matchChange = output<GraphPatternFinderChange | null>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly run = inZone()
  private readonly handle = useControl<
    PatternOptions,
    GraphPatternFinderHandle
  >(
    this.engine,
    () => ({
      find: this.find(),
      shapes: this.shapes(),
      fields: this.fields(),
      defaultFields: this.defaultFields(),
      maxMatches: this.maxMatches(),
      fitToView: this.fitToView(),
      openGroups: this.openGroups(),
      defaultOpen: this.defaultOpen(),
      labels: this.labels(),
      onMatchChange: (change) => this.run(() => this.matchChange.emit(change))
    }),
    (engine, options) =>
      attachGraphPatternFinder(this.element().nativeElement, engine, options)
  )

  constructor() {
    stackHost(this.position)
  }

  /** Opens the panel, and searches when there is something to search for. */
  open(target?: GraphPatternFinderTarget): void {
    this.handle()?.open(target)
  }

  close(): void {
    this.handle()?.close()
  }
}
