import { createMapLibreAdapter } from '@graphspotlight/adapter-maplibre/maplibre'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  exportGraphSvg,
  type GraphRenderer,
  type GraphRendererFrameCapability
} from '@graphspotlight/renderer'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

const canvas = new CanvasGraphRenderer()
createGraphEngine({ renderer: canvas })
exportGraphSvg(canvas)
createGraphEngine({ renderer: new WebGLGraphRenderer() })

const geo = createMapLibreAdapter({
  binding: { id: 'fixture', read: () => undefined }
})
createGraphEngine({ renderer: geo.renderer })

const staticRenderer = {
  mount() {},
  unmount() {},
  resize() {},
  render() {},
  pick: () => null
} satisfies GraphRenderer
const frame = {
  needsFrame: () => true,
  onError() {}
} satisfies GraphRendererFrameCapability

createGraphEngine({ renderer: staticRenderer })
createGraphEngine({ renderer: { ...staticRenderer, frame: undefined } })
createGraphEngine({ renderer: { ...staticRenderer, frame } })
