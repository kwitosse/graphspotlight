import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountSiteMap } from './recipes/collapse-layers'
import layersSource from './recipes/collapse-layers?raw'
import { OrgChart } from './recipes/collapsible-tree'
import treeSource from './recipes/collapsible-tree?raw'
import { BillOfMaterials, StoreFloors } from './recipes/controlled-tree'
import controlledSource from './recipes/controlled-tree?raw'
import { CityMap } from './recipes/custom-controls'
import customSource from './recipes/custom-controls?raw'
import { ProjectTeam } from './recipes/custom-timeline'
import customTimelineSource from './recipes/custom-timeline?raw'
import { mountNetwork } from './recipes/engine-legend'
import engineLegendSource from './recipes/engine-legend?raw'
import { GardenNeighbors, GardenSidebar } from './recipes/custom-explore'
import customExploreSource from './recipes/custom-explore?raw'
import { mountTrams } from './recipes/engine-explore'
import engineExploreSource from './recipes/engine-explore?raw'
import { mountUpgrade } from './recipes/engine-timeline'
import engineTimelineSource from './recipes/engine-timeline?raw'
import { FloorPlan } from './recipes/move-without-dragging'
import moveSource from './recipes/move-without-dragging?raw'
import { ServiceMapWithControls } from './recipes/graph-controls'
import controlsSource from './recipes/graph-controls?raw'
import { LargeTransfers, Transfers } from './recipes/filter-range'
import filterRangeSource from './recipes/filter-range?raw'
import { NetworkWithoutCameras, OfficeNetwork } from './recipes/hide-nodes'
import hideNodesSource from './recipes/hide-nodes?raw'
import {
  SharedStreetsAndPhones,
  StreetsInsideMembers
} from './recipes/shared-values'
import sharedValuesSource from './recipes/shared-values?raw'
import { mountDishes } from './recipes/engine-shared-values'
import engineSharedValuesSource from './recipes/engine-shared-values?raw'
import { PaperMap, PaperMapInGerman } from './recipes/style-picker'
import stylePickerSource from './recipes/style-picker?raw'
import { CompanyInGerman, CompanyInGroups } from './recipes/group-picker'
import groupPickerSource from './recipes/group-picker?raw'
import { MergedPayments, PaymentsInGerman } from './recipes/merged-edges'
import mergedEdgesSource from './recipes/merged-edges?raw'
import { mountCalls } from './recipes/engine-merged-edges'
import engineMergedEdgesSource from './recipes/engine-merged-edges?raw'
import { mountGarden } from './recipes/engine-group-picker'
import engineGroupPickerSource from './recipes/engine-group-picker?raw'
import { mountLakes } from './recipes/engine-narrow-down'
import engineNarrowDownSource from './recipes/engine-narrow-down?raw'
import { MoveChecklist } from './recipes/context-menu'
import contextMenuSource from './recipes/context-menu?raw'
import { PartyStage, StreetParty } from './recipes/graph-toolbar'
import toolbarSource from './recipes/graph-toolbar?raw'
import { mountTram } from './recipes/engine-toolbar'
import engineToolbarSource from './recipes/engine-toolbar?raw'
import { ExploreServices } from './recipes/graph-explore'
import exploreSource from './recipes/graph-explore?raw'
import { mountNumbers } from './recipes/engine-expand'
import engineExpandSource from './recipes/engine-expand?raw'
import { AuthorsInGerman, PapersAndAuthors } from './recipes/graph-expand'
import graphExpandSource from './recipes/graph-expand?raw'
import { CallPaths, CallPathsInGerman } from './recipes/find-path'
import findPathSource from './recipes/find-path?raw'
import {
  AnimalTree,
  AnimalTreeInGerman,
  AnimalTreeWithToolbar
} from './recipes/exploration-history'
import historySource from './recipes/exploration-history?raw'
import { RiverInWords, RiverWithCaption } from './recipes/describe-graph'
import describeSource from './recipes/describe-graph?raw'
import { mountTrails } from './recipes/engine-paths-and-history'
import enginePathsSource from './recipes/engine-paths-and-history?raw'
import { mountWorkshop } from './recipes/engine-event-timeline'
import engineEventsSource from './recipes/engine-event-timeline?raw'
import { TransfersByBank, TransfersOverTime } from './recipes/event-timeline'
import eventsSource from './recipes/event-timeline?raw'
import { DeliveriesInGerman, SuppliersWithTable } from './recipes/graph-table'
import tableSource from './recipes/graph-table?raw'
import { mountProject } from './recipes/engine-changes'
import engineChangesSource from './recipes/engine-changes?raw'
import { SpringRelease, SpringReleaseInGerman } from './recipes/graph-changes'
import changesSource from './recipes/graph-changes?raw'
import { mountBicycle } from './recipes/engine-notes'
import engineNotesSource from './recipes/engine-notes?raw'
import { ConcertPlan, ConcertPlanInGerman } from './recipes/graph-notes'
import { NewspaperInGerman, NewspaperLayouts } from './recipes/layout-picker'
import layoutPickerSource from './recipes/layout-picker?raw'
import { mountBuses } from './recipes/engine-layout-picker'
import engineLayoutPickerSource from './recipes/engine-layout-picker?raw'
import { BakeryViews, BakeryViewsInGerman } from './recipes/saved-views'
import savedViewsSource from './recipes/saved-views?raw'
import { mountHarbor } from './recipes/engine-saved-views'
import engineSavedViewsSource from './recipes/engine-saved-views?raw'
import notesSource from './recipes/graph-notes?raw'
import { mountOrchestra } from './recipes/engine-table'
import engineTableSource from './recipes/engine-table?raw'
import {
  AskAboutCompany,
  AskInGerman,
  AskOnPhone
} from './recipes/graph-analysis'
import analysisSource from './recipes/graph-analysis?raw'
import { mountWaterNetwork } from './recipes/engine-analysis'
import engineAnalysisSource from './recipes/engine-analysis?raw'
import {
  FindInGerman,
  FindOnPhone,
  MoneyShapes,
  SharedDetails
} from './recipes/graph-pattern'
import patternSource from './recipes/graph-pattern?raw'
import { mountParts } from './recipes/engine-pattern'
import enginePatternSource from './recipes/engine-pattern?raw'
import { DataLineage } from './recipes/graph-neighborhood'
import neighborhoodSource from './recipes/graph-neighborhood?raw'
import { Allotment, Bakery, PinnedCards } from './recipes/graph-pins'
import pinsSource from './recipes/graph-pins?raw'
import { BakeryMorning } from './recipes/growing-cards'
import growingCardsSource from './recipes/growing-cards?raw'
import { WebShop } from './recipes/automatic-look'
import automaticLookSource from './recipes/automatic-look?raw'
import { ParcelNetwork } from './recipes/graph-overview'
import graphOverviewSource from './recipes/graph-overview?raw'
import { mountHandbook } from './recipes/engine-overview'
import engineOverviewSource from './recipes/engine-overview?raw'
import { mountWalk } from './recipes/engine-pins'
import enginePinsSource from './recipes/engine-pins?raw'
import { ShortFilm } from './recipes/graph-reroute'
import rerouteSource from './recipes/graph-reroute?raw'
import { Orchestra } from './recipes/outside-names'
import outsideSource from './recipes/outside-names?raw'
import { Roastery, RoasteryTour } from './recipes/graph-popover'
import popoverSource from './recipes/graph-popover?raw'
import { LargeNetwork, OwnIndicator, SlowLayout } from './recipes/graph-loading'
import loadingSource from './recipes/graph-loading?raw'
import { Arrowheads as ArrowheadDiagrams } from './recipes/arrowheads'
import arrowheadsSource from './recipes/arrowheads?raw'
import { RepairProcess } from './recipes/edge-content'
import edgeContentSource from './recipes/edge-content?raw'
import { Journeys } from './recipes/edge-line'
import edgeLineSource from './recipes/edge-line?raw'
import { mountPipes } from './recipes/engine-edge-content'
import engineEdgeContentSource from './recipes/engine-edge-content?raw'
import { mountStations } from './recipes/engine-popover'
import enginePopoverSource from './recipes/engine-popover?raw'
import { GroupedServices } from './recipes/graph-groups'
import groupsSource from './recipes/graph-groups?raw'
import { GrowingShop } from './recipes/growing-group'
import growingSource from './recipes/growing-group?raw'
import { TeamProcess } from './recipes/layered-groups'
import layeredSource from './recipes/layered-groups?raw'
import { OutsideLegend, ServiceLegend } from './recipes/graph-legend'
import legendSource from './recipes/graph-legend?raw'
import { EuropeanUnion } from './recipes/graph-timeline'
import timelineSource from './recipes/graph-timeline?raw'
import { mountShifts } from './recipes/engine-span'
import engineSpanSource from './recipes/engine-span?raw'
import { PhoneCalls } from './recipes/timeline-span'
import spanSource from './recipes/timeline-span?raw'
import { LiveMessages } from './recipes/live-timeline'
import liveSource from './recipes/live-timeline?raw'

