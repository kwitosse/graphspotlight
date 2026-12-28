import type { InternalGraphId } from '@graphspotlight/core'

import type { ViewEdgeProvenance, ViewNodeProvenance } from './view.js'

const noKeys = Object.freeze([]) as readonly []

export function sourceNodeProvenance(key: InternalGraphId): ViewNodeProvenance {
  return Object.freeze({
    kind: 'source',
    visibleKey: key,
    sourceNodeKeys: Object.freeze([key] as const),
    sourceEdgeKeys: noKeys
  })
}

export function sourceEdgeProvenance(key: InternalGraphId): ViewEdgeProvenance {
  return Object.freeze({
    kind: 'source',
    visibleKey: key,
    sourceNodeKeys: noKeys,
    sourceEdgeKeys: Object.freeze([key] as const)
  })
}
