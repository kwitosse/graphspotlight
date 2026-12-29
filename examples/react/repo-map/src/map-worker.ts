import { createMap } from './map'

addEventListener(
  'message',
  ({ data }: MessageEvent<Parameters<typeof createMap>>) =>
    postMessage(createMap(...data))
)