export default {
  title: 'Getting started/React building blocks',
  id: 'react-building-blocks'
}

export const ControlsAndMinimap = {
  name: 'Add zoom buttons and a minimap',
  render: () => (
    <Chrome>
      <h1>Add zoom buttons and a minimap</h1>
      <p>
        Put the parts you need inside <code>Graph</code>. Drag in the overview
        to move through the graph.
      </p>
      <ServiceMapWithControls />
      <Source source={controlsSource} />
    </Chrome>
  )
}

export const Explore = {
  name: 'Search, filter and inspect',
  render: () => (
    <Chrome>
      <h1>Search, filter and inspect</h1>
      <p>
        Type a name and press Enter to go there. Switch a team off with the
        filter. Select a service to read its details, and right-click it or
        press it for a while to open its menu. The shop is invented.
      </p>
      <ExploreServices />
      <Source source={exploreSource} />
    </Chrome>
  )
}

export const ContextMenu = {
  name: 'Build a rich context menu',
  render: () => (
    <Chrome>
      <h1>Build a rich context menu</h1>
      <p>
        Right-click a task, press it for a while, or select it and use the
        button. The colors are content of the app. The names under “Assign to”
        load when the submenu opens. While the graph has the focus, the
        shortcuts also work without the menu. The move is invented.
      </p>
      <MoveChecklist />
      <Source source={contextMenuSource} />
    </Chrome>
  )
}

export const Toolbar = {
  name: 'Show a toolbar at the selection',
  render: () => (
    <Chrome>
      <h1>Show a toolbar at the selection</h1>
      <p>
        Select a helper or a line between two of them. Shift and a click, or
        Shift and a drag on the background, add more helpers. The buttons act on
        all of them. Alt+F10 leads from the graph to the buttons, and Escape
        leads back. All helpers are invented.
      </p>
      <StreetParty />
      <h2>At items that nobody has selected</h2>
      <p>
        In German, with the toolbar below two nodes, until someone presses it.
      </p>
      <PartyStage />
      <Source source={toolbarSource} />
    </Chrome>
  )
}

export const ToolbarWithoutReact = {
  name: 'Toolbar without React',
  render: function ToolbarWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const tram = useRef<ReturnType<typeof mountTram>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountTram(surface.current!, setState)
      tram.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Toolbar without React</h1>
        <p>
          Select a tram stop, or several with Shift and a drag, and hide them
          with the button beside them.
        </p>
        <div
          ref={surface}
          role="group"
          aria-label="Tram stops"
          tabIndex={0}
          style={{ position: 'relative', height: 400 }}
        />
        <button type="button" onClick={() => tram.current?.moveBelow()}>
          Show it below
        </button>{' '}
        <output aria-label="Tram state">{state}</output>
        <Source source={engineToolbarSource} />
      </Chrome>
    )
  }
}

export const FilterRange = {
  name: 'Filter by amount or date',
  render: () => (
    <Chrome>
      <h1>Filter by amount or date</h1>
      <p>
        Move the handles to keep the transfers between two values. The bars show
        how many there are. All accounts and transfers are invented.
      </p>
      <Transfers />
      <h2>Start with a range</h2>
      <p>
        In German, with the transfers above 500. The app gets each new range.
      </p>
      <LargeTransfers />
      <Source source={filterRangeSource} />
    </Chrome>
  )
}

export const HideNodes = {
  name: 'Hide nodes or show only a selection',
  render: () => (
    <Chrome>
      <h1>Hide nodes or show only a selection</h1>
      <p>
        Right-click a device, or press it for a while, to hide it or to see
        nothing else. Hold Shift to select several. The note at the bottom
        undoes each step. The network is invented.
      </p>
      <OfficeNetwork />
      <h2>Start with hidden nodes</h2>
      <p>In German, without the cameras. The app stores what is hidden.</p>
      <NetworkWithoutCameras />
      <Source source={hideNodesSource} />
    </Chrome>
  )
}

export const SharedValues = {
  name: 'Show shared values as nodes',
  render: () => (
    <Chrome>
      <h1>Show shared values as nodes</h1>
      <p>
        Who lives at the same address or uses the same phone number? Turn these
        values into nodes, then hide them again and connect the members
        directly. The club is invented.
      </p>
      <SharedStreetsAndPhones />
      <h2>Merge nodes into their neighbors</h2>
      <p>
        Here the streets arrive as nodes and go into the members. The data
        itself stays as it is.
      </p>
      <StreetsInsideMembers />
      <Source source={sharedValuesSource} />
    </Chrome>
  )
}

export const SharedValuesWithoutReact = {
  name: 'Show shared values without React',
  render: function SharedValuesWithoutReact() {
    const host = useRef<HTMLDivElement>(null)
    const dishes = useRef<ReturnType<typeof mountDishes>>()
    const [shown, setShown] = useState('')
    const read = () =>
      setShown(
        `${dishes.current!.names()}. Connections: ${dishes.current!.connections()}`
      )
    useEffect(() => {
      const mounted = mountDishes(host.current!)
      dishes.current = mounted
      read()
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Show shared values without React</h1>
        <p>
          Which of these invented dishes need the same ingredients? What only
          one dish needs stays out.
        </p>
        <div
          ref={host}
          role="group"
          aria-label="Dishes"
          style={{ position: 'relative', height: 400 }}
        />
        {(
          [
            ['Show ingredients', 'showIngredients'],
            ['Select tomato', 'selectTomato'],
            ['Connect dishes directly', 'connectDishes'],
            ['Merge ingredients', 'merge'],
            ['Only dishes', 'showDishes']
          ] as const
        ).map(([label, action]) => (
          <button
            key={action}
            type="button"
            style={{ marginRight: 8 }}
            onClick={() => {
              dishes.current![action]()
              read()
            }}
          >
            {label}
          </button>
        ))}
        <p role="status">{shown}</p>
        <Source source={engineSharedValuesSource} />
      </Chrome>
    )
  }
}

export const StylePicker = {
  name: 'Color and size by data',
  render: () => (
    <Chrome>
      <h1>Color and size by data</h1>
      <p>
        Choose what the colors and sizes show. Each choice brings its legend.
        Point at an entry to find its papers, or click it to hide them. The
        papers are invented.
      </p>
      <PaperMap />
      <h2>Your own colors and texts</h2>
      <p>In German, with other colors. The app gets each choice.</p>
      <PaperMapInGerman />
      <Source source={stylePickerSource} />
    </Chrome>
  )
}

export const GroupPicker = {
  name: 'Group by data or selection',
  render: () => (
    <Chrome>
      <h1>Group by data or selection</h1>
      <p>
        Choose a field, then a second one inside of it. Or hold Shift, draw a
        frame around some people and open the menu with a right click. The
        arrows at the top take every step back. The people are invented.
      </p>
      <CompanyInGroups />
      <h2>Your own texts, next to the graph</h2>
      <p>In German. The browser remembers what you choose.</p>
      <CompanyInGerman />
      <Source source={groupPickerSource} />
    </Chrome>
  )
}

export const GroupPickerWithoutReact = {
  name: 'Group by data without React',
  render: function GroupPickerWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const picker = useRef<HTMLDivElement>(null)
    const garden = useRef<ReturnType<typeof mountGarden>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountGarden(surface.current!, picker.current!, setState)
      garden.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Group by data without React</h1>
        <p>
          Give the engine an empty element. The control draws the boxes and
          arranges the graph itself.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <div
            ref={surface}
            role="group"
            aria-label="Garden"
            tabIndex={0}
            style={{
              position: 'relative',
              flex: '1 1 320px',
              minWidth: 0,
              height: 460
            }}
          />
          <div>
            <div ref={picker} />
          </div>
        </div>
        <button type="button" onClick={() => garden.current?.pizza()}>
          What a pizza needs
        </button>{' '}
        <button type="button" onClick={() => garden.current?.save()}>
          Save the view
        </button>{' '}
        <button type="button" onClick={() => garden.current?.restore()}>
          Back to the saved view
        </button>{' '}
        <button type="button" onClick={() => garden.current?.translate()}>
          Translate
        </button>{' '}
        <output aria-label="Last change">{state}</output>
        <Source source={engineGroupPickerSource} />
      </Chrome>
    )
  }
}

