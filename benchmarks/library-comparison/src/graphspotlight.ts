import { CanvasGraphRenderer } from '@graphspotlight/renderer'

import { mountGraphSpotlight } from './graphspotlight-shared'
import { runPage } from './page'

// Edge widths scale with zoom, as in the other libraries.
runPage(
  mountGraphSpotlight(
    () => new CanvasGraphRenderer({ worldEdgeStroke: { minPixels: 0 } })
  )
)
