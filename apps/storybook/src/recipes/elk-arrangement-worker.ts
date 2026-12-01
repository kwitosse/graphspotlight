import bundledElk from 'elkjs/lib/elk.bundled.js'
import type { ELK } from 'elkjs/lib/elk-api.js'
import {
  serveElkLayoutRequests,
  type ElkWorkerScope
} from '@graphspotlight/layout-elk'

const scope = self as unknown as ElkWorkerScope
// elkjs publishes a CommonJS constructor with ESM-shaped declarations.
if (typeof bundledElk !== 'function')
  throw new TypeError('The bundled ELK constructor is unavailable.')
const Elk = bundledElk as new () => ELK
serveElkLayoutRequests(scope, new Elk())
