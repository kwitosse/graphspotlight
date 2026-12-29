/** Apart from the scenes, because the test runner cannot load the packages. */
export const EXPORT_SCENE_NAMES = [
  'labels',
  'label-parts',
  'decorations',
  'lines',
  'overview',
  'groups',
  'cards',
  'edge-styles',
  'drawings'
] as const
export type ExportSceneName = (typeof EXPORT_SCENE_NAMES)[number]

/** WebGL has no layers and no custom visuals. */
export const CANVAS_ONLY: readonly ExportSceneName[] = [
  'groups',
  'cards',
  'edge-styles',
  'drawings'
]
