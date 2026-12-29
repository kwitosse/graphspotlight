import type { RenderSnapshot } from './contract.js'
import type { EdgeMarkerGeometry } from './edge-decorations.js'
import {
  createEdgeShaper,
  edgeLane,
  type EdgePathGeometry
} from './edge-geometry.js'
import {
  recordChanges,
  recordPlaces,
  type RecordChanges
} from './record-changes.js'
import { createScreenProjector, type ScreenPoint } from './viewport.js'

export interface ScreenBounds {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

/** Many rectangles as plain numbers, a quarter of the size of objects. */
export class ScreenBoxes {
  /** Left, top, right and bottom of each one. */
  readonly sides: Float64Array

  constructor(readonly length: number) {
    this.sides = new Float64Array(length * 4)
  }

  static from(boxes: readonly ScreenBounds[]): ScreenBoxes {
    const result = new ScreenBoxes(boxes.length)
    boxes.forEach((box, index) => result.set(index, box))
    return result
  }

  set(index: number, { minX, minY, maxX, maxY }: ScreenBounds): void {
    this.write(index, minX, minY, maxX, maxY)
  }

  write(
    index: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    const { sides } = this
    const at = index * 4
    sides[at] = minX
    sides[at + 1] = minY
    sides[at + 2] = maxX
    sides[at + 3] = maxY
  }

  at(index: number): ScreenBounds {
    const { sides } = this
    const at = index * 4
    return {
      minX: sides[at],
      minY: sides[at + 1],
      maxX: sides[at + 2],
      maxY: sides[at + 3]
    }
  }

  /** Whether a rectangle, grown by `margin`, touches the page. */
  shows(index: number, width: number, height: number, margin = 0): boolean {
    const { sides } = this
    const at = index * 4
    return (
      sides[at + 2] >= -margin &&
      sides[at + 3] >= -margin &&
      sides[at] <= width + margin &&
      sides[at + 1] <= height + margin
    )
  }
}

/** More raised edges than this are looked up in an index of all edges. */
const MAX_SEARCHED = 64

type Edges = RecordChanges<{ readonly key: string }>

/**
 * Finds the place of an edge in the base of its array. Readers mostly go
 * through all edges in painted order, which needs no index.
 */
class EdgePlaces {
  private last = -1

  constructor(private readonly edges: Edges) {}

  find(key: string): number | undefined {
    const { base, raised } = this.edges
    const { last } = this
    for (const place of [last + 1, last, 0])
      if (base[place]?.key === key) return (this.last = place)
    if (raised.length <= MAX_SEARCHED) {
      const isRaised = raised.find((place) => base[place].key === key)
      if (isRaised !== undefined) return isRaised
      // The painted order leaves out the raised ones.
      for (let place = last + 2; place <= last + 1 + raised.length; place++)
        if (base[place]?.key === key) return (this.last = place)
    }
    const place = recordPlaces(this.edges).get(key)
    if (place !== undefined) this.last = place
    return place
  }
}

/** Something about edges, by their key or by their place in the base. */
abstract class EdgeTable<Value> implements ReadonlyMap<string, Value> {
  /** What does not fit into numbers, by place. */
  protected readonly others = new Map<number, Value>()

  constructor(
    protected readonly edges: Edges,
    protected readonly places: EdgePlaces
  ) {}

  abstract at(place: number): Value | undefined

  /** The place of an edge in the base of its array. */
  placeOf(key: string): number | undefined {
    return this.places.find(key)
  }

  get(key: string): Value | undefined {
    const place = this.places.find(key)
    return place === undefined ? undefined : this.at(place)
  }

  has(key: string): boolean {
    return this.get(key) !== undefined
  }

  get size(): number {
    return [...this.keys()].length
  }

  *entries(): Generator<[string, Value], undefined> {
    const { base } = this.edges
    for (let place = 0; place < base.length; place++) {
      const value = this.at(place)
      if (value !== undefined) yield [base[place].key, value]
    }
  }

  *keys(): Generator<string, undefined> {
    for (const [key] of this.entries()) yield key
  }

  *values(): Generator<Value, undefined> {
    for (const [, value] of this.entries()) yield value
  }

  [Symbol.iterator](): Generator<[string, Value], undefined> {
    return this.entries()
  }

  forEach(
    visit: (value: Value, key: string, map: ReadonlyMap<string, Value>) => void
  ): void {
    for (const [key, value] of this) visit(value, key, this)
  }
}

/**
 * The same shapes as `resolveEdgeGeometries`. Straight lines, by far the most
 * common ones, are four numbers each instead of five objects.
 */
export class EdgeShapes extends EdgeTable<EdgePathGeometry> {
  /** Both ends of each straight line. NaN for all other shapes. */
  readonly lines: Float64Array
  /** Where the center of the source node is on the page. */
  private readonly centerOf: (place: number) => ScreenPoint