export const MergedEdges = {
  name: 'Many edges as one line',
  render: () => (
    <Chrome>
      <h1>Many edges as one line</h1>
      <p>
        145 payments between eight accounts. A double click on a line shows each
        of them, and a click lists them. A right click also selects everything
        of the same kind or country. The accounts are invented.
      </p>
      <MergedPayments />
      <h2>Your own texts, opened from outside</h2>
      <p>In German.</p>
      <PaymentsInGerman />
      <Source source={mergedEdgesSource} />
    </Chrome>
  )
}

export const MergedEdgesWithoutReact = {
  name: 'Many edges as one line without React',
  render: function MergedEdgesWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const calls = useRef<ReturnType<typeof mountCalls>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountCalls(surface.current!, setState)
      calls.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Many edges as one line without React</h1>
        <p>
          The engine keeps every edge. The control only changes what the graph
          shows.
        </p>
        <div
          ref={surface}
          role="group"
          aria-label="Calls"
          tabIndex={0}
          style={{ position: 'relative', height: 460 }}
        />
        <button onClick={() => calls.current?.openCart()}>
          Show the calls to the cart
        </button>{' '}
        <button onClick={() => calls.current?.close()}>Merge them again</button>{' '}
        <button onClick={() => calls.current?.byResult()}>
          Separate failed calls
        </button>{' '}
        <button onClick={() => calls.current?.quiet()}>
          Only lines for ten calls or more
        </button>{' '}
        <output aria-label="Last change">{state}</output>
        <Source source={engineMergedEdgesSource} />
      </Chrome>
    )
  }
}

export const NarrowDownWithoutReact = {
  name: 'Filter, hide and color without React',
  render: function NarrowDownWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const filter = useRef<HTMLDivElement>(null)
    const note = useRef<HTMLDivElement>(null)
    const picker = useRef<HTMLDivElement>(null)
    const lakes = useRef<ReturnType<typeof mountLakes>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountLakes(
        surface.current!,
        {
          filter: filter.current!,
          note: note.current!,
          picker: picker.current!
        },
        setState
      )
      lakes.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Filter, hide and color without React</h1>
        <p>Give the engine an empty element for each part.</p>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            margin: '12px 0'
          }}
        >
          <div ref={filter} />
          <div ref={note} />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <div
            ref={surface}
            role="group"
            aria-label="Lakes"
            tabIndex={0}
            style={{
              position: 'relative',
              flex: '1 1 320px',
              minWidth: 0,
              height: 360
            }}
          />
          <div>
            <div ref={picker} />
          </div>
        </div>
        <button type="button" onClick={() => lakes.current?.toggleSmall()}>
          Shallow lakes only, or all
        </button>{' '}
        <button type="button" onClick={() => lakes.current?.onlySouth()}>
          Only the south
        </button>{' '}
        <button type="button" onClick={() => lakes.current?.hideDeep()}>
          Without Deep Lake
        </button>{' '}
        <button type="button" onClick={() => lakes.current?.undo()}>
          Undo the last step
        </button>{' '}
        <button type="button" onClick={() => lakes.current?.showAll()}>
          Every lake
        </button>{' '}
        <button type="button" onClick={() => lakes.current?.save()}>
          Save the view
        </button>{' '}
        <button type="button" onClick={() => lakes.current?.restore()}>
          Back to the saved view
        </button>{' '}
        <button type="button" onClick={() => lakes.current?.toggleColor()}>
          Color by country or depth
        </button>{' '}
        <button type="button" onClick={() => lakes.current?.translate()}>
          Translate
        </button>{' '}
        <output aria-label="Last change">{state}</output>
        <Source source={engineNarrowDownSource} />
      </Chrome>
    )
  }
}

export const Neighborhood = {
  name: 'Focus on the neighborhood of a node',
  render: () => (
    <Chrome>
      <h1>Focus on the neighborhood of a node</h1>
      <p>
        Click a table or report to see where its data comes from and who uses
        it. Set how many steps to follow, and in which direction. The data is
        invented.
      </p>
      <DataLineage />
      <Source source={neighborhoodSource} />
    </Chrome>
  )
}

export const OpenNeighbors = {
  name: 'Open the neighbors of a node',
  render: () => (
    <Chrome>
      <h1>Open the neighbors of a node</h1>
      <p>
        Point at a node and press the button on it, or double-click it. Its
        neighbors load and appear beside it. Ada has 64 papers, so they come in
        parts. Everything else keeps its place. The people and papers are
        invented.
      </p>
      <PapersAndAuthors />
      <h2>In German, with one node open from the start</h2>
      <AuthorsInGerman />
      <Source source={graphExpandSource} />
    </Chrome>
  )
}

export const OpenNeighborsWithoutReact = {
  name: 'Open neighbors without React',
  render: function OpenNeighborsWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const numbers = useRef<ReturnType<typeof mountNumbers> | null>(null)
    useEffect(() => {
      const mounted = mountNumbers(surface.current!)
      numbers.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Open neighbors without React</h1>
        <p>Each number leads to two more. Open as many as you like.</p>
        <div
          ref={surface}
          role="group"
          aria-label="Numbers"
          tabIndex={0}
          style={{ position: 'relative', width: '100%', height: 420 }}
        />
        <button type="button" onClick={() => numbers.current?.openFirst()}>
          Open the first number
        </button>{' '}
        <button type="button" onClick={() => numbers.current?.closeAll()}>
          Close all numbers
        </button>{' '}
        <button type="button" onClick={() => numbers.current?.hideButtons()}>
          Only with a double click
        </button>
        <Source source={engineExpandSource} />
      </Chrome>
    )
  }
}

export const FindPath = {
  name: 'Find the path between two nodes',
  render: () => (
    <Chrome>
      <h1>Find the path between two nodes</h1>
      <p>
        Press Find path, then click two services or type their names. Payments
        is inside a closed group, and the path still leads there. The services
        and times are invented.
      </p>
      <CallPaths />
      <h2>In German, with both ends from the app</h2>
      <p>The printer has no connection, and the panel says so.</p>
      <CallPathsInGerman />
      <Source source={findPathSource} />
    </Chrome>
  )
}

