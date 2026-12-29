import type { RenderSnapshot } from './contract.js'
import type { NodeEntry, ResolvedCanvasVisuals } from './custom-visuals.js'
import type { ScreenBounds } from './spatial-scene.js'

/**
 * A snapshot that notices when a callback looks at other items than its own.
 * Until then, one object stands for all snapshots, so that the drawings of
 * unchanged nodes can stay from frame to frame.
 */
export class SharedSnapshot<N, E> {
  independent = true
  private current!: RenderSnapshot<N, E>
  private readonly view = Object.freeze(
    Object.defineProperties(
      {},
      Object.fromEntries(
        (
          [
            ...['viewport', 'displayDetail', 'theme'],
            ...['nodes', 'edges', 'labels', 'interaction'],
            ...['version', 'sourceVersion', 'view', 'blend']
          ] as (keyof RenderSnapshot)[]
        ).map((key, index) => [
          key,
          {
            enumerable: true,
            get: () => {
              if (index > 2) this.independent = false
              return this.current[key]
            }
          }
        ])
      )
    )
  ) as RenderSnapshot<N, E>

  show(snapshot: RenderSnapshot<N, E>): RenderSnapshot<N, E> {
    this.current = snapshot
    return this.view
  }
}

export function createSharedSnapshot<N, E>(): SharedSnapshot<N, E> {
  return new SharedSnapshot()
}

/** The drawings of the last paint, if unchanged nodes look the same now. */
export function keptDrawings<N, E>(
  last: {
    readonly snapshot: RenderSnapshot<N, E>
    readonly visuals: ResolvedCanvasVisuals<N, E>
  },
  after: RenderSnapshot<N, E>
): ReadonlyMap<string, NodeEntry<N, E>> | undefined {
  const { snapshot: before, visuals } = last
  const a = before.viewport,
    b = after.viewport
  return visuals.moving.length === 0 &&
    a.zoom === b.zoom &&
    a.center.x === b.center.x &&
    a.center.y === b.center.y &&
    a.width === b.width &&
    a.height === b.height &&
    [before, after].every(({ displayDetail: detail }) =>
      [
        detail?.nodeVisuals ?? detail?.nodeLabels,
        detail?.edgeVisuals ?? detail?.edgeLabels
      ].every((level) => (level ?? 'all') === 'all')
    ) &&
    // The engine resolves the theme again for every frame.
    (before.theme === after.theme ||
      JSON.stringify(before.theme) === JSON.stringify(after.theme))
    ? visuals.nodes
    : undefined
}

/** The parts of the page where the drawings of two paints differ. */
export function changedDrawings<N, E>(
  before: ResolvedCanvasVisuals<N, E>,
  after: ResolvedCanvasVisuals<N, E>,
  boundsOf: (entry: NodeEntry<N, E>) => ScreenBounds | null
): readonly ScreenBounds[] {
  const changed: NodeEntry<N, E>[] = []
  for (const [key, entry] of after.nodes) {
    const old = before.nodes.get(key)
    if (old === entry) continue
    changed.push(entry)
    if (old) changed.push(old)
  }
  for (const [key, entry] of before.nodes)
    if (!after.nodes.has(key)) changed.push(entry)
  return changed.map(boundsOf).filter((bounds) => bounds !== null)
}
