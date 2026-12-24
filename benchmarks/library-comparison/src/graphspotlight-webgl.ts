import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

import { mountGraphSpotlight } from './graphspotlight-shared'
import { runPage } from './page'

runPage(
  mountGraphSpotlight(() =>
    createGraphRenderer({
      renderer: 'webgl',
      worldEdgeStroke: { minPixels: 0 }
    })
  )
)