export const Changes = {
  name: 'Show what changed between two versions',
  render: () => (
    <Chrome>
      <h1>Show what changed between two versions</h1>
      <p>
        New services have a plus, removed ones a minus and changed ones a ≠. Go
        from change to change with the arrows, or choose Before to see the graph
        as it was. The services are invented.
      </p>
      <SpringRelease />
      <h2>In German, starting with the earlier version</h2>
      <p>
        Here the date counts too, so every service has changed. While both
        versions show, everything unchanged is hidden.
      </p>
      <SpringReleaseInGerman />
      <Source source={changesSource} />
    </Chrome>
  )
}

export const ChangesWithoutReact = {
  name: 'Changes without React',
  render: function ChangesWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const panel = useRef<HTMLDivElement>(null)
    const project = useRef<ReturnType<typeof mountProject>>()
    const [state, setState] = useState('Nothing to compare')
    useEffect(() => {
      const mounted = mountProject(surface.current!, panel.current!, setState)
      project.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Changes without React</h1>
        <p>
          Keep a snapshot of the graph, and pass it as the earlier version. The
          list can stand next to the graph.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <div
            ref={surface}
            role="group"
            aria-label="Project"
            tabIndex={0}
            style={{ position: 'relative', flex: '1 1 320px', height: 420 }}
          />
          <div style={{ flex: '0 1 288px' }}>
            <div ref={panel} />
          </div>
        </div>
        <button type="button" onClick={() => project.current?.change()}>
          Change the project
        </button>{' '}
        <button type="button" onClick={() => project.current?.next()}>
          Go forward
        </button>{' '}
        <button type="button" onClick={() => project.current?.previous()}>
          Go back
        </button>{' '}
        <button type="button" onClick={() => project.current?.show('before')}>
          Show how it was
        </button>{' '}
        <output aria-label="State">{state}</output>
        <Source source={engineChangesSource} />
      </Chrome>
    )
  }
}

export const Notes = {
  name: 'Keep track of many notes',
  render: () => (
    <Chrome>
      <h1>Keep track of many notes</h1>
      <p>
        Every note has a number, a type and a state. Press one in the graph to
        shrink it to its number, and drag it to move it. The list goes to a
        note, filters and sorts them, and marks them as done. Select a node and
        choose Add note to write one. The concert is invented.
      </p>
      <ConcertPlan />
      <h2>In German, only to read</h2>
      <p>The list stands next to the graph and starts with open notes.</p>
      <ConcertPlanInGerman />
      <Source source={notesSource} />
    </Chrome>
  )
}

export const NotesWithoutReact = {
  name: 'Notes without React',
  render: function NotesWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const panel = useRef<HTMLDivElement>(null)
    const bicycle = useRef<ReturnType<typeof mountBicycle>>()
    const [state, setState] = useState('0 of 1 done')
    useEffect(() => {
      const mounted = mountBicycle(surface.current!, panel.current!, setState)
      bicycle.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Notes without React</h1>
        <p>
          Drawings and notes share one registry and one layer. A drawing with a
          text is in the list as well.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <div
            ref={surface}
            role="group"
            aria-label="Bicycle"
            tabIndex={0}
            style={{ position: 'relative', flex: '1 1 320px', height: 420 }}
          />
          <div style={{ flex: '0 1 288px' }}>
            <div ref={panel} />
          </div>
        </div>
        <button type="button" onClick={() => bicycle.current?.show()}>
          Show the brakes
        </button>{' '}
        <button type="button" onClick={() => bicycle.current?.addToChain()}>
          Write about the chain
        </button>{' '}
        <button type="button" onClick={() => bicycle.current?.draw()}>
          Draw an ellipse
        </button>{' '}
        <button type="button" onClick={() => bicycle.current?.readOnly()}>
          Only read from now on
        </button>{' '}
        <output aria-label="State">{state}</output>
        <Source source={engineNotesSource} />
      </Chrome>
    )
  }
}

export const LayoutPicker = {
  name: 'Let people choose the layout',
  render: () => (
    <Chrome>
      <h1>Let people choose the layout</h1>
      <p>
        Choose a layout and watch the nodes move to their new places. Rings
        start at the node that you selected. Original brings back how the graph
        looked before, with everything that you moved. The page remembers your
        choice. The newspaper is invented.
      </p>
      <NewspaperLayouts />
      <h2>In German, next to the graph</h2>
      <p>This list has a layout of its own, sorted by name.</p>
      <NewspaperInGerman />
      <Source source={layoutPickerSource} />
    </Chrome>
  )
}

export const LayoutPickerWithoutReact = {
  name: 'Choose the layout without React',
  render: function LayoutPickerWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const panel = useRef<HTMLDivElement>(null)
    const buses = useRef<ReturnType<typeof mountBuses>>()
    const [state, setState] = useState('original')
    useEffect(() => {
      const mounted = mountBuses(surface.current!, panel.current!, setState)
      buses.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Choose the layout without React</h1>
        <p>One line of this bus network is a ring. Circle makes it visible.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <div
            ref={surface}
            role="group"
            aria-label="Bus network"
            tabIndex={0}
            style={{ position: 'relative', flex: '1 1 320px', height: 420 }}
          />
          <div style={{ flex: '0 1 256px' }}>
            <div ref={panel} />
          </div>
        </div>
        <button type="button" onClick={() => void buses.current?.showRing()}>
          Show the ring
        </button>{' '}
        <button type="button" onClick={() => buses.current?.offerLess()}>
          Offer less
        </button>{' '}
        <output aria-label="State">{state}</output>
        <Source source={engineLayoutPickerSource} />
      </Chrome>
    )
  }
}

export const SavedViews = {
  name: 'Save views and open them again',
  render: () => (
    <Chrome>
      <h1>Save views and open them again</h1>
      <p>
        Close a room, switch a kind off, drag nodes and zoom in. Then choose
        Save view and give it a name. A press on the name brings all of this
        back, and Go back leads to where you were. This page keeps the views in
        your browser. The bakery is invented.
      </p>
      <BakeryViews />
      <h2>In German, next to the graph</h2>
      <p>These views leave nodes where they are.</p>
      <BakeryViewsInGerman />
      <Source source={savedViewsSource} />
    </Chrome>
  )
}

export const SavedViewsWithoutReact = {
  name: 'Saved views without React',
  render: function SavedViewsWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const panel = useRef<HTMLDivElement>(null)
    const harbor = useRef<ReturnType<typeof mountHarbor>>()
    const [state, setState] = useState('0 views')
    useEffect(() => {
      const mounted = mountHarbor(surface.current!, panel.current!, setState)
      harbor.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Saved views without React</h1>
        <p>
          Save a few views, then publish them. Visitors can open them, but not
          change them.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <div
            ref={surface}
            role="group"
            aria-label="Harbor"
            tabIndex={0}
            style={{ position: 'relative', flex: '1 1 320px', height: 420 }}
          />
          <div style={{ flex: '0 1 256px' }}>
            <div ref={panel} />
          </div>
        </div>
        <button type="button" onClick={() => harbor.current?.addExample()}>
          Add an example
        </button>{' '}
        <button type="button" onClick={() => harbor.current?.publish()}>
          Publish
        </button>{' '}
        <button type="button" onClick={() => harbor.current?.openLast()}>
          Open the last view
        </button>{' '}
        <button type="button" onClick={() => harbor.current?.editAgain()}>
          Edit again
        </button>{' '}
        <button type="button" onClick={() => harbor.current?.startOver()}>
          Start over
        </button>{' '}
        <output aria-label="State">{state}</output>
        <Source source={engineSavedViewsSource} />
      </Chrome>
    )
  }
}

