import { warnOnce } from '@graphspotlight/renderer/internal'

const flat = (what: string) =>
  `the map ${what}. It draws only on a flat map with north on top. Turn that off, for example with \`dragRotate: false\`, \`pitchWithRotate: false\` and \`touchPitch: false\`.`

const CAUSES: Readonly<Record<string, string>> = {
  bearing: flat('is rotated'),
  pitch: flat('is tilted'),
  roll: flat('is tilted'),
  terrain: 'the map shows terrain. It draws only on a flat map.',
  projection:
    'the map is a globe or has another projection. Use the projection "mercator".',
  'world-copies':
    '`worldPolicy` does not fit the map. "nearest" needs `renderWorldCopies: true`, and "single" needs `renderWorldCopies: false`. Without `worldPolicy`, it follows the map.',
  'surface-alignment':
    'its element does not cover the map exactly. Give it the style `position: absolute; inset: 0` inside `map.getContainer()`.',
  'surface-transform':
    'its element or a parent has a CSS transform. Remove the transform.',
  'unlisted-layer':
    'one of its layers is not made for maps. If it is, add its ID to `geoLayerIds`.',
  'route-point-budget':
    'the routes have too many points. Raise `presentationLimits.maxRoutePoints` or pass simpler routes.'
}

export function warnSuspended(reason: string): void {
  const cause = CAUSES[reason]
  if (cause) warnOnce(`does not show the graph on the map, because ${cause}`)
}
