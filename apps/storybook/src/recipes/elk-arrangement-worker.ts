import ELK from 'elkjs/lib/elk.bundled.js'
import {
  serveElkLayoutRequests,
  type ElkWorkerScope
} from '@graphspotlight/layout-elk'

const scope = self as unknown as ElkWorkerScope
serveElkLayoutRequests(scope, new ELK())
