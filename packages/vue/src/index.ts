import { corePackageName, type PackageInfo } from '@graphora/core'
import { enginePackageName } from '@graphora/engine'
import { interactionsPackageName } from '@graphora/interactions'
import { layoutsPackageName } from '@graphora/layouts'
import { rendererPackageName } from '@graphora/renderer'

export {
  Graph,
  resolveInteractionOptions,
  type GraphCanvasClickEvent,
  type GraphEdgeClickEvent,
  type GraphExpose,
  type GraphHoverTarget,
  type GraphInstance,
  type GraphInteractionOptions,
  type GraphLongPressEvent,
  type GraphNodeClickEvent,
  type GraphNodeDragEvent,
  type GraphPointerEventBase,
  type GraphRendererFactory,
  type GraphSelectionInput,
  type GraphSelectionState,
  type GraphUpdatePolicy
} from './graph.js'
export {
  useGraphExtension,
  useGraphSelector,
  type GraphExtensionOptions,
  type GraphSelectorOptions
} from './composables.js'

export const vuePackageName = '@graphora/vue'

export const vuePackageInfo: PackageInfo = {
  name: vuePackageName,
  area: 'vue'
}

export const vuePackageDependencies = [
  corePackageName,
  enginePackageName,
  rendererPackageName,
  layoutsPackageName,
  interactionsPackageName
] as const