export const Table = {
  name: 'Show a table next to the graph',
  render: () => (
    <Chrome>
      <h1>Show a table next to the graph</h1>
      <p>
        Select rows or nodes, and the other side follows. A double click on a
        row moves the graph there. The filter narrows both. The suppliers are
        invented.
      </p>
      <SuppliersWithTable />
      <h2>In German, with your own columns</h2>
      <p>
        Italy is a closed group. Its three suppliers are still in the table, and
        a double click on one of them opens the group.
      </p>
      <DeliveriesInGerman />
      <Source source={tableSource} />
    </Chrome>
  )
}

export const TableWithoutReact = {
  name: 'A table without React',
  render: function TableWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const table = useRef<HTMLDivElement>(null)
    const orchestra = useRef<ReturnType<typeof mountOrchestra>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountOrchestra(surface.current!, table.current!, setState)
      orchestra.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>A table without React</h1>
        <p>
          Give the engine an empty element. The table fills the element around
          it.
        </p>
        <div
          ref={surface}
          role="group"
          aria-label="Orchestra"
          tabIndex={0}
          style={{ position: 'relative', height: 320 }}
        />
        <div style={{ height: 320, margin: '12px 0' }}>
          <div ref={table} />
        </div>
        <button type="button" onClick={() => orchestra.current?.onlySoloists()}>
          Only soloists
        </button>{' '}
        <button type="button" onClick={() => orchestra.current?.translate()}>
          Translate
        </button>{' '}
        <output aria-label="Last change">{state}</output>
        <Source source={engineTableSource} />
      </Chrome>
    )
  }
}

export const FindPattern = {
  name: 'Find more places like this',
  render: () => (
    <Chrome>
      <h1>Find more places like this</h1>
      <p>
        Ada and Ben share an address and an account. Press{' '}
        <b>Find more like this</b> to see where else that happens, and go
        through the places. Or select other nodes first. All customers are
        invented.
      </p>
      <SharedDetails />
      <h2>Search for a shape</h2>
      <p>
        Money that goes around in a ring, or a long chain of accounts. These
        need no selection. A right click on a transfer finds others like it.
      </p>
      <MoneyShapes />
      <h2>With your own fields, in German</h2>
      <p>
        Bank E is a closed group. A place inside it leads to the group, and a
        press on one of its accounts opens it.
      </p>
      <FindInGerman />
      <h2>On a phone, in the dark</h2>
      <FindOnPhone />
      <Source source={patternSource} />
    </Chrome>
  )
}

export const FindPatternWithoutReact = {
  name: 'Find patterns without React',
  render: function FindPatternWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const button = useRef<HTMLDivElement>(null)
    const [state, setState] = useState('')
    useEffect(() => mountParts(surface.current!, button.current!, setState), [])
    return (
      <Chrome>
        <h1>Find patterns without React</h1>
        <p>
          Give the engine an empty element and a function that searches. The
          text below comes from <code>findPattern</code> alone, which needs no
          panel. Choose the leaky gaskets to see pumps that lose water.
        </p>
        <div ref={button} />
        <div
          ref={surface}
          style={{ height: 480, border: '1px solid #cfd6df' }}
        />
        <output aria-label="Found">{state}</output>
        <Source source={enginePatternSource} />
      </Chrome>
    )
  }
}

export const Analysis = {
  name: 'Ask questions about the graph',
  render: () => (
    <Chrome>
      <h1>Ask questions about the graph</h1>
      <p>
        Choose a question. The graph shows the answer, and the list leads to the
        first ten. Switch a team off in the filter, and the answer counts only
        who is left. The people are invented.
      </p>
      <AskAboutCompany />
      <h2>With a style picker and a table, in German</h2>
      <p>
        The answer is one more entry of the style picker and one more column of
        the table. The warehouse is a closed group. A press on one of its people
        opens it.
      </p>
      <AskInGerman />
      <h2>On a narrow screen</h2>
      <AskOnPhone />
      <Source source={analysisSource} />
    </Chrome>
  )
}

export const AnalysisWithoutReact = {
  name: 'Questions without React',
  render: function AnalysisWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const panel = useRef<HTMLDivElement>(null)
    const network = useRef<ReturnType<typeof mountWaterNetwork>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountWaterNetwork(
        surface.current!,
        panel.current!,
        setState
      )
      network.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Questions without React</h1>
        <p>
          Give the engine an empty element and your questions. One of them is
          slow on purpose, so that you can stop it.
        </p>
        <div ref={panel} />
        <div
          ref={surface}
          role="group"
          aria-label="Water network"
          tabIndex={0}
          style={{ position: 'relative', height: 360, margin: '12px 0' }}
        />
        <button
          type="button"
          onClick={() => {
            network.current?.ask('parts')
            setState(`Asked ${network.current?.current()}`)
          }}
        >
          Is it one network?
        </button>{' '}
        <button type="button" onClick={() => network.current?.ask(null)}>
          Take the answer away
        </button>{' '}
        <button type="button" onClick={() => network.current?.translate()}>
          Translate
        </button>{' '}
        <output aria-label="Last change">{state}</output>
        <Source source={engineAnalysisSource} />
      </Chrome>
    )
  }
}

export const EventTimeline = {
  name: 'Show events next to the graph',
  render: () => (
    <Chrome>
      <h1>Show events next to the graph</h1>
      <p>
        Each line is a transfer from one account to another. Many at the same
        time are one mark with a number: double click it to zoom in. Select a
        row or an account, and the other side follows. The transfers are
        invented.
      </p>
      <TransfersOverTime />
      <h2>In German, with rows by bank</h2>
      <p>
        One account is pinned to the top. The graph fades the transfers that are
        not in sight in the timeline.
      </p>
      <TransfersByBank />
      <Source source={eventsSource} />
    </Chrome>
  )
}

export const EventTimelineWithoutReact = {
  name: 'An event timeline without React',
  render: function EventTimelineWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const timeline = useRef<HTMLDivElement>(null)
    const workshop = useRef<ReturnType<typeof mountWorkshop>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountWorkshop(
        surface.current!,
        timeline.current!,
        setState
      )
      workshop.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>An event timeline without React</h1>
        <p>
          The bars show who used a machine and for how long. Give the timeline
          an empty element. It fills the element around it.
        </p>
        <div
          ref={surface}
          role="group"
          aria-label="Workshop"
          tabIndex={0}
          style={{ position: 'relative', height: 280 }}
        />
        <div style={{ height: 300, margin: '12px 0' }}>
          <div ref={timeline} />
        </div>
        <button type="button" onClick={() => workshop.current?.firstTwoHours()}>
          First two hours, or the whole day
        </button>{' '}
        <button type="button" onClick={() => workshop.current?.byKind()}>
          People and machines
        </button>{' '}
        <output aria-label="Last change">{state}</output>
        <Source source={engineEventsSource} />
      </Chrome>
    )
  }
}

export const ExplorationHistory = {
  name: 'Go back while exploring',
  render: () => (
    <Chrome>
      <h1>Go back while exploring</h1>
      <p>
        Close a branch, filter, select or move the view. The arrows take you
        back and forward, and the list names each step. With the focus on the
        graph, the keys &lt; and &gt; do the same.
      </p>
      <AnimalTree />
      <h2>Fewer kinds of steps, in German</h2>
      <p>Only branches and selections count, and five steps are kept.</p>
      <AnimalTreeInGerman />
      <h2>Next to the graph, with your own buttons</h2>
      <AnimalTreeWithToolbar />
      <Source source={historySource} />
    </Chrome>
  )
}

export const DescribeGraph = {
  name: 'Describe the graph in words',
  render: () => (
    <Chrome>
      <h1>Describe the graph in words</h1>
      <p>
        Screen readers get this text with the name of the graph. It changes with
        filters and groups. The river is invented.
      </p>
      <RiverInWords />
      <h2>In a corner of the graph</h2>
      <RiverWithCaption />
      <Source source={describeSource} />
    </Chrome>
  )
}

