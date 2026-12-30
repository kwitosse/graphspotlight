<script lang="ts">
  import type { GraphId } from '@graphspotlight/core'
  import type { GraphEngine } from '@graphspotlight/engine'
  import type { GraphEdgeContentItem, GraphEdgeLineItem, GraphEventTimelineExports, GraphItem, GraphMenuTarget, GraphProps } from '@graphspotlight/svelte'
  import CenterButton from './CenterButton.svelte'
  import { advice, around, aroundPayments, backOrForward, bossNote, callButtons, callEvents, callLines, callTable, caption, changedGraph, clickableTeam, closeMenu, closePath, closePatterns, comparedTeams, connectedGraph, find, findDatabases, findPayments, firstPeriod, fixedChart, goBack, groupMenu, growingTeam, hallGraph, hallPicker, hideMenu, hidePeople, historyGraph, inSight, inWords, keepSmall, kindLegend, lastYear, layoutGraph, leaderList, lineLegend, lineOnOrOff, liveOrders, machineFilter, machineGraph, machineNote, machinePicker, mergeMenu, mergePayments, mostPeople, moveOn, networkGraph, nextChange, noteCount, notedGraph, openFirst, openMenu, openMenuAt, orders, orgChart, outsideControls, outsideLoading, outsideOverview, outsidePopover, outsideToolbar, overview, ownedDetails, ownedFilter, ownedGraph, ownedPopover, ownedSearch, ownedToolbar, panel, parts, pathFinder, paymentGraph, paymentLines, people, period, periodGraph, previousChange, reloadSteps, runbookMenu, saveMorning, serviceMap, showPayments, showPeople, sideChanges, sideDetails, sideFilter, sideGrid, sideGroups, sideLayouts, sideMenu, sideNeighborhood, sideNote, sideNotes, sidePath, sidePatterns, sidePicker, sideQuestions, sideSearch, sideSteps, sideViews, sinceLastYear, steps, switchView, teamGraph, teamLayouts, teamNotes, teamPatterns, teamQuestions, teamViews, timeline, toggleBusy, toggleColor, toggleHall, togglePlaying, toggleShop, twoPeople, viewedGraph, waiting, withMail, withoutCalls, writeNote } from './graphs'

  const { Graph, GraphAnalysis, GraphChanges, GraphContextMenu, GraphControls, GraphDescription, GraphDetails, GraphEdgeContent, GraphEdgeLine, GraphEventTimeline, GraphExpand, GraphFilter, GraphGrid, GraphGroupPicker, GraphHiddenNote, GraphHistory, GraphLegend, GraphLoading, GraphMergedEdges, GraphMinimap, GraphNeighborhood, GraphNotes, GraphPanel, GraphPathFinder, GraphPatternFinder, GraphPopover, GraphResultList, GraphLayoutPicker, GraphSavedViews, GraphSearch, GraphStylePicker, GraphTable, GraphTimeline, GraphToolbar } = parts
  let closedGroups = $state.raw<readonly string[]>(['data'])
  let closedTeams = $state.raw<readonly GraphId[]>(['Emil'])
  let engine = $state.raw<GraphEngine | null>(null)
  let events = $state<GraphEventTimelineExports>()
  let seen = $state.raw<readonly [number, number]>()
  let pinned = $state.raw<readonly GraphId[]>([])
  let year = $state(2024)
  let playing = $state(false)
  let dated = $state.raw<GraphEngine | null>(null)
  let slider = $state<ReturnType<typeof GraphTimeline>>()
  let network = $state.raw<GraphEngine | null>(null)
  let years = $state.raw<readonly [number, number]>(firstPeriod)
  let periodSlider = $state<ReturnType<typeof GraphTimeline>>()
  let fixed = $state.raw<GraphEngine | null>(null)
  let live = $state.raw(orders)
  let selection = $state.raw<GraphProps['selection']>()
  let viewport = $state.raw<GraphProps['viewport']>()
  let action = $state('None')
  let chosen = $state('None')
  let inspected = $state.raw<GraphEngine | null>(null)
  let open = $state(false)
  let shown = $state('None')
  let tour = $state<string | null>(null)
  let called = $state.raw<GraphEngine | null>(null)
  let removed = $state.raw<readonly GraphId[]>([])
  let onlyPayments = $state(false)
  let search = $state<ReturnType<typeof GraphSearch>>()
  let filter = $state<ReturnType<typeof GraphFilter>>()
  let marked = $state.raw<readonly string[]>()
  let said = $state('None')
  let menu = $state<ReturnType<typeof GraphContextMenu>>()
  let change = $state('None')
  let loadFilter = $state<ReturnType<typeof GraphFilter>>()
  let connected = $state.raw<GraphEngine | null>(null)
  let changes = $state<ReturnType<typeof GraphChanges>>()
  let found = $state('None')
  let finder = $state<ReturnType<typeof GraphPathFinder>>()
  let past = $state<ReturnType<typeof GraphHistory>>()
  let path = $state('None')
  let step = $state('Start')
  let analysis = $state<ReturnType<typeof GraphAnalysis>>()
  let answer = $state('None')
  let patterns = $state<ReturnType<typeof GraphPatternFinder>>()
  let places = $state('None')
  let notes = $state<ReturnType<typeof GraphNotes>>()
  let noted = $state('2')
  let layouts = $state<ReturnType<typeof GraphLayoutPicker>>()
  let chosenLayout = $state('rings')
  let views = $state<ReturnType<typeof GraphSavedViews>>()
  let savedViews = $state('None')
  $effect(() => noteCount((text) => (noted = text)))
  let chosenPeople = $state.raw<GraphProps['selection']>()
  let gesture = $state('None')
  let focused = $state<GraphId | null>(null)
  let expand = $state<ReturnType<typeof GraphExpand>>()
  let opened = $state('None')
  let lines = $state<ReturnType<typeof GraphMergedEdges>>()
  let openedLines = $state(0)
  let paymentEngine = $state.raw<GraphEngine | null>(null)
  let teamEngine = $state.raw<GraphEngine | null>(null)
  let grouped = $state('None')
  let hall = $state<ReturnType<typeof GraphGroupPicker>>()
  let picker = $state<ReturnType<typeof GraphStylePicker>>()
