import type { GraphId, InternalGraphId } from '@graphspotlight/core'

import type {
  LayoutGeometryProvenance,
  LayoutGeometrySnapshot,
  LayoutLabelGeometry,
  LayoutNodeGeometry,
  LayoutPadding,
  LayoutRevision,
  LayoutSize
} from './types.js'

const validatedSnapshots = new WeakSet<LayoutGeometrySnapshot>()

/** Read detached validated geometry for a consumer that will copy its fields. */
export function validatedGeometryForCopy(
  snapshot: LayoutGeometrySnapshot
): LayoutGeometrySnapshot {
  return validatedSnapshots.has(snapshot)
    ? snapshot
    : freezeLayoutGeometrySnapshot(snapshot)
}

/** Validate renderer-neutral measurements and return an isolated frozen copy. */
export function freezeLayoutGeometrySnapshot(
  snapshot: LayoutGeometrySnapshot
): LayoutGeometrySnapshot {
  if (!isRecord(snapshot) || snapshot.units !== 'world') {
    throw new TypeError('Layout geometry units must be "world".')
  }
  if (!Array.isArray(snapshot.nodes) || !Array.isArray(snapshot.labels)) {
    throw new TypeError('Layout geometry nodes and labels must be arrays.')
  }

  const nodeKeys = new Set<InternalGraphId>()
  const nodes = snapshot.nodes.map((node, index) => {
    const frozen = freezeNodeGeometry(node, index)
    if (nodeKeys.has(frozen.key)) {
      throw new Error(
        `Layout geometry contains duplicate node key ${JSON.stringify(frozen.key)}.`
      )
    }
    nodeKeys.add(frozen.key)
    return frozen
  })
  const labelIds = new Set<string>()
  const labels = snapshot.labels.map((label, index) => {
    const frozen = freezeLabelGeometry(label, index)
    if (labelIds.has(frozen.id)) {
      throw new Error(
        `Layout geometry contains duplicate label id ${JSON.stringify(frozen.id)}.`
      )
    }
    labelIds.add(frozen.id)
    return frozen
  })

  const validated: LayoutGeometrySnapshot = Object.freeze({
    units: 'world',
    provenance: freezeLayoutGeometryProvenance(snapshot.provenance),
    nodes: Object.freeze(nodes),
    labels: Object.freeze(labels)
  })
  validatedSnapshots.add(validated)
  return validated
}

export function freezeLayoutGeometryProvenance(
  provenance: LayoutGeometryProvenance
): LayoutGeometryProvenance {
  if (!isRecord(provenance)) {
    throw new TypeError('Layout geometry provenance must be an object.')
  }
  validateNonNegativeSafeInteger(
    provenance.graphVersion,
    'Layout geometry graph version'
  )
  validateRevision(provenance.styleRevision, 'Layout geometry style revision')
  validateRevision(
    provenance.metricsRevision,
    'Layout geometry metrics revision'
  )

  const view = provenance.view
  if (view !== undefined) {
    if (
      !isRecord(view) ||
      typeof view.id !== 'string' ||
      view.id.length === 0
    ) {
      throw new TypeError('Layout geometry view id must be a nonempty string.')
    }
    validateNonNegativeSafeInteger(view.version, 'Layout geometry view version')
  }

  return Object.freeze({
    graphVersion: provenance.graphVersion,
    ...(view === undefined
      ? {}
      : { view: Object.freeze({ id: view.id, version: view.version }) }),
    styleRevision: provenance.styleRevision,
    metricsRevision: provenance.metricsRevision
  })
}

function freezeNodeGeometry(
  value: LayoutNodeGeometry,
  index: number
): LayoutNodeGeometry {
  if (!isRecord(value)) {
    throw new TypeError(
      `Layout node geometry at index ${index} must be an object.`
    )
  }
  validateGraphId(value.id, `Layout node geometry at index ${index} id`)
  validateKey(value.key, `Layout node geometry at index ${index} key`)
  return Object.freeze({
    id: value.id,
    key: value.key,
    size: freezeSize(
      value.size,
      `Layout node geometry ${JSON.stringify(value.id)}`
    ),
    padding: freezePadding(
      value.padding,
      `Layout node geometry ${JSON.stringify(value.id)}`
    )
  })
}

function freezeLabelGeometry(
  value: LayoutLabelGeometry,
  index: number
): LayoutLabelGeometry {
  if (!isRecord(value)) {
    throw new TypeError(
      `Layout label geometry at index ${index} must be an object.`
    )
  }
  if (typeof value.id !== 'string' || value.id.length === 0) {
    throw new TypeError(
      `Layout label geometry at index ${index} id must be a nonempty string.`
    )
  }
  if (value.ownerType !== 'node' && value.ownerType !== 'edge') {
    throw new TypeError(
      `Layout label geometry ${JSON.stringify(value.id)} owner type must be "node" or "edge".`
    )
  }
  validateGraphId(
    value.ownerId,
    `Layout label geometry ${JSON.stringify(value.id)} owner id`
  )
  validateKey(
    value.ownerKey,
    `Layout label geometry ${JSON.stringify(value.id)} owner key`
  )
  return Object.freeze({
    id: value.id,
    ownerType: value.ownerType,
    ownerId: value.ownerId,
    ownerKey: value.ownerKey,
    size: freezeSize(
      value.size,
      `Layout label geometry ${JSON.stringify(value.id)}`
    ),
    padding: freezePadding(
      value.padding,
      `Layout label geometry ${JSON.stringify(value.id)}`
    )
  })
}

function freezeSize(value: LayoutSize, label: string): LayoutSize {
  if (!isRecord(value)) {
    throw new TypeError(`${label} size must be an object.`)
  }
  validateNonNegativeFinite(value.width, `${label} width`)
  validateNonNegativeFinite(value.height, `${label} height`)
  return Object.freeze({ width: value.width, height: value.height })
}

function freezePadding(value: LayoutPadding, label: string): LayoutPadding {
  if (!isRecord(value)) {
    throw new TypeError(`${label} padding must be an object.`)
  }
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    validateNonNegativeFinite(value[side], `${label} ${side} padding`)
  }
  return Object.freeze({
    top: value.top,
    right: value.right,
    bottom: value.bottom,
    left: value.left
  })
}

function validateRevision(value: LayoutRevision, label: string): void {
  if (typeof value === 'string') {
    if (value.length === 0) throw new TypeError(`${label} must not be empty.`)
    return
  }
  validateNonNegativeSafeInteger(value, label)
}

function validateNonNegativeSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer.`)
  }
}

function validateNonNegativeFinite(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a finite non-negative number.`)
  }
}

function validateGraphId(value: GraphId, label: string): void {
  if (
    typeof value !== 'string' &&
    (typeof value !== 'number' || !Number.isFinite(value))
  ) {
    throw new TypeError(`${label} must be a string or finite number.`)
  }
}

function validateKey(value: InternalGraphId, label: string): void {
  if (typeof value !== 'string') {
    throw new TypeError(`${label} must be a string.`)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Whether both describe the same graph, sizes and view. */
export function sameProvenance(
  a: LayoutGeometryProvenance,
  b: LayoutGeometryProvenance
): boolean {
  return (
    a.graphVersion === b.graphVersion &&
    a.styleRevision === b.styleRevision &&
    a.metricsRevision === b.metricsRevision &&
    a.view?.id === b.view?.id &&
    a.view?.version === b.view?.version
  )
}
