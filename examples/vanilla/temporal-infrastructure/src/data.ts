import type { TemporalEvent } from '../../../shared/temporal-window.js'

/**
 * Synthetic fibre backbone of the fictional town "Nordhafen", 2018-2026.
 * Every date is UTC unless the record carries an explicit offset. A few
 * records are deliberately broken so the example shows how missing, ambiguous
 * and invalid times are reported instead of silently guessed.
 */
export type SiteKind = 'pop' | 'cabinet' | 'datacentre'
export interface Site {
  readonly id: string
  readonly name: string
  readonly kind: SiteKind
  readonly x: number
  readonly y: number
  readonly validFrom?: string | null
  readonly validTo?: string | null
  readonly note?: string
}
export interface Link {
  readonly id: string
  readonly source: string
  readonly target: string
  readonly kind: 'backbone' | 'feeder'
  readonly validFrom?: string | null
  readonly validTo?: string | null
  readonly note?: string
}

export const sites: readonly Site[] = [
  {
    id: 'pop-north',
    name: 'POP North',
    kind: 'pop',
    x: 0,
    y: -170,
    validFrom: '2018-01-01'
  },
  {
    id: 'pop-south',
    name: 'POP South',
    kind: 'pop',
    x: -230,
    y: 60,
    validFrom: '2019-06-01'
  },
  {
    id: 'pop-harbour',
    name: 'POP Harbour',
    kind: 'pop',
    x: 230,
    y: 60,
    validFrom: '2021-03-01'
  },
  {
    id: 'dc-west',
    name: 'Data centre West',
    kind: 'datacentre',
    x: -260,
    y: -190,
    validFrom: '2018-01-01',
    validTo: '2025-06-30'
  },
  {
    id: 'dc-east',
    name: 'Data centre East',
    kind: 'datacentre',
    x: 300,
    y: -150,
    validFrom: '2024-10-01'
  },
  {
    id: 'cab-a1',
    name: 'Cabinet A1',
    kind: 'cabinet',
    x: 120,
    y: -300,
    validFrom: '2018-04-01',
    validTo: '2022-03-15T06:00:00Z',
    note: 'Replaced by A2 at 06:00 UTC on 15 March 2022.'
  },
  {
    id: 'cab-a2',
    name: 'Cabinet A2',
    kind: 'cabinet',
    x: 200,
    y: -280,
    validFrom: '2022-03-15T06:00:00Z',
    note: 'Takes over from A1 at exactly the same instant.'
  },
  {
    id: 'cab-b1',
    name: 'Cabinet B1',
    kind: 'cabinet',
    x: -120,
    y: -300,
    validFrom: '2018-09-01'
  },
  {
    id: 'cab-c1',
    name: 'Cabinet C1',
    kind: 'cabinet',
    x: -380,
    y: 200,
    validFrom: '2019-11-01',
    validTo: '2024-01-01'
  },
  {
    id: 'cab-e1',
    name: 'Cabinet E1',
    kind: 'cabinet',
    x: -110,
    y: 230,
    validFrom: '2020-02-01T00:00:00+01:00',
    note: 'Recorded in local winter time (+01:00); stored as 31 Jan 2020 23:00 UTC.'
  },
  {
    id: 'cab-d1',
    name: 'Cabinet D1',
    kind: 'cabinet',
    x: 380,
    y: 210,
    validFrom: '2023-05-10'
  },
  {
    id: 'cab-k7',
    name: 'Cabinet K7',
    kind: 'cabinet',
    x: 140,
    y: 240,
    note: 'Commissioning date missing in the asset register.'
  },
  {
    id: 'cab-x9',
    name: 'Cabinet X9',
    kind: 'cabinet',
    x: -330,
    y: -40,
    validFrom: '2021-05-01T08:00',
    note: 'Local time without zone: ambiguous, so not placed in time.'
  }
]

