import type { GraphViewAggregationError } from '@graphspotlight/engine'
import { inspectSemanticPublication } from './semantic-publishing.js'

export function legacyHandler(field: GraphViewAggregationError['field']) {
  switch (field) {
    case 'key':
    case 'weight':
    case undefined:
      return field
    default: {
      // @ts-expect-error The original exhaustive handler misses 'label'.
      const unhandled: never = field
      return unhandled
    }
  }
}

export function migratedHandler(field: GraphViewAggregationError['field']) {
  switch (field) {
    case 'key':
    case 'weight':
    case 'label':
    case undefined:
      return field
    default: {
      const unhandled: never = field
      return unhandled
    }
  }
}

export const inspectAggregation = () =>
  inspectSemanticPublication('aggregation', true)