export const PathsAndHistoryWithoutReact = {
  name: 'Paths, history and description without React',
  render: function PathsAndHistoryWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const finder = useRef<HTMLDivElement>(null)
    const history = useRef<HTMLDivElement>(null)
    const description = useRef<HTMLParagraphElement>(null)
    const trails = useRef<ReturnType<typeof mountTrails>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountTrails(
        surface.current!,
        {
          finder: finder.current!,
          history: history.current!,
          description: description.current!
        },
        setState
      )
      trails.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Paths, history and description without React</h1>
        <p>Give the engine an empty element for each part.</p>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            margin: '12px 0'
          }}
        >
          <div ref={finder} />
          <div ref={history} />
        </div>
        <div
          ref={surface}
          role="group"
          aria-label="Trails"
          tabIndex={0}
          style={{ position: 'relative', height: 420 }}
        />
        <p ref={description} />
        <button type="button" onClick={() => trails.current?.toSummit()}>
          From the valley to the summit
        </button>{' '}
        <button type="button" onClick={() => trails.current?.toThreeHuts()}>
          From the valley to two huts
        </button>{' '}
        <button type="button" onClick={() => trails.current?.close()}>
          Close the path
        </button>{' '}
        <button type="button" onClick={() => trails.current?.back()}>
          One step back
        </button>{' '}
        <button type="button" onClick={() => trails.current?.forward()}>
          One step forward
        </button>{' '}
        <button type="button" onClick={() => trails.current?.save()}>
          Save the steps
        </button>{' '}
        <button type="button" onClick={() => trails.current?.load()}>
          Load them
        </button>{' '}
        <button type="button" onClick={() => trails.current?.forget()}>
          Forget all steps
        </button>{' '}
        <button type="button" onClick={() => trails.current?.translate()}>
          Translate
        </button>{' '}
        <output aria-label="Last change">{state}</output>
        <Source source={enginePathsSource} />
      </Chrome>
    )
  }
}

export const Popover = {
  name: 'Show a popover at a node',
  render: () => (
    <Chrome>
      <h1>Show a popover at a node</h1>
      <p>
        Click a machine or a belt. The popover stays there while you move or
        zoom the graph, and never leaves it. The roastery is invented.
      </p>
      <Roastery />
      <h2>A tour that your app controls</h2>
      <RoasteryTour />
      <Source source={popoverSource} />
    </Chrome>
  )
}

export const Loading = {
  name: 'Show that a large graph is on its way',
  render: () => (
    <Chrome>
      <h1>Show that a large graph is on its way</h1>
      <p>
        The first layout of 3,000 nodes takes a moment. Until then, a sign tells
        people that something is happening.
      </p>
      <LargeNetwork />
      <h2>With a way out of a slow layout</h2>
      <p>
        A layout in layers needs longer for 4,000 steps. After a second, a
        button offers the faster automatic layout.
      </p>
      <SlowLayout />
      <h2>With your own content</h2>
      <OwnIndicator />
      <Source source={loadingSource} />
    </Chrome>
  )
}

export const PopoverWithoutReact = {
  name: 'Popover without React',
  render: function PopoverWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const stations = useRef<ReturnType<typeof mountStations>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountStations(surface.current!, setState)
      stations.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Popover without React</h1>
        <p>
          Click a weather station to read its temperature. The snowflake is an
          element of the page that follows the name of the coldest station.
        </p>
        <div
          ref={surface}
          role="group"
          aria-label="Weather stations"
          tabIndex={0}
          style={{ position: 'relative', height: 400 }}
        />
        <button type="button" onClick={() => stations.current?.showSummit()}>
          Show the summit
        </button>{' '}
        <button type="button" onClick={() => stations.current?.translate()}>
          Translate
        </button>{' '}
        <output aria-label="Popover state">{state}</output>
        <Source source={enginePopoverSource} />
      </Chrome>
    )
  }
}

export const EdgeContent = {
  name: 'Put buttons and fields on edges',
  render: () => (
    <Chrome>
      <h1>Put buttons and fields on edges</h1>
      <p>
        Choose who goes which way right on the line. Point at another line, or
        select it, and a button inserts a step there. The process is invented.
      </p>
      <RepairProcess />
      <Source source={edgeContentSource} />
    </Chrome>
  )
}

export const EdgeLine = {
  name: 'Draw your own edges',
  render: () => (
    <Chrome>
      <h1>Draw your own edges</h1>
      <p>
        Railways and ferries are SVG components of the app, and the times on
        them are HTML buttons. The graph draws the roads. Drag a town, and
        everything follows. The map is invented.
      </p>
      <Journeys />
      <Source source={edgeLineSource} />
    </Chrome>
  )
}

export const Arrowheads = {
  name: 'Choose arrowheads',
  render: () => (
    <Chrome>
      <h1>Choose arrowheads</h1>
      <p>
        Crow's feet say how many rows of a table belong together. Hollow and
        open shapes stand for the relations of UML. A few corners make a shape
        of your own.
      </p>
      <ArrowheadDiagrams />
      <Source source={arrowheadsSource} />
    </Chrome>
  )
}

export const EdgeContentWithoutReact = {
  name: 'Own edges without React',
  render: function EdgeContentWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const pipes = useRef<ReturnType<typeof mountPipes>>()
    const [state, setState] = useState('5 pipes are open')
    useEffect(() => {
      const mounted = mountPipes(surface.current!, setState)
      pipes.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Own edges without React</h1>
        <p>
          Press the button on a pipe to close or open it. The graphics card
          draws the nodes. The pipes and the buttons are elements of the page.
        </p>
        <div
          ref={surface}
          role="group"
          aria-label="Water pipes"
          tabIndex={0}
          style={{ position: 'relative', height: 400 }}
        />
        <button type="button" onClick={() => pipes.current?.showLarge()}>
          Only the large pipes
        </button>{' '}
        <output aria-label="Pipes">{state}</output>
        <Source source={engineEdgeContentSource} />
      </Chrome>
    )
  }
}

export const Pins = {
  name: 'Pin nodes and make room for new ones',
  render: () => (
    <Chrome>
      <h1>Pin nodes and make room for new ones</h1>
      <p>
        Drag a node to pin it. Right-click it to pin or unpin it. A pinned node
        keeps its place when you arrange the graph again, and the others are
        arranged around it. Drag Eggs to the right of Sponge, and a line below
        the graph names the contradiction. The bakery is invented.
      </p>
      <Bakery />
      <h2>Make room</h2>
      <p>
        There is no free spot next to a bed in the middle. The beds around it
        move aside. Without that, the new building lands far away, outside the
        beds.
      </p>
      <Allotment />
      <h2>Mark pinned cards</h2>
      <PinnedCards />
      <Source source={pinsSource} />
    </Chrome>
  )
}

export const GrowingCards = {
  name: 'Make room for open cards',
  render: () => (
    <Chrome>
      <h1>Make room for open cards</h1>
      <p>
        Open a card. The layers below move down together, as far as needed, and
        the part that you clicked stays under the pointer. Close it, and
        everything goes back. The morning is invented.
      </p>
      <BakeryMorning />
      <Source source={growingCardsSource} />
    </Chrome>
  )
}

export const RerouteOnDrag = {
  name: 'Route edges again after a drag',
  render: () => (
    <Chrome>
      <h1>Route edges again after a drag</h1>
      <p>
        Drag a step onto a line or to another place. When you let go, its lines
        lead around the other steps again, and a line that it covers makes way.
        The film is invented.
      </p>
      <ShortFilm />
      <Source source={rerouteSource} />
    </Chrome>
  )
}

export const NamesOutside = {
  name: 'Place names around a circle',
  render: () => (
    <Chrome>
      <h1>Place names around a circle</h1>
      <p>
        On a circle, names below the nodes hide each other. Outside, each name
        follows the direction away from the middle. The people are invented.
      </p>
      <Orchestra />
      <Source source={outsideSource} />
    </Chrome>
  )
}