  constructor(snapshot: RenderSnapshot) {
    const edges = recordChanges(snapshot.edges)
    super(edges, new EdgePlaces(edges))
    const { edgeAt, shapeAt, writeLine } = createEdgeShaper(snapshot)
    const project = createScreenProjector(snapshot.viewport)
    this.centerOf = (place) => project(edgeAt(place).sourcePoint)
    const count = edges.base.length
    const lines = (this.lines = new Float64Array(count * 4))
    for (let place = 0; place < count; place++) {
      if (writeLine(place, lines)) continue
      const shape = shapeAt(place)
      if (
        shape.kind === 'line' &&
        !edgeLane(shape) &&
        !Number.isNaN(shape.source.x)
      ) {
        const at = place * 4
        lines[at] = shape.source.x
        lines[at + 1] = shape.source.y
        lines[at + 2] = shape.target.x
        lines[at + 3] = shape.target.y
      } else {
        lines.fill(NaN, place * 4, place * 4 + 4)
        this.others.set(place, shape)
      }
    }
  }

  at(place: number): EdgePathGeometry | undefined {
    const { lines } = this
    const at = place * 4
    const x = lines[at]
    if (!(at < lines.length) || Number.isNaN(x)) return this.others.get(place)
    const y = lines[at + 1],
      toX = lines[at + 2],
      toY = lines[at + 3]
    return {
      kind: 'line',
      source: { x, y },
      target: { x: toX, y: toY },
      arrowFrom: this.centerOf(place),
      label: { x: (x + toX) / 2, y: (y + toY) / 2 }
    }
  }

  isLine(place: number): boolean {
    return !Number.isNaN(this.lines[place * 4])
  }

  /** The kind of a shape without building it. */
  kindAt(place: number): EdgePathGeometry['kind'] | undefined {
    return Number.isNaN(this.lines[place * 4])
      ? this.others.get(place)?.kind
      : 'line'
  }

  /** An empty table for the markers of the same edges. */
  createMarkers(): EdgeMarkers {
    return new EdgeMarkers(this.edges, this.places)
  }
}

/** The markers of all edges that have some. One arrowhead is six numbers. */
export class EdgeMarkers extends EdgeTable<readonly EdgeMarkerGeometry[]> {
  /** The corners of a single arrowhead at the target, the tip first. */
  private heads: Float64Array | undefined

  /** Whether `at` finds something, without building it. */
  hasAt(place: number): boolean {
    return this.headsWith(place) !== undefined || this.others.has(place)
  }

  set(place: number, markers: readonly EdgeMarkerGeometry[]): void {
    const [marker] = markers
    if (
      markers.length > 1 ||
      marker.kind !== 'polygon' ||
      marker.shape !== 'triangle' ||
      marker.endpoint !== 'end'
    ) {
      this.others.set(place, markers)
      return
    }
    const [tip, left, right] = marker.points
    this.setHead(place, tip, left, right)
  }

  /** A single arrowhead at the target. */
  setHead(
    place: number,
    tip: ScreenPoint,
    left: ScreenPoint,
    right: ScreenPoint
  ): void {
    const heads = (this.heads ??= new Float64Array(
      this.edges.base.length * 6
    ).fill(NaN))
    const at = place * 6
    heads[at] = tip.x
    heads[at + 1] = tip.y
    heads[at + 2] = left.x
    heads[at + 3] = left.y
    heads[at + 4] = right.x
    heads[at + 5] = right.y
  }

  /** The numbers of `setHead`, or undefined if this edge has no such marker. */
  headsWith(place: number): Float64Array | undefined {
    const { heads } = this
    return heads && !Number.isNaN(heads[place * 6]) ? heads : undefined
  }

  at(place: number): readonly EdgeMarkerGeometry[] | undefined {
    const { heads } = this
    if (!heads || Number.isNaN(heads[place * 6])) return this.others.get(place)
    const at = place * 6
    const x = heads[at],
      y = heads[at + 1],
      leftX = heads[at + 2],
      leftY = heads[at + 3],
      rightX = heads[at + 4],
      rightY = heads[at + 5]
    const tip = { x, y }
    return [
      {
        endpoint: 'end',
        shape: 'triangle',
        tip,
        kind: 'polygon',
        points: [tip, { x: leftX, y: leftY }, { x: rightX, y: rightY }],
        bounds: {
          minX: Math.min(x, leftX, rightX),
          minY: Math.min(y, leftY, rightY),
          maxX: Math.max(x, leftX, rightX),
          maxY: Math.max(y, leftY, rightY)
        }
      }
    ]
  }
}
