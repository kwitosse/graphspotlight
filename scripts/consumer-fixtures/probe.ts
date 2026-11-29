import type { GraphEngine } from '@graphspotlight/engine'

export function inspect(engine: GraphEngine | null) {
  if (!engine) return { mounted: false, positions: [], nodeCount: 0 }
  const source = engine.snapshot()
  return {
    mounted: engine.getDiagnostics().runtime.mounted,
    nodeCount: source.nodes.length,
    positions: source.nodes.map(({ id, key, position }) => ({
      id,
      key,
      position
    }))
  }
}

declare global {
  interface Window {
    consumerFixture: {
      read(): ReturnType<typeof inspect>
      dispose(): void
    }
  }
}
