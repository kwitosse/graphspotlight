import type { RawGraph } from '@graphspotlight/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'
import type {
  GraphViewFilter,
  GraphViewGroup,
  SavedViewFilterCodec,
  SavedViewOptions
} from '@graphspotlight/engine'

/** Fictional service map: three group levels, one empty group. */
export interface ScopeService {
  readonly deprecated: boolean
}

const service = (
  id: string,
  label: string,
  x: number,
  y: number,
  deprecated = false
) => ({ id, label, position: { x, y }, data: { deprecated } })

export function groupScopeGraph(): RawGraph<ScopeService, unknown> {
  return {
    nodes: [
      service('pay-api', 'Payments API', 0, 0),
      service('ledger', 'Ledger', 140, 40),
      service('fraud', 'Fraud check', 60, 140),
      service('pay-legacy', 'Payments v1', 180, 160, true),
      service('auth', 'Auth', 420, 0),
      service('sessions', 'Sessions', 540, 80),
      service('warehouse', 'Warehouse', 420, 220),
      service('etl', 'ETL jobs', 560, 260),
      service('web', 'Web shop', -380, 0),
      service('checkout', 'Checkout', -240, 80),
      service('search', 'Search', -380, 220),
      service('monitor', 'Monitoring', 140, -260),
      service('pager', 'Paging', 300, -260)
    ],
    edges: [
      { id: 'web>checkout', source: 'web', target: 'checkout' },
      { id: 'web>search', source: 'web', target: 'search' },
      { id: 'checkout>pay-api', source: 'checkout', target: 'pay-api' },
      { id: 'checkout>auth', source: 'checkout', target: 'auth' },
      { id: 'pay-api>ledger', source: 'pay-api', target: 'ledger' },
      { id: 'pay-api>fraud', source: 'pay-api', target: 'fraud' },
      { id: 'pay-api>auth', source: 'pay-api', target: 'auth' },
      { id: 'pay-legacy>ledger', source: 'pay-legacy', target: 'ledger' },
      { id: 'auth>sessions', source: 'auth', target: 'sessions' },
      { id: 'ledger>etl', source: 'ledger', target: 'etl' },
      { id: 'etl>warehouse', source: 'etl', target: 'warehouse' },
      { id: 'monitor>pay-api', source: 'monitor', target: 'pay-api' },
      { id: 'monitor>auth', source: 'monitor', target: 'auth' },
      { id: 'monitor>pager', source: 'monitor', target: 'pager' }
    ]
  }
}

const groupStyle = {
  [GRAPHORA_STYLE_ATTRIBUTE]: {
    fill: '#e2edff',
    stroke: '#2855bb',
    strokeWidth: 2,
    shape: 'square',
    radius: 26
  }
}

/** Collapsed groups draw as amber squares so they read as enterable. */
export const groupScopeGroups: readonly GraphViewGroup[] = [
  { id: 'company', label: 'Company', attributes: groupStyle },
  {
    id: 'platform',
    label: 'Platform',
    parentId: 'company',
    attributes: groupStyle
  },
  {
    id: 'payments',
    label: 'Payments',
    parentId: 'platform',
    nodeIds: ['pay-api', 'ledger', 'fraud', 'pay-legacy'],
    attributes: groupStyle
  },
  {
    id: 'identity',
    label: 'Identity',
    parentId: 'platform',
    nodeIds: ['auth', 'sessions'],
    attributes: groupStyle
  },
  {
    id: 'data',
    label: 'Data',
    parentId: 'platform',
    nodeIds: ['warehouse', 'etl'],
    attributes: groupStyle
  },
  {
    id: 'storefront',
    label: 'Storefront',
    parentId: 'company',
    nodeIds: ['web', 'checkout', 'search'],
    attributes: groupStyle
  },
  {
    id: 'labs',
    label: 'Labs (empty)',
    parentId: 'company',
    attributes: groupStyle
  },
  {
    id: 'operations',
    label: 'Operations',
    nodeIds: ['monitor', 'pager'],
    attributes: groupStyle
  }
]

/** Application filter: a plain, JSON-describable predicate. */
export const hideDeprecatedFilter: GraphViewFilter<ScopeService, unknown> = {
  id: 'hide-deprecated',
  kind: 'node-filter',
  predicate: (node) => node.data?.deprecated !== true
}

const hideDeprecatedCodec: SavedViewFilterCodec<ScopeService, unknown> = {
  id: 'example.hide-deprecated.v1',
  encode: () => ({ version: 1 }),
  decode: (config, descriptor) => {
    if (
      descriptor.id !== hideDeprecatedFilter.id ||
      !config ||
      typeof config !== 'object' ||
      Array.isArray(config) ||
      (config as { version?: unknown }).version !== 1
    )
      throw new TypeError('Unknown hide-deprecated filter configuration.')
    return hideDeprecatedFilter
  }
}

export const groupScopeFilterOptions: SavedViewOptions<ScopeService, unknown> =
  {
    codecs: [hideDeprecatedCodec],
    filterCodecIds: { [hideDeprecatedFilter.id]: hideDeprecatedCodec.id }
  }

export const groupScopeTheme = {
  backgroundColor: '#f8fafc',
  node: { fill: '#d5f3ec', stroke: '#0b7566', radius: 18, strokeWidth: 2 },
  edge: { stroke: '#64748b', strokeWidth: 1.5 },
  label: { fontSize: 13 }
}
