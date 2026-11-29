import type { RawGraph } from '@graphspotlight/core'
import {
  createSavedViewHistory,
  type GraphEngine,
  type GraphViewFilter,
  type SavedViewFilterCodec,
  type SavedViewOptions
} from '@graphspotlight/engine'
import type { GraphAnnotations } from '@graphspotlight/renderer'
import {
  investigationGraph,
  type InvestigationEdge,
  type InvestigationNode
} from './investigation-data.js'
import {
  captureStoryStep,
  createInvestigationStory,
  type InvestigationStory,
  type InvestigationStoryStep
} from './investigation-story.js'

type N = InvestigationNode
type E = InvestigationEdge

/** The app's own dataset identity; a story for another dataset is rejected. */
export const storyDatasetId = 'example.service-dependencies'
export const originalRevision = 'Service inventory 2026-11-27'
export const retiredLedgerRevision =
  'Service inventory 2026-12-04 (Ledger retired)'

export const teamFilterCodecId = 'example.hide-team.v1'
/** Filters are app code; only this small descriptor ever reaches the story. */
export function hideTeamFilter(team: string): GraphViewFilter<N, E> {
  return {
    id: `hide-team:${team}`,
    kind: 'node-filter',
    predicate: (node) => node.data?.team !== team
  }
}
const knownTeams = new Set(
  investigationGraph.nodes.map((node) => node.data!.team)
)
export const teamFilterCodec: SavedViewFilterCodec<N, E> = {
  id: teamFilterCodecId,
  encode(filter) {
    const team = filter.id.startsWith('hide-team:')
      ? filter.id.slice('hide-team:'.length)
      : ''
    if (!knownTeams.has(team)) throw new TypeError('Unknown team filter.')
    return { version: 1, team }
  },
  decode(config, descriptor) {
    const value = config as { version?: unknown; team?: unknown } | null
    if (
      !value ||
      typeof value !== 'object' ||
      Object.keys(value).length !== 2 ||
      value.version !== 1 ||
      typeof value.team !== 'string' ||
      !knownTeams.has(value.team) ||
      descriptor.id !== `hide-team:${value.team}`
    )
      throw new TypeError('Unsupported hide-team filter configuration.')
    return hideTeamFilter(value.team)
  }
}
export function storySavedViewOptions(): SavedViewOptions<N, E> & {
  readonly filterCodecIds: Readonly<Record<string, string>>
} {
  return {
    codecs: [teamFilterCodec],
    filterCodecIds: Object.fromEntries(
      [...knownTeams].map((team) => [`hide-team:${team}`, teamFilterCodecId])
    )
  }
}

/** A newer data export in which Ledger and its connections no longer exist. */
export const retiredLedgerGraph: RawGraph<N, E> = {
  nodes: investigationGraph.nodes.filter((node) => node.id !== 'ledger'),
  edges: (investigationGraph.edges ?? []).filter(
    (edge) => edge.source !== 'ledger' && edge.target !== 'ledger'
  )
}

/**
 * Authors the shipped sample story through the public recipe: set view state
 * with normal engine calls, write notes, capture. The committed JSON is the
 * output of this function (checked by tests/investigation-story.test.ts).
 */
export function authorSampleStory(
  engine: GraphEngine<N, E>,
  notes: GraphAnnotations
): InvestigationStory {
  const savedView = storySavedViewOptions()
  // Authoring records through the same history a reader would navigate.
  const history = createSavedViewHistory(engine, savedView)
  const steps: InvestigationStoryStep[] = []
  const step = (id: string, title: string, text: string, apply: () => void) => {
    apply()
    history.record()
    steps.push(
      captureStoryStep(
        { engine, annotations: notes, savedView },
        { id, title, text }
      )
    )
  }
  step(
    'overview',
    'Checkout traffic at a glance',
    'All checkout requests enter at Web and fan out at the API gateway. The next steps follow the two places where latency reports point.',
    () => {
      engine.setViewFilters([])
      engine.setInteractionState({
        selectedNodeIds: [],
        selectedEdgeIds: [],
        focusedNodeId: null,
        focusedEdgeId: null
      })
      engine.setViewport({ center: { x: 0, y: 40 }, zoom: 0.85 })
      notes.replace([
        {
          id: 'entry',
          text: 'Entry: every checkout starts here',
          anchor: { type: 'node', id: 'web' },
          screenOffset: { x: 0, y: -48 }
        }
      ])
    }
  )
  step(
    'parallel-routes',
    'Two routes from gateway to Orders',
    'The gateway still has a slow legacy connection to Orders (cost 8) next to the fast one (cost 1). Both are selected; the note sits on the slow edge itself.',
    () => {
      engine.setInteractionState({
        selectedNodeIds: [],
        selectedEdgeIds: ['gateway-orders-slow', 'gateway-orders-fast'],
        focusedNodeId: null,
        focusedEdgeId: 'gateway-orders-slow'
      })
      engine.setViewport({ center: { x: 0, y: -90 }, zoom: 1.5 })
      notes.replace([
        {
          id: 'slow-route',
          text: 'Legacy route, cost 8',
          anchor: { type: 'edge', id: 'gateway-orders-slow' },
          screenOffset: { x: 0, y: -40 }
        }
      ])
    }
  )
  step(
    'payment-cycle',
    'Ledger writes back into Orders',
    'Orders → Payments → Ledger → Orders is a dependency cycle. A slow ledger write therefore holds open order requests.',
    () => {
      engine.setInteractionState({
        selectedNodeIds: ['orders', 'payments', 'ledger'],
        selectedEdgeIds: ['ledger-orders'],
        focusedNodeId: 'ledger',
        focusedEdgeId: null
      })
      engine.setViewport({ center: { x: 160, y: -20 }, zoom: 1.35 })
      notes.replace([
        {
          id: 'cycle',
          text: 'Cycle closes here',
          anchor: { type: 'node', id: 'ledger' },
          screenOffset: { x: 0, y: 48 }
        },
        {
          id: 'cycle-area',
          text: 'Commerce team area',
          anchor: { type: 'world', position: { x: 160, y: -160 } }
        }
      ])
    }
  )
  step(
    'without-commerce',
    'Platform path without Commerce',
    'With the Commerce team hidden, Events and Worker stay connected to the gateway. Background processing is not part of the checkout delay.',
    () => {
      engine.setViewFilters([hideTeamFilter('Commerce')])
      engine.setInteractionState({
        selectedNodeIds: ['queue', 'worker'],
        selectedEdgeIds: ['events-worker'],
        focusedNodeId: 'queue',
        focusedEdgeId: null
      })
      engine.setViewport({ center: { x: -160, y: 0 }, zoom: 1.15 })
      notes.replace([
        {
          id: 'platform',
          text: 'Still reachable without Commerce',
          anchor: { type: 'node', id: 'queue' },
          screenOffset: { x: 0, y: 48 }
        }
      ])
    }
  )
  return createInvestigationStory(engine, {
    title: 'Why checkout requests stall',
    dataset: { id: storyDatasetId, revision: originalRevision },
    steps
  })
}
