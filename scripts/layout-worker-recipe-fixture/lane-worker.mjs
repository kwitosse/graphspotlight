/* global self, setTimeout */
// App-owned custom layout Worker. Only compiled scalars arrive here; the
// business objects (with functions) stay on the main thread.
import { serveLayoutWorker } from '@graphspotlight/layouts'

serveLayoutWorker(self, async (input, control) => {
  const { gap, chunkDelayMs = 0, chunks = 1 } = input.options
  // Yield between chunks so a shared-Worker cancel can be observed.
  for (let chunk = 1; chunk < chunks; chunk++) {
    await new Promise((resolve) => setTimeout(resolve, chunkDelayMs))
    if (control.signal.aborted) throw new Error('lane layout stopped')
  }
  const lanes = new Map()
  const positions = input.snapshot.nodes.map((node) => {
    const lane = String(node.fields.lane)
    if (!lanes.has(lane)) lanes.set(lane, { column: lanes.size, row: 0 })
    const slot = lanes.get(lane)
    const position = { x: slot.column * gap, y: slot.row++ * gap }
    return { id: node.id, key: node.key, position }
  })
  return { positions, bounds: null }
})
