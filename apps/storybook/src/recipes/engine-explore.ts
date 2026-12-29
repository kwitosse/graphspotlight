import {
  attachGraphContextMenu,
  attachGraphDetails,
  attachGraphFilter,
  attachGraphNeighborhood,
  attachGraphSearch,
  createGraphEngine,
  startInitialLayout,
  type GraphContextMenuHandle,
  type GraphContextMenuOptions,
  type GraphContextMenuTexts,
  type GraphDetailsHandle,
  type GraphDetailsOptions,
  type GraphDetailsPosition,
  type GraphFilterHandle,
  type GraphFilterOptions,
  type GraphFilterValue,
  type GraphItem,
  type GraphItemControlOptions,
  type GraphItemSelection,
  type GraphMenuEntries,
  type GraphMenuEntry,
  type GraphMenuRender,
  type GraphNeighborhoodDirection,
  type GraphNeighborhoodHandle,
  type GraphNeighborhoodOptions,
  type GraphSearchControlOptions,
  type GraphSearchHandle
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Stop {
  stops: number
}
interface Track {
  line: string
}

// An invented tram network. The edges carry the name of the line.
const stops = ['Harbor', 'Market', 'Museum', 'Station', 'Park', 'Airport']
const lines: Record<string, string[]> = {
  'Line 1': ['Harbor', 'Market', 'Station', 'Airport'],
  'Line 2': ['Museum', 'Market', 'Park']
}

/** The controls behind the React components, for an app without React. */
export function mountTrams(
  surface: HTMLElement,
  elements: {
    search: HTMLElement
    filter: HTMLElement
    details: HTMLElement
  },
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer<Stop, Track>()
  const engine = createGraphEngine<Stop, Track>({
    graph: {
      nodes: stops.map((id) => ({
        id,
        label: id,
        data: {
          stops: Object.values(lines).filter((line) => line.includes(id)).length
        }
      })),
      edges: Object.entries(lines).flatMap(([line, names]) =>
        names.slice(1).map((target, index) => ({
          id: `${line}-${target}`,
          source: names[index]!,
          target,
          data: { line }
        }))
      )
    },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    })
  })
  engine.mount(surface)
  startInitialLayout(engine)
  const input = attachGraphInput(surface, engine, renderer)

  // Your app can hear about each selection and move of the camera.
  const reports: GraphItemControlOptions = {
    onSelectionChange(selection: GraphItemSelection) {
      const { selectedNodeIds, selectedEdgeIds } = selection
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds,
        selectedEdgeIds
      })
    },
    onViewportChange: ({ zoom }) => {
      surface.dataset.zoom = zoom.toFixed(1)
    }
  }
  const search: GraphSearchControlOptions<Stop, Track> = {
    ...reports,
    onResult: (item) => report(`Found ${describe(item)}`)
  }
  const lineOf = (line?: string): GraphFilterValue => line
  const filter: GraphFilterOptions<Stop, Track> = {
    facets: [{ label: 'Line', edgeValue: ({ data }) => lineOf(data?.line) }],
    defaultOpen: false,
    onError: (error) => report(String(error))
  }
  const position: GraphDetailsPosition = 'top-right'
  const details: GraphDetailsOptions<Stop, Track> = {
    ...reports,
    position,
    fields: true,
    connections: true
  }
  const menu: GraphContextMenuOptions<Stop, Track> = {
    items: (target): GraphMenuEntries =>
      target.type === 'canvas'
        ? []
        : [
            {
              label: 'Travel from here',
              disabled: target.type === 'edge',
              onSelect: () => report(`From ${describe(target)}`)
            },
            // The timetable comes from a server.
            { label: 'Next trams', items: () => nextTrams(describe(target)) }
          ],
    content(target) {
      if (target.type !== 'node') return null
      const text = document.createElement('p')
      text.style.margin = '0'
      text.textContent = `${target.node.data!.stops} lines stop here`
      return text
    },
    onOpenChange: (target) =>
      (surface.dataset.menu = target === null ? 'closed' : target.type),
    onError: (error) => report(`No timetable: ${String(error)}`)
  }
  const nextTrams = async (
    stop: string
  ): Promise<readonly GraphMenuEntry[]> => {
    await new Promise((resolve) => setTimeout(resolve, 200))
    if (stop.includes('Airport')) throw new Error('closed at night')
    return ['12:04', '12:19'].map((time) => ({
      label: time,
      icon: drawClock,
      onSelect: () => report(`${time} from ${stop}`)
    }))
  }

  const searchField: GraphSearchHandle<Stop, Track> = attachGraphSearch(
    elements.search,
    engine,
    search
  )
  const lineFilter: GraphFilterHandle<Stop, Track> = attachGraphFilter(
    elements.filter,
    engine,
    filter
  )
  const panel: GraphDetailsHandle<Stop, Track> = attachGraphDetails(
    elements.details,
    engine,
    details
  )
  const contextMenu: GraphContextMenuHandle<Stop, Track> =
    attachGraphContextMenu(engine, menu)

  const direction: GraphNeighborhoodDirection = 'both'
  const whole: GraphNeighborhoodOptions = {
    nodeId: null,
    steps: 1,
    direction,
    others: 'hide',
    fitToView: true,
    onViewportChange: reports.onViewportChange,
    onError: (error) => report(String(error))
  }
  const neighborhood: GraphNeighborhoodHandle = attachGraphNeighborhood(
    engine,
    whole
  )
  let isNear = false

  return {
    toggleNear() {
      isNear = !isNear
      neighborhood.update({ ...whole, nodeId: isNear ? 'Airport' : null })
    },
    find: () => searchField.focus(),
    showMenu: (button: HTMLElement) =>
      contextMenu.open({ type: 'node', id: 'Market' }, button),
    toggleLine() {
      const isHidden = lineFilter.getHidden().Line !== undefined
      lineFilter.setHidden(isHidden ? {} : { Line: ['Line 2'] })
    },
    translate() {
      searchField.update({ ...search, labels: { search: 'Suchen' } })
      lineFilter.update({ ...filter, labels: { filter: 'Filtern' } })
      panel.update({ ...details, labels: { connections: 'Verbindungen' } })
      contextMenu.close()
      const labels: GraphContextMenuTexts = {
        canvas: 'Netz',
        back: 'Zurück',
        loading: 'Lädt …',
        failed: 'Nicht erreichbar',
        empty: 'Nichts zu wählen'
      }
      contextMenu.update({ ...menu, labels })
    },
    destroy() {
      // Each part can also be removed on its own.
      searchField()
      lineFilter()
      panel()
      contextMenu()
      neighborhood()
      input()
      engine.destroy()
    }
  }
}

/** A sign of your own. The function it returns runs when the menu closes. */
const drawClock: GraphMenuRender = (element) => {
  element.textContent = '◷'
  return () => element.replaceChildren()
}

function describe(item: GraphItem<Stop, Track>): string {
  if (item.type === 'node') return `${item.type} ${item.node.label}`
  return `${item.type} from ${item.source?.label} to ${item.target?.label}`
}
