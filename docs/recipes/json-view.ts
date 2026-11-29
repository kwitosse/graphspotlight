import { parseRawGraphJson } from '@graphspotlight/core'
import {
  captureSavedView,
  createGraphEngine,
  parseSavedView,
  restoreSavedView,
  type SavedViewFilterCodec
} from '@graphspotlight/engine'

// Application-owned allowlist: JSON never supplies executable predicates.
const codec: SavedViewFilterCodec = {
  id: 'app.exclude-node.v1',
  encode: () => ({ exclude: 'private' }),
  decode(config, descriptor) {
    if (
      config === null ||
      typeof config !== 'object' ||
      Array.isArray(config) ||
      Object.keys(config).length !== 1 ||
      !('exclude' in config) ||
      config.exclude !== 'private'
    )
      throw new TypeError('Unsupported exclude-node configuration')
    return {
      id: descriptor.id,
      kind: 'node-filter',
      predicate: (node) => node.id !== 'private'
    }
  }
}

/** Run after structural schema validation; the parser adds semantic checks. */
export function roundTripJsonView(json: string) {
  const graph = parseRawGraphJson(json)
  const engine = createGraphEngine({ graph })
  try {
    const configured = engine.setViewConfiguration(
      [
        {
          id: 'hide-private',
          kind: 'node-filter',
          predicate: (node) => node.id !== 'private'
        }
      ],
      undefined
    )
    if (!configured.ok) throw configured.error
    const options = {
      codecs: [codec],
      filterCodecIds: { 'hide-private': codec.id }
    }
    const captured = captureSavedView(engine, options)
    const serialized = JSON.stringify(captured)
    const parsed = parseSavedView(serialized)
    const restored = restoreSavedView(engine, parsed, options)
    return {
      serialized,
      restored,
      visibleIds: engine.viewSnapshot().nodes.map((node) => node.id)
    }
  } finally {
    engine.destroy()
  }
}
