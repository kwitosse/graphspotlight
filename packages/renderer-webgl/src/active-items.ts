import { nodeArea, type NodeLook, type PageArea } from './page-areas.js'
import { NODE_INSTANCE_FLOATS, PART_CODE } from './scene.js'
import {
  EDGE_INSTANCE_FLOATS,
  EDGE_KIND,
  sameBits,
  type InstanceRange,
  type SceneChanges,
  type WorldScene
} from './world-scene.js'

/** With more instances than this, a complete paint is about as fast. */
const MAX_INSTANCES = 20_000
/** For each area, all instances of the scene are looked through. */
const MAX_AREAS = 8
const NOTHING = new Float32Array(0)

/** The instances of a scene without some items. */
export interface SceneRuns {
  readonly nodes: readonly InstanceRange[]
  readonly edges: readonly InstanceRange[]
}

/** Instances to paint over an image of the scene. */
export interface ActiveInstances {
  readonly nodes: Float32Array
  readonly edges: Float32Array
  /** Whether the image shows an old look that these do not cover. */
  readonly uncovered: boolean
}

/**
 * Items that look different now than in the last complete image of the scene,
 * for example the hovered one, or a dragged node and its edges.
 */
export class ActiveItems {
  /** What the image shows of each item, by its place. */
  private readonly nodes = new Map<number, Float32Array>()
  private readonly edges = new Map<number, Float32Array>()

  get count(): number {
    return this.nodes.size + this.edges.size
  }

  nodePlaces(): Iterable<number> {
    return this.nodes.keys()
  }

  edgePlaces(): Iterable<number> {
    return this.edges.keys()
  }

  clear(): void {
    this.nodes.clear()
    this.edges.clear()
  }

  add(changes: SceneChanges): void {
    for (const kind of ['nodes', 'edges'] as const)
      for (const [place, look] of changes[kind])
        if (!this[kind].has(place)) this[kind].set(place, look)
  }

  /** Call this before the image is painted again without these items. */
  leaveOut(scene: WorldScene): SceneRuns {
    for (const looks of [this.nodes, this.edges])
      for (const place of looks.keys()) looks.set(place, NOTHING)
    return {
      nodes: scene.runsWithout('nodes', this.nodes.keys()),
      edges: scene.runsWithout('edges', this.edges.keys())
    }
  }

  /**
   * The parts of the page where the image shows an old look. Returns null if
   * these are not just a few nodes in their old places. Items that the image
   * left out do not count.
   */
  areas(scene: WorldScene, look: NodeLook): PageArea[] | null {
    for (const shown of this.edges.values()) if (shown.length > 0) return null
    const areas: PageArea[] = []
    for (const [place, shown] of this.nodes) {
      if (shown.length === 0) continue
      if (areas.length === MAX_AREAS) return null
      const now = scene.look('nodes', place)
      if (now.length > 0 && (now[0] !== shown[0] || now[1] !== shown[1]))
        return null
      areas.push(nodeArea([now, shown], look))
    }
    return areas
  }

  /** Call this before those areas of the image are painted again. */
  repair(scene: WorldScene): SceneRuns {
    for (const [place, shown] of this.nodes)
      if (shown.length > 0) this.nodes.delete(place)
    return this.leaveOut(scene)
  }

  /** Returns null if there are too many. */
  instances(scene: WorldScene): ActiveInstances | null {
    let uncovered = false
    const collect = (kind: 'nodes' | 'edges', floats: number) => {
      const looks: Float32Array[] = []
      let length = 0
      for (const place of scene.inPaintOrder(kind, this[kind].keys())) {
        const look = scene.look(kind, place),
          shown = this[kind].get(place)!
        if (sameBits(look, shown)) {
          this[kind].delete(place)
          continue
        }
        uncovered ||= !covers(look, shown, floats)
        looks.push(look)
        length += look.length
      }
      if (length / floats > MAX_INSTANCES) return null
      const result = new Float32Array(length)
      let at = 0
      for (const look of looks) {
        result.set(look, at)
        at += look.length
      }
      return result
    }
    const nodes = collect('nodes', NODE_INSTANCE_FLOATS)
    const edges = nodes && collect('edges', EDGE_INSTANCE_FLOATS)
    return edges && { nodes, edges, uncovered }
  }
}

/**
 * Whether an item hides its old look when it is painted over it. A new glow
 * comes first, so the last instances correspond to each other.
 */
function covers(
  look: Float32Array,
  shown: Float32Array,
  floats: number
): boolean {
  const skipped = look.length - shown.length
  if (skipped < 0) return false
  const isNode = floats === NODE_INSTANCE_FLOATS
  const colors = new Uint16Array(look.buffer, look.byteOffset, look.length * 2)
  for (let at = 0; at < shown.length; at += floats) {
    const now = skipped + at
    const same = (index: number) => look[now + index] === shown[at + index]
    const least = (index: number) => look[now + index] >= shown[at + index]
    if (isNode && look[now + 4] & PART_CODE) {
      // A badge can reach past the body, so nothing else hides it.
      for (let index = 0; index < floats; index++)
        if (!same(index)) return false
      continue
    }
    if (
      isNode
        ? !(
            [0, 1, 4].every(same) &&
            [2, 3, 5].every(least) &&
            look[now + 9] === 1 &&
            (look[now + 13] === 1 || look[now + 5] === 0)
          )
        : !(
            [0, 1, 2, 3].every(same) &&
            // A wider line can end earlier under its arrow, which hides that.
            (same(5) ||
              (Math.min(look[now + 5], shown[at + 5]) >= 0 &&
                Math.max(look[now + 5], shown[at + 5]) < EDGE_KIND.triangle)) &&
            least(4) &&
            colors[(now + EDGE_INSTANCE_FLOATS) * 2 - 1] === 65_535
          )
    )
      return false
  }
  return true
}