export const AutomaticLook = {
  name: 'Color nodes by their type',
  render: () => (
    <Chrome>
      <h1>Color nodes by their type</h1>
      <p>
        The graph gets nodes with a type and no styles. Zoom in and add a
        helper: the view stays. Make the graph narrow before you zoom: it still
        shows everything. The web shop is invented.
      </p>
      <WebShop />
      <Source source={automaticLookSource} />
    </Chrome>
  )
}

export const GraphOverview = {
  name: 'Open a large graph in groups',
  render: () => (
    <Chrome>
      <h1>Open a large graph in groups</h1>
      <p>
        With <code>overview</code>, a large graph starts as a few groups. Press
        the number on a group to look inside. Without a theme, the graph is
        light or dark like the page around it. The network is invented.
      </p>
      <ParcelNetwork />
      <Source source={graphOverviewSource} />
    </Chrome>
  )
}

export const OverviewWithoutReact = {
  name: 'Open a large graph in groups without React',
  render: function OverviewWithoutReact() {
    const host = useRef<HTMLDivElement>(null)
    const handbook = useRef<ReturnType<typeof mountHandbook> | null>(null)
    const [count, setCount] = useState(0)
    useEffect(() => {
      const own = (handbook.current = mountHandbook(host.current!, setCount))
      return () => {
        handbook.current = null
        own.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Open a large graph in groups without React</h1>
        <p>
          The engine finds the groups, and a graph structure draws their
          buttons. The handbook is invented.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              defaultChecked
              onChange={(event) =>
                handbook.current?.showChapters(event.target.checked)
              }
            />{' '}
            Show chapters
          </label>
          <output role="status">{count} nodes and groups</output>
        </div>
        <div
          ref={host}
          aria-label="Pages of a handbook"
          style={{ position: 'relative', width: '100%', height: 560 }}
        />
        <Source source={engineOverviewSource} />
      </Chrome>
    )
  }
}

export const PinsWithoutReact = {
  name: 'Pin nodes without React',
  render: function PinsWithoutReact() {
    const host = useRef<HTMLDivElement>(null)
    const walk = useRef<ReturnType<typeof mountWalk> | null>(null)
    const [pinned, setPinned] = useState('')
    const [cause, setCause] = useState('')
    const [color, setColor] = useState<string>()
    const [byDrag, setByDrag] = useState(true)
    useEffect(() => {
      const own = (walk.current = mountWalk(host.current!, (ids, why) => {
        setPinned(ids.join(', ') || 'Nothing')
        setCause(why)
      }))
      setColor(own.markerColor)
      return () => {
        walk.current = null
        own.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Pin nodes without React</h1>
        <p>
          The engine keeps the pins, and your own layout can read them. A saved
          view brings them back.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            data-primary
            onClick={() => walk.current?.toggle('Church')}
          >
            Pin or unpin the church
          </button>
          <button type="button" onClick={() => walk.current?.moveUp('Bridge')}>
            Move the bridge up
          </button>
          <button type="button" onClick={() => walk.current?.toggleMarket()}>
            Open or close the market
          </button>
          <button type="button" onClick={() => walk.current?.addCafe()}>
            Add a café
          </button>
          <button type="button" onClick={() => void walk.current?.arrange()}>
            Arrange again
          </button>
          <button type="button" onClick={() => walk.current?.clear()}>
            Unpin all
          </button>
          <button type="button" onClick={() => walk.current?.save()}>
            Save the view
          </button>
          <button type="button" onClick={() => walk.current?.restore()}>
            Restore it
          </button>
          <label>
            <input
              type="checkbox"
              checked={byDrag}
              onChange={(event) => {
                setByDrag(event.target.checked)
                walk.current?.pinWhatPeopleDrag(event.target.checked)
              }}
            />{' '}
            Pin what people move
          </label>
          <label>
            <input
              type="checkbox"
              defaultChecked
              onChange={(event) =>
                walk.current?.makeRoomForOpenBoxes(event.target.checked)
              }
            />{' '}
            Make room for the open market
          </label>
        </div>
        <div
          ref={host}
          role="group"
          aria-label="Walk through the old town"
          style={{ position: 'relative', height: 360 }}
        />
        <p>
          <span aria-hidden="true" style={{ color }}>
            ●
          </span>{' '}
          Pinned: <output aria-label="Pinned">{pinned}</output> ({cause})
        </p>
        <Source source={enginePinsSource} />
      </Chrome>
    )
  }
}

export const CustomizeExplore = {
  name: 'Adapt search, filter and details',
  render: () => (
    <Chrome>
      <h1>Adapt search, filter and details</h1>
      <p>
        A German garden planner. It translates every text, shares one corner,
        shows its own details and starts with bad neighbors switched off.
      </p>
      <GardenNeighbors />
      <h2>Next to the graph</h2>
      <GardenSidebar />
      <Source source={customExploreSource} />
    </Chrome>
  )
}

export const ExploreWithoutReact = {
  name: 'Search and inspect without React',
  render: function ExploreWithoutReact() {
    const surface = useRef<HTMLDivElement>(null)
    const search = useRef<HTMLDivElement>(null)
    const filter = useRef<HTMLDivElement>(null)
    const details = useRef<HTMLDivElement>(null)
    const trams = useRef<ReturnType<typeof mountTrams>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountTrams(
        surface.current!,
        {
          search: search.current!,
          filter: filter.current!,
          details: details.current!
        },
        setState
      )
      trams.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Search and inspect without React</h1>
        <p>
          Give the engine an empty element for each part. They can stand next to
          the graph.
        </p>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            margin: '12px 0'
          }}
        >
          <div style={{ width: 240 }}>
            <div ref={search} />
          </div>
          <div ref={filter} />
        </div>
        <div
          ref={surface}
          role="group"
          aria-label="Tram network"
          tabIndex={0}
          style={{ position: 'relative', height: 360 }}
        />
        <div ref={details} />
        <button type="button" onClick={() => trams.current?.find()}>
          Find a stop
        </button>{' '}
        <button type="button" onClick={() => trams.current?.toggleLine()}>
          Line 2 on or off
        </button>{' '}
        <button type="button" onClick={() => trams.current?.toggleNear()}>
          Only near the airport
        </button>{' '}
        <button
          type="button"
          aria-haspopup="menu"
          onClick={(event) => trams.current?.showMenu(event.currentTarget)}
        >
          Menu of the market
        </button>{' '}
        <button type="button" onClick={() => trams.current?.translate()}>
          Translate
        </button>{' '}
        <output aria-label="Trip">{state}</output>
        <Source source={engineExploreSource} />
      </Chrome>
    )
  }
}

export const Groups = {
  name: 'Group nodes in React',
  render: () => (
    <Chrome>
      <h1>Group nodes in React</h1>
      <p>
        Close a group with the button on its border. It becomes one node that
        shows how many it contains.
      </p>
      <GroupedServices />
      <Source source={groupsSource} />
    </Chrome>
  )
}

export const GrowingGroup = {
  name: 'Add nodes beside a group',
  render: () => (
    <Chrome>
      <h1>Add nodes beside a group</h1>
      <p>
        New services of the shop appear inside its box, all others outside.
        Everything that is already there stays in place.
      </p>
      <GrowingShop />
      <Source source={growingSource} />
    </Chrome>
  )
}

export const LayeredGroups = {
  name: 'Arrange groups in reading order',
  render: () => (
    <Chrome>
      <h1>Arrange groups in reading order</h1>
      <p>
        The hierarchical layout keeps the boxes of the teams apart. Every arrow
        still points in the reading direction.
      </p>
      <TeamProcess />
      <Source source={layeredSource} />
    </Chrome>
  )
}

export const CollapsibleTree = {
  name: 'Open and close a tree',
  render: () => (
    <Chrome>
      <h1>Open and close a tree</h1>
      <p>
        Every person with a team has a button. The chart closes the gap, and the
        person you pressed stays in place.
      </p>
      <OrgChart />
      <Source source={treeSource} />
    </Chrome>
  )
}

export const CustomizeControls = {
  name: 'Adapt the controls and the minimap',
  render: () => (
    <Chrome>
      <h1>Adapt the controls and the minimap</h1>
      <p>
        Translate the names, choose a corner, add your own button, or place the
        parts next to the graph.
      </p>
      <CityMap />
      <Source source={customSource} />
    </Chrome>
  )
}

export const MoveWithoutDragging = {
  name: 'Move nodes without dragging',
  render: () => (
    <Chrome>
      <h1>Move nodes without dragging</h1>
      <p>
        Select a room, press the button with the four arrows and click the new
        place. This helps people who cannot hold a mouse button while they move.
      </p>
      <FloorPlan />
      <Source source={moveSource} />
    </Chrome>
  )
}

export const OwnButtons = {
  name: 'Open and close from your own app',
  render: () => (
    <Chrome>
      <h1>Open and close from your own app</h1>
      <p>
        Keep the closed branches in your state and change them from a button
        outside the graph.
      </p>
      <BillOfMaterials />
      <p>Click the closed floor to open it.</p>
      <StoreFloors />
      <Source source={controlledSource} />
    </Chrome>
  )
}

export const WithoutReact = {
  name: 'Open and close without React',
  render: function WithoutReact() {
    const host = useRef<HTMLDivElement>(null)
    const overview = useRef<HTMLDivElement>(null)
    const [branches, setBranches] = useState('')
    useEffect(
      () => mountSiteMap(host.current!, overview.current!, setBranches),
      []
    )
    return (
      <Chrome>
        <h1>Open and close without React</h1>
        <p>
          The engine has the same buttons as layers. Your code decides what a
          click changes.
        </p>
        <div
          ref={host}
          role="group"
          aria-label="Site map"
          style={{ position: 'relative', height: 360 }}
        />
        <div ref={overview} style={{ width: 200, border: '1px solid' }} />
        <output aria-label="Branches">{branches}</output>
        <Source source={layersSource} />
      </Chrome>
    )
  }
}

export const Timeline = {
  name: 'Play how a graph changed',
  render: () => (
    <Chrome>
      <h1>Play how a graph changed</h1>
      <p>
        Member states of the European Union and the land borders between them.
        Press play, or move the slider to a year. The United Kingdom is there
        from 1973 to 2020. Point at a country without a name to read it.
      </p>
      <EuropeanUnion />
      <Source source={timelineSource} />
    </Chrome>
  )
}

export const LiveTimeline = {
  name: 'Follow live events on a timeline',
  render: () => (
    <Chrome>
      <h1>Follow live events on a timeline</h1>
      <p>
        The messages are invented. Only they have a time, and a service appears
        with its first message. At the end, the timeline follows new messages.
        Move it back to stay at an earlier moment.
      </p>
      <LiveMessages />
      <Source source={liveSource} />
    </Chrome>
  )
}

export const CustomizeTimeline = {
  name: 'Adapt the timeline',
  render: () => (
    <Chrome>
      <h1>Adapt the timeline</h1>
      <p>
        Translate it, move in weeks, place it next to the graph and control it
        with your own buttons. In this invented team, Ben is away for a while
        and comes back.
      </p>
      <ProjectTeam />
      <Source source={customTimelineSource} />
    </Chrome>
  )
}

export const TimelineWithoutReact = {
  name: 'Add a timeline without React',
  render: function TimelineWithoutReact() {
    const host = useRef<HTMLDivElement>(null)
    const bar = useRef<HTMLDivElement>(null)
    const upgrade = useRef<ReturnType<typeof mountUpgrade>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountUpgrade(host.current!, bar.current!, setState)
      upgrade.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Add a timeline without React</h1>
        <p>
          Give the engine an empty element for the timeline. The example is an
          invented server upgrade in six steps.
        </p>
        <div
          ref={host}
          role="group"
          aria-label="Server upgrade"
          style={{ position: 'relative', height: 320 }}
        />
        <div style={{ margin: '12px 0' }}>
          <div ref={bar} />
        </div>
        <button type="button" onClick={() => upgrade.current?.toggle()}>
          Play or pause
        </button>{' '}
        <button type="button" onClick={() => upgrade.current?.restart()}>
          Back to step 1
        </button>{' '}
        <button type="button" onClick={() => upgrade.current?.slower()}>
          Play slower
        </button>{' '}
        <output aria-label="Upgrade state">{state}</output>
        <Source source={engineTimelineSource} />
      </Chrome>
    )
  }
}