</script>

<h1>Groups, controls and trees in Svelte</h1>

<h2>Groups, zoom buttons and a minimap</h2>
<div class="graph">
  <Graph {...serviceMap(closedGroups, (ids) => (closedGroups = ids))}>
    <GraphPanel {...panel}><CenterButton /></GraphPanel>
    <GraphControls showMove />
    <GraphGrid size={24} />
    <GraphMinimap {...overview} />
  </Graph>
</div>
<button type="button" onclick={() => (closedGroups = [])}>Open all groups</button>
<output aria-label="Closed groups">{closedGroups.join(', ') || 'None'}</output>

<h2>Open and close a tree</h2>
<div class="graph">
  <Graph
    {...orgChart(
      closedTeams,
      (ids) => (closedTeams = ids),
      (ready) => (engine = ready)
    )}
  />
</div>
<!-- Outside the graph, the controls need its engine. -->
<div class="outside"><GraphControls {...outsideControls(engine)} /></div>
<output aria-label="Closed teams">{closedTeams.join(', ')}</output>

<h2>Start closed, without buttons</h2>
{#snippet captionText()}As of today{/snippet}
{#snippet captionPanel()}<GraphPanel {...caption(captionText)} />{/snippet}
<div class="graph"><Graph {...fixedChart(captionPanel, (ready) => (fixed = ready))} /></div>
<div class="outside overview"><GraphMinimap {...outsideOverview(fixed)} /></div>

<h2>Show how a graph grew</h2>
<div class="graph">
  <Graph {...historyGraph((ready) => (dated = ready))} />
</div>
<GraphTimeline bind:this={slider} {...timeline(dated, (time) => (year = time), (now) => (playing = now))} />
<button type="button" onclick={() => slider && goBack(slider)}>One year back</button>
<button type="button" onclick={() => slider && togglePlaying(slider)}>{playing ? 'Pause' : 'Play'} the history</button>
<output aria-label="Shown year">{year}</output>

<h2>Explain colors and lines</h2>
<div class="graph">
  <Graph {...networkGraph((ready) => (network = ready))}>
    <GraphLegend {...kindLegend} />
  </Graph>
</div>
<GraphLegend {...lineLegend(network)} />

<h2>Select a period</h2>
<div class="graph">
  <Graph {...periodGraph}>
    <GraphTimeline bind:this={periodSlider} {...period((span) => (years = span))} />
  </Graph>
</div>
<button type="button" onclick={() => periodSlider && moveOn(periodSlider)}>One year later</button>
<output aria-label="Shown period">{years.join(' to ')}</output>

<h2>Find, filter and inspect</h2>
{#snippet team(item: GraphItem)}{advice(item)}{/snippet}
<div class="graph">
  <Graph {...ownedGraph}>
    <GraphSearch bind:this={search} {...ownedSearch((text) => (chosen = text))} />
    <GraphFilter bind:this={filter} {...ownedFilter((text) => (chosen = text))} />
    <GraphDetails {...ownedDetails(team)} />
    <GraphContextMenu bind:this={menu} {...runbookMenu((text) => (chosen = text))} />
    {#if onlyPayments}<GraphNeighborhood {...aroundPayments} />{/if}
  </Graph>
</div>
<button type="button" onclick={() => { if (menu) closeMenu(menu); if (search) find(search) }}>Find a service</button>
<button type="button" onclick={(event) => menu && openMenuAt(menu, event.currentTarget)}>Actions for payments</button>
<button type="button" onclick={() => filter && toggleShop(filter)}>Only finance</button>
<button type="button" onclick={() => (onlyPayments = !onlyPayments)}>Only what leads to payments</button>
<output aria-label="Chosen entry">{chosen}</output>

<h2>Inspect next to the graph</h2>
<GraphSearch {...sideSearch(inspected)} />
<GraphFilter {...sideFilter(inspected)} />
<GraphGrid {...sideGrid(inspected)} />
<GraphStylePicker {...sidePicker(inspected)} />
<GraphGroupPicker {...sideGroups(inspected)} />
<GraphHiddenNote {...sideNote(inspected)} />
<div class="graph">
  <Graph {...ownedGraph} ariaLabel="Inspected services" onready={(ready) => (inspected = ready)} />
</div>
<GraphDetails {...sideDetails(inspected, (item) => (open = item !== null))} />
<GraphContextMenu {...sideMenu(inspected)} />
<GraphNeighborhood {...sideNeighborhood(inspected, open)} />
<GraphPathFinder {...sidePath(inspected)} />
<GraphChanges {...sideChanges(inspected)} />
<GraphHistory {...sideSteps(inspected)} />
<output aria-label="Details open">{open}</output>

<h2>Narrow down and color by data</h2>
{#snippet menuNote(target: GraphMenuTarget, close: () => void)}{#if target.type === 'node'}<button type="button" onclick={close}>Keep {target.node.label}</button>{/if}{/snippet}
<div class="graph">
  <Graph {...machineGraph}>
    <GraphStylePicker bind:this={picker} {...machinePicker((text) => (change = text))} />
    <GraphFilter bind:this={loadFilter} {...machineFilter((text) => (change = text))} />
    <GraphContextMenu {...hideMenu(menuNote, (text) => (change = text))} />
    <GraphHiddenNote {...machineNote((text) => (change = text))} />
  </Graph>
</div>
<button type="button" onclick={() => loadFilter && toggleBusy(loadFilter)}>Busy machines only</button>
<button type="button" onclick={() => picker && toggleColor(picker)}>Color by hall or load</button>
<output aria-label="Last change">{change}</output>

<h2>Group by data</h2>
<div class="graph">
  <Graph {...hallGraph}>
    <GraphGroupPicker bind:this={hall} {...hallPicker((text) => (grouped = text))} />
    <GraphContextMenu {...groupMenu} />
  </Graph>
</div>
<button type="button" onclick={() => hall && toggleHall(hall)}>Group by hall or load</button>
<output aria-label="Grouped by">{grouped}</output>

<h2>Show a popover at a node</h2>
{#snippet owner(item: GraphItem)}{advice(item)}{/snippet}
{#snippet moment()}One moment{/snippet}
<div class="graph">
  <Graph {...ownedGraph} ariaLabel="Services with a popover">
    <GraphLoading {...waiting(moment)} />
    <GraphPopover {...ownedPopover(owner, tour, () => (tour = null), (text) => (shown = text))} />
  </Graph>
</div>
<button type="button" onclick={() => (tour = 'ledger')}>Point at the ledger</button>
<output aria-label="Popover at">{shown}</output>
<div class="graph around">
  <Graph {...ownedGraph} ariaLabel="Services with a marked call" onready={(ready) => (called = ready)} />
  <GraphLoading {...outsideLoading(called)} />
  <GraphPopover {...outsidePopover(called)} />
  <GraphToolbar {...outsideToolbar(called)} />
</div>
<GraphAnalysis {...sideQuestions(called)} />
<GraphPatternFinder {...sidePatterns(called)} />
<GraphNotes {...sideNotes(called)} />
<GraphLayoutPicker {...sideLayouts(called)} />
<GraphSavedViews {...sideViews(called)} />

<h2>See what changed</h2>
<div class="graph">
  <Graph {...changedGraph}>
    <GraphChanges bind:this={changes} {...sinceLastYear((text) => (found = text))} />
  </Graph>
</div>
<button type="button" onclick={() => changes && nextChange(changes)}>Next of the changes</button>
<button type="button" onclick={() => changes && previousChange(changes)}>One change back</button>
<button type="button" onclick={() => changes && lastYear(changes)}>How it was last year</button>
<output aria-label="Changes found">{found}</output>

<h2>Show a toolbar at the selection</h2>
{#snippet count(items: readonly GraphItem[])}{#if items.length > 1}{items.length} services{/if}{/snippet}
<div class="graph">
  <Graph {...ownedGraph} ariaLabel="Services with a toolbar">
    <GraphToolbar {...ownedToolbar(count, marked, () => (marked = []), (text) => (said = text))} />
  </Graph>
</div>
<button type="button" onclick={() => (marked = ['orders', 'ledger'])}>Mark two services</button>
<output aria-label="Toolbar says">{said}</output>
<h2>Draw own edges with buttons on them</h2>
{#snippet dashes(edge: GraphEdgeLineItem)}
  <path d={edge.path} fill="none" stroke={edge.hovered ? '#b91c1c' : '#0f766e'} stroke-width="5" stroke-dasharray="10 5" />
{/snippet}
{#snippet remove(edge: GraphEdgeContentItem)}
  <button type="button" aria-label="Remove {edge.sourceId} to {edge.targetId}" onclick={() => (removed = [...removed, edge.id])}>×</button>
{/snippet}
<div class="graph">
  <Graph {...withoutCalls(removed)}>
    <GraphEdgeLine {...callLines(dashes)} />
    <GraphEdgeContent {...callButtons(remove)} />
  </Graph>
</div>
<output aria-label="Removed calls">{removed.join(', ')}</output>

<h2>Find the way and go back</h2>
<div class="graph">
  <Graph {...connectedGraph((ready) => (connected = ready))}>
    <GraphPathFinder bind:this={finder} {...pathFinder((text) => (path = text))} />
    <GraphHistory bind:this={past} {...steps((text) => (step = text))} />
    <GraphNeighborhood {...around(focused, (nodeId) => (focused = nodeId))} />
  </Graph>
</div>
<!-- The description can also stand below the graph. -->
<GraphDescription {...inWords(connected)} />
<div class="graph table"><GraphTable {...callTable(connected)} /></div>
<div class="graph table"><GraphEventTimeline bind:this={events} {...callEvents(connected, (range) => (seen = range), (ids) => (pinned = ids))} /></div>
<button type="button" onclick={() => events && switchView(events)}>Whole time or first morning</button>
<output aria-label="Time in sight">{inSight(seen, pinned)}</output>
<button type="button" onclick={() => finder && findPayments(finder)}>From the web to the payments data</button>
<button type="button" onclick={() => finder && findDatabases(finder)}>From the web to both databases</button>
<button type="button" onclick={() => finder && closePath(finder)}>Close the path</button>
<button type="button" onclick={() => (focused = 'web')}>Only around the web</button>
<button type="button" onclick={() => past && backOrForward(past)}>Back, or forward again</button>
<button type="button" onclick={() => past && reloadSteps(past)}>Save and load the steps</button>
<output aria-label="Path">{path}</output>
<output aria-label="Current step">{step}</output>

<h2>Ask about the graph</h2>
<div class="graph">
  <Graph {...teamGraph}>
    <GraphAnalysis bind:this={analysis} {...teamQuestions((text) => (answer = text))} />
  </Graph>
</div>
<button type="button" onclick={() => analysis && mostPeople(analysis)}>Most people, or no question</button>
<output aria-label="Answer">{answer}</output>

<h2>Find more places like this</h2>
<div class="graph">
  <Graph {...comparedTeams}>
    <GraphPatternFinder bind:this={patterns} {...teamPatterns((text) => (places = text))} />
  </Graph>
</div>
<button type="button" onclick={() => patterns && twoPeople(patterns)}>Who also leads two people?</button>
<button type="button" onclick={() => patterns && closePatterns(patterns)}>Close the search</button>
<output aria-label="Places">{places}</output>

<h2>Keep notes</h2>
<div class="graph">
  <Graph {...notedGraph}>
    <GraphNotes bind:this={notes} {...teamNotes} />
  </Graph>
</div>
<button type="button" onclick={() => notes && bossNote(notes)}>Go to the first note</button>
<button type="button" onclick={() => notes && writeNote(notes)}>Write about the shop</button>
<output aria-label="Notes">{noted}</output>

<h2>Choose the layout</h2>
<div class="graph">
  <Graph {...layoutGraph}>
    <GraphLayoutPicker bind:this={layouts} {...teamLayouts((text) => (chosenLayout = text))} />
  </Graph>
</div>
<button type="button" onclick={() => layouts && lineOnOrOff(layouts)}>Line on or off</button>
<output aria-label="Chosen layout">{chosenLayout}</output>

<h2>Save views</h2>
<div class="graph">
  <Graph {...viewedGraph}>
    <GraphSavedViews bind:this={views} {...teamViews((text) => (savedViews = text))} />
  </Graph>
</div>
<button type="button" onclick={() => views && saveMorning(views)}>Save the morning</button>
<button type="button" onclick={() => views && openFirst(views)}>Open the first view</button>
<button type="button" onclick={() => views && keepSmall(views)}>Keep the first view</button>
<output aria-label="Saved views">{savedViews}</output>

<h2>Live data, clicks and menus</h2>
<div class="graph">
  <Graph
    {...liveOrders(
      { graph: live, selection, viewport, onselectionChange: (next) => (selection = next) },
      (text) => (action = text)
    )}
  />
</div>
<button type="button" onclick={() => (live = withMail)}>Add mail</button>
<button type="button" onclick={() => (selection = { selectedNodeIds: ['orders'] })}>Select orders</button>
<button type="button" onclick={() => (viewport = { zoom: 1.5, center: { x: 0, y: 0 } })}>Look closer</button>
<output aria-label="Last action">{action}</output>

<h2>Results in a list, and a click that hides a team</h2>
<GraphResultList {...leaderList((id) => (chosenPeople = { selectedNodeIds: [id] }))} />
<div class="graph">
  <Graph {...clickableTeam(chosenPeople, (next) => (chosenPeople = next), (text) => (gesture = text))} />
</div>
<output aria-label="Chosen people">{chosenPeople?.selectedNodeIds?.join(', ') || 'None'}</output>
<output aria-label="Last gesture">{gesture}</output>

<h2>Open the neighbors of a node</h2>
<div class="graph">
  <Graph {...growingTeam} onready={(ready) => (teamEngine = ready)}>
    <GraphContextMenu {...openMenu} />
  </Graph>
  <!-- Outside the graph, it needs the engine. -->
  <GraphExpand bind:this={expand} {...people(teamEngine, (text) => (opened = text))} />
</div>
<button type="button" onclick={() => expand && showPeople(expand)}>Show people</button>
<button type="button" onclick={() => expand && hidePeople(expand)}>Hide people</button>
<output aria-label="Opened nodes">{opened}</output>

<h2>Several edges as one line</h2>
<div class="graph">
  <Graph {...paymentGraph} onready={(ready) => (paymentEngine = ready)}>
    <GraphContextMenu {...mergeMenu} />
  </Graph>
  <!-- Outside the graph, it needs the engine. -->
  <GraphMergedEdges bind:this={lines} {...paymentLines(paymentEngine, (count) => (openedLines = count))} />
</div>
<button type="button" onclick={() => lines && showPayments(lines)}>Show each payment</button>
<button type="button" onclick={() => lines && mergePayments(lines)}>Merge payments</button>
<output aria-label="Opened lines">{openedLines}</output>

<style>
  .graph { height: 26rem; border: 1px solid; }
  .around { position: relative; }
  .outside { position: relative; height: 3.5rem; }
  .table { height: 16rem; }
  .overview { height: 8rem; }
</style>
