import {
  serveLayoutWorker,
  type LayoutWorkerScope
} from '@graphspotlight/layouts'

serveLayoutWorker(self as unknown as LayoutWorkerScope, ({ snapshot }) => ({
  positions: snapshot.nodes.map(({ id, key }, index) => ({
    id,
    key,
    position: { x: (index - (snapshot.nodes.length - 1) / 2) * 108, y: 0 }
  })),
  bounds: null
}))
