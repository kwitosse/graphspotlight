/// <reference lib="webworker" />
import ELK from 'elkjs/lib/elk.bundled.js'
import { serveElkLayoutRequests } from '@graphspotlight/layout-elk'

// The whole ELK engine lives in this module Worker; the page only exchanges
// plain ELK JSON graphs with it.
serveElkLayoutRequests(self, new ELK())