export const TimelineSpan = {
  name: 'Select a time range and compare',
  render: () => (
    <Chrome>
      <h1>Select a time range and compare</h1>
      <p>
        Phone calls in May, all invented. Drag the two handles, or drag between
        them to move the week. The violet bars show when the selected person was
        on the phone. Eve only appears in the middle of the month. Select
        someone else to compare.
      </p>
      <PhoneCalls />
      <Source source={spanSource} />
    </Chrome>
  )
}

export const TimelineSpanWithoutReact = {
  name: 'Select a time range without React',
  render: function TimelineSpanWithoutReact() {
    const host = useRef<HTMLDivElement>(null)
    const bar = useRef<HTMLDivElement>(null)
    const shifts = useRef<ReturnType<typeof mountShifts>>()
    const [state, setState] = useState('')
    useEffect(() => {
      const mounted = mountShifts(host.current!, bar.current!, setState)
      shifts.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Select a time range without React</h1>
        <p>
          Who works together in an invented café? Drag the handles to choose the
          hours, or let the range move through the day.
        </p>
        <div
          ref={host}
          role="group"
          aria-label="Café shifts"
          style={{ position: 'relative', height: 320 }}
        />
        <div style={{ margin: '12px 0' }}>
          <div ref={bar} />
        </div>
        <button type="button" onClick={() => shifts.current?.lunch()}>
          Lunch
        </button>{' '}
        <output aria-label="Shown hours">{state}</output>
        <Source source={engineSpanSource} />
      </Chrome>
    )
  }
}

export const Legend = {
  name: 'Explain colors, sizes and lines',
  render: () => (
    <Chrome>
      <h1>Explain colors, sizes and lines</h1>
      <p>
        The services are invented. The legend uses the same scales as the graph.
        Point at a kind or a line style to see where it occurs. Click it to hide
        it, and click again to show it.
      </p>
      <ServiceLegend />
      <h2>Your own entries, next to the graph</h2>
      <OutsideLegend />
      <Source source={legendSource} />
    </Chrome>
  )
}

export const LegendWithoutReact = {
  name: 'Add a legend without React',
  render: function LegendWithoutReact() {
    const host = useRef<HTMLDivElement>(null)
    const element = useRef<HTMLDivElement>(null)
    const network = useRef<ReturnType<typeof mountNetwork>>()
    const [error, setError] = useState('')
    useEffect(() => {
      const mounted = mountNetwork(host.current!, element.current!, setError)
      network.current = mounted
      return mounted.destroy
    }, [])
    return (
      <Chrome>
        <h1>Add a legend without React</h1>
        <p>
          Give the engine an empty element for the legend. The example is an
          invented network with its own colors instead of a style scale.
        </p>
        <div
          ref={host}
          role="group"
          aria-label="Network"
          style={{ position: 'relative', height: 320 }}
        />
        <div style={{ margin: '12px 0', width: 'fit-content' }}>
          <div ref={element} />
        </div>
        <button type="button" onClick={() => network.current?.addEntry()}>
          Add an entry
        </button>
        {error && <p role="alert">{error}</p>}
        <Source source={engineLegendSource} />
      </Chrome>
    )
  }
}
