// The entry points for apps. The components load the code for `regionSelection`
// on demand. Here it is part of the call, so that a region can begin at once.
import type { Point } from '@graphspotlight/core'
import type { GraphRenderer, PickResult } from '@graphspotlight/renderer'
import {
  attachGraphInput as attachInput,
  type GraphDomInputHandle,
  type GraphDomInputOptions
} from './dom.js'
import {
  createGraphInputController as createController,
  type GraphInputController,
  type GraphInputControllerOptions,
  type GraphInputHost
} from './pointer-controller.js'
import { createRegionGesture } from './region-gesture.js'

/**
 * Adds mouse, touch and wheel input to an element: pan, zoom, select and drag.
 * `host` is usually the engine. Dispose the returned handle to remove the
 * listeners.
 */
export function attachGraphInput<N, E>(
  surface: HTMLElement,
  host: GraphInputHost<N, E>,
  renderer: Pick<
    GraphRenderer<N, E>,
    'pick' | 'getItemAnchor' | 'getItemAnchorResult'
  >,
  options: GraphDomInputOptions<N, E> = {}
): GraphDomInputHandle<N, E> {
  return attachInput(surface, host, renderer, options, createRegionGesture)
}

/** One pointer state machine, shared by native DOM and React adapters. */
export function createGraphInputController<N, E>(
  host: GraphInputHost<N, E>,
  renderer: { pick(point: Readonly<Point>): PickResult<N, E> | null },
  options: GraphInputControllerOptions<N, E> = {}
): GraphInputController {
  return createController(host, renderer, options, createRegionGesture)
}