export const links: readonly Link[] = [
  {
    id: 'north-south',
    source: 'pop-north',
    target: 'pop-south',
    kind: 'backbone',
    validFrom: '2019-06-01'
  },
  {
    id: 'north-harbour',
    source: 'pop-north',
    target: 'pop-harbour',
    kind: 'backbone',
    validFrom: '2021-03-01'
  },
  {
    id: 'south-harbour',
    source: 'pop-south',
    target: 'pop-harbour',
    kind: 'backbone',
    validFrom: '2022-01-15'
  },
  {
    id: 'north-dc-west',
    source: 'pop-north',
    target: 'dc-west',
    kind: 'backbone',
    validFrom: '2018-01-01',
    validTo: '2025-06-30'
  },
  {
    id: 'south-dc-east',
    source: 'pop-south',
    target: 'dc-east',
    kind: 'backbone',
    validFrom: '2024-10-01'
  },
  {
    id: 'harbour-dc-east',
    source: 'pop-harbour',
    target: 'dc-east',
    kind: 'backbone',
    validFrom: '2025-01-20'
  },
  {
    id: 'north-a1',
    source: 'pop-north',
    target: 'cab-a1',
    kind: 'feeder',
    validFrom: '2018-04-01',
    note: 'Never closed in the register; it ends with Cabinet A1 (clipped).'
  },
  {
    id: 'north-a2',
    source: 'pop-north',
    target: 'cab-a2',
    kind: 'feeder',
    validFrom: '2022-03-15T06:00:00Z'
  },
  {
    id: 'north-b1',
    source: 'pop-north',
    target: 'cab-b1',
    kind: 'feeder',
    validFrom: '2018-09-01'
  },
  {
    id: 'south-c1',
    source: 'pop-south',
    target: 'cab-c1',
    kind: 'feeder',
    validFrom: '2019-11-01',
    validTo: '2024-01-01'
  },
  {
    id: 'south-e1',
    source: 'pop-south',
    target: 'cab-e1',
    kind: 'feeder',
    validFrom: '2020-02-01T00:00:00+01:00'
  },
  {
    id: 'harbour-d1',
    source: 'pop-harbour',
    target: 'cab-d1',
    kind: 'feeder',
    validFrom: '2023-05-10'
  },
  {
    id: 'harbour-k7',
    source: 'pop-harbour',
    target: 'cab-k7',
    kind: 'feeder',
    validFrom: '2021-06-01'
  },
  {
    id: 'south-x9',
    source: 'pop-south',
    target: 'cab-x9',
    kind: 'feeder',
    validFrom: '2021-05-01'
  },
  {
    id: 'b1-ring',
    source: 'cab-b1',
    target: 'cab-a1',
    kind: 'feeder',
    validFrom: '2020-07-01',
    validTo: '2019-12-31',
    note: 'End before start: empty interval.'
  },
  {
    id: 'a1-d1',
    source: 'cab-a1',
    target: 'cab-d1',
    kind: 'feeder',
    validFrom: '2023-06-01',
    note: 'A1 was gone before D1 existed: no common lifetime.'
  },
  {
    id: 'c1-a2',
    source: 'cab-c1',
    target: 'cab-a2',
    kind: 'feeder',
    validFrom: '2022-04-01',
    validTo: '2023-02-30',
    note: 'Impossible calendar date.'
  }
]

export interface InfrastructureEvent extends TemporalEvent {
  readonly kind: 'change' | 'fault'
}

export const events: readonly InfrastructureEvent[] = [
  {
    id: 'ev-south',
    at: '2019-06-01T00:00:00Z',
    label: 'POP South commissioned',
    itemType: 'node',
    itemId: 'pop-south',
    kind: 'change'
  },
  {
    id: 'ev-harbour',
    at: '2021-03-01T00:00:00Z',
    label: 'POP Harbour commissioned',
    itemType: 'node',
    itemId: 'pop-harbour',
    kind: 'change'
  },
  {
    id: 'ev-a2',
    at: '2022-03-15T06:00:00Z',
    label: 'Cabinet A1 replaced by A2',
    itemType: 'node',
    itemId: 'cab-a2',
    kind: 'change'
  },
  {
    id: 'ev-cut',
    at: '2023-08-14T13:20:00Z',
    label: 'Fibre cut on feeder South–C1',
    itemType: 'edge',
    itemId: 'south-c1',
    kind: 'fault'
  },
  {
    id: 'ev-c1',
    at: '2024-01-01T00:00:00Z',
    label: 'Cabinet C1 decommissioned',
    itemType: 'node',
    itemId: 'cab-c1',
    kind: 'change'
  },
  {
    id: 'ev-east',
    at: '2024-10-01T00:00:00Z',
    label: 'Data centre East online',
    itemType: 'node',
    itemId: 'dc-east',
    kind: 'change'
  },
  {
    id: 'ev-lit',
    at: '2025-01-20T00:00:00Z',
    label: 'Harbour–East link lit',
    itemType: 'edge',
    itemId: 'harbour-dc-east',
    kind: 'change'
  },
  {
    id: 'ev-west',
    at: '2025-06-30T00:00:00Z',
    label: 'Data centre West closed',
    itemType: 'node',
    itemId: 'dc-west',
    kind: 'change'
  }
]

/** Graph records keep the raw time strings; the recipe parses them. */
export function infrastructureGraph() {
  const attributes = (item: Site | Link) => ({
    kind: item.kind,
    ...(item.validFrom === undefined ? {} : { validFrom: item.validFrom }),
    ...(item.validTo === undefined ? {} : { validTo: item.validTo }),
    ...(item.note === undefined ? {} : { note: item.note })
  })
  return {
    nodes: sites.map((site) => ({
      id: site.id,
      label: site.name,
      position: { x: site.x, y: site.y },
      attributes: attributes(site)
    })),
    edges: links.map((link) => ({
      id: link.id,
      source: link.source,
      target: link.target,
      attributes: attributes(link)
    }))
  }
}

/** Fixed default so the first view is reproducible (not "now"). */
export const defaultInstant = '2023-08-14T13:20:00Z'
export const timelineStart = '2018-01-01T00:00:00Z'
export const timelineEnd = '2026-01-01T00:00:00Z'
