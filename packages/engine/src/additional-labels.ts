import type { GraphId, GraphSnapshot } from '@graphspotlight/core'
import type {
  EdgeLabelPathAnchor,
  LabelStyleInput,
  ScreenPoint
} from '@graphspotlight/renderer'
import { rejectUnknownKeys } from '@graphspotlight/renderer/internal'

import { normalizeLabelStyle } from './style-rules.js'

export interface AdditionalLabel {
  readonly id: string
  readonly ownerType: 'node' | 'edge'
  readonly ownerId: GraphId
  readonly text: string
  readonly screenOffset?: ScreenPoint
  /**
   * Edge labels only: place relative to the rendered source/target end or the
   * middle. Mutually exclusive with `screenOffset`; layout artifacts still win.
   */
  readonly pathAnchor?: EdgeLabelPathAnchor
  readonly style?: LabelStyleInput
}
export interface AdditionalLabelReportEntry {
  readonly id: string
  readonly ownerType: 'node' | 'edge'
  readonly ownerId: GraphId
  /** Ownership availability; renderer visibility policy is a later stage. */
  readonly status: 'visible' | 'owner-missing' | 'owner-filtered'
}

export function normalizeAdditionalLabels(
  input: readonly AdditionalLabel[]
): readonly AdditionalLabel[] {
  if (!Array.isArray(input) || input.length > 10000)
    throw new TypeError(
      'additionalLabels must be an array of at most 10,000 labels.'
    )
  const ids = new Set<string>()
  for (let index = 0; index < input.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(input, index)
    if (!descriptor || descriptor.get || descriptor.set)
      throw new TypeError(
        'Additional labels must use a dense array without accessors.'
      )
  }
  return Object.freeze(
    input.map((value) => {
      plain(value, [
        'id',
        'ownerType',
        'ownerId',
        'text',
        'screenOffset',
        'pathAnchor',
        'style'
      ])
      if (
        typeof value.id !== 'string' ||
        !value.id.trim() ||
        /^(node|edge):/.test(value.id) ||
        ids.has(value.id)
      )
        throw new TypeError(
          'Additional label IDs must be unique nonblank strings outside node:/edge: namespaces.'
        )
      if (
        (value.ownerType !== 'node' && value.ownerType !== 'edge') ||
        !(
          typeof value.ownerId === 'string' ||
          (typeof value.ownerId === 'number' && Number.isFinite(value.ownerId))
        ) ||
        typeof value.text !== 'string'
      )
        throw new TypeError(
          'Additional labels require an owner type, valid owner ID and plain text.'
        )
      ids.add(value.id)
      let screenOffset: ScreenPoint | undefined
      if (value.screenOffset !== undefined) {
        plain(value.screenOffset, ['x', 'y'])
        if (
          !Number.isFinite(value.screenOffset.x) ||
          !Number.isFinite(value.screenOffset.y)
        )
          throw new TypeError('Additional label screen offsets must be finite.')
        screenOffset = Object.freeze({
          x: value.screenOffset.x,
          y: value.screenOffset.y
        })
      }
      let pathAnchor: EdgeLabelPathAnchor | undefined
      if (value.pathAnchor !== undefined) {
        plain(value.pathAnchor, ['position', 'distance', 'side'])
        const { position, distance, side } = value.pathAnchor
        if (
          value.ownerType !== 'edge' ||
          screenOffset !== undefined ||
          (position !== 'source' &&
            position !== 'center' &&
            position !== 'target') ||
          (side !== undefined &&
            side !== 'left' &&
            side !== 'right' &&
            side !== 'auto') ||
          (distance !== undefined &&
            (typeof distance !== 'number' ||
              !Number.isFinite(distance) ||
              distance < 0 ||
              distance > 100000))
        )
          throw new TypeError(
            'Additional label path anchors require an edge owner, no screenOffset, source/center/target, left/right/auto and a finite nonnegative distance.'
          )
        pathAnchor = Object.freeze({
          position,
          ...(distance === undefined ? {} : { distance }),
          ...(side === undefined ? {} : { side })
        })
      }
      let style: LabelStyleInput | undefined
      if (value.style !== undefined) {
        plain(value.style)
        style = normalizeLabelStyle(value.style)
        if (style.fontSize !== undefined && style.fontSize <= 0)
          throw new TypeError('Additional label font size must be positive.')
      }
      return Object.freeze({
        id: value.id,
        ownerType: value.ownerType,
        ownerId: value.ownerId,
        text: value.text,
        ...(screenOffset === undefined ? {} : { screenOffset }),
        ...(pathAnchor === undefined ? {} : { pathAnchor }),
        ...(style === undefined ? {} : { style })
      })
    })
  )
}

export function additionalLabelReport<N, E>(
  labels: readonly AdditionalLabel[],
  source: GraphSnapshot<N, E>,
  view: GraphSnapshot<N, E>
): readonly AdditionalLabelReportEntry[] {
  const sourceNodes = new Set(source.nodes.map((node) => node.id))
  const sourceEdges = new Set(source.edges.map((edge) => edge.id))
  const nodes = new Set(view.nodes.map((node) => node.id))
  const edges = new Set(view.edges.map((edge) => edge.id))
  return Object.freeze(
    labels.map((label) =>
      Object.freeze({
        id: label.id,
        ownerType: label.ownerType,
        ownerId: label.ownerId,
        status: (label.ownerType === 'node' ? nodes : edges).has(label.ownerId)
          ? ('visible' as const)
          : (label.ownerType === 'node' ? sourceNodes : sourceEdges).has(
                label.ownerId
              )
            ? ('owner-filtered' as const)
            : ('owner-missing' as const)
      })
    )
  )
}

function plain(value: unknown, fields?: readonly string[]): void {
  if (
    value === null ||
    typeof value !== 'object' ||
    (Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null) ||
    Object.values(Object.getOwnPropertyDescriptors(value)).some(
      (descriptor) => descriptor.get || descriptor.set
    ) ||
    Object.getOwnPropertySymbols(value).length > 0
  )
    throw new TypeError(
      'Additional label configuration must use plain objects without accessors.'
    )
  if (fields)
    rejectUnknownKeys('The configuration of an additional label', value, fields)
}
