/** Compiler-only public-contract fixture; this function is never invoked. */
import type { GraphSnapshot } from '@graphspotlight/core'
import type {
  GraphLayout,
  LayoutInput,
  LayoutOutputRequest,
  LayoutResult,
  LayoutRunContext
} from '@graphspotlight/layouts'
import {
  createAccessorLaneLayout,
  createMeasuredLaneLayout,
  createAsyncMeasuredLaneLayout
} from './custom-layouts.js'

interface Deployment {
  environment: string
  rolloutOrder: number
}
export function checkAuthorTypes(
  snapshot: LayoutInput<Deployment>,
  context: LayoutRunContext
): void {
  const options = {
    lane: (node: GraphSnapshot<Deployment>['nodes'][number]) =>
      node.data!.environment,
    order: (node: GraphSnapshot<Deployment>['nodes'][number]) =>
      node.data!.rolloutOrder
  }
  const legacy: GraphLayout<Deployment> = {
    name: 'one-argument',
    run(input: GraphSnapshot<Deployment>) {
      return { positions: [], bounds: input.bounds }
    }
  }
  const sync: LayoutResult = createAccessorLaneLayout(options).run(snapshot)
  const measured: LayoutResult = createMeasuredLaneLayout(options).run(
    snapshot,
    context
  )
  const asyncResult: Promise<LayoutResult> = createAsyncMeasuredLaneLayout(
    options,
    async () => {}
  ).run(snapshot, context)
  const view: string | undefined = snapshot.view?.id
  // @ts-expect-error Requests accept only ignore/if-supported/required.
  const badRequest: LayoutOutputRequest = { edgeRoutes: 'sometimes' }
  const badPosition: LayoutResult = {
    positions: [
      {
        id: '',
        key: '',
        position: {
          // @ts-expect-error Coordinates remain numbers in application-owned layouts.
          x: 'wrong',
          y: 0
        }
      }
    ],
    bounds: null
  }
  const badView: LayoutInput<Deployment> = {
    ...snapshot,
    view: {
      // @ts-expect-error A visible-view identifier remains a string.
      id: 9,
      version: 0
    }
  }
  void [
    legacy,
    sync,
    measured,
    asyncResult,
    view,
    badRequest,
    badPosition,
    badView
  ]
}
