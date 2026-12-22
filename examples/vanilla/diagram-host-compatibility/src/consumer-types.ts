import {
  createDiagramTools,
  type DiagramToolsController,
  type DiagramToolsOptions,
  type LegacyDiagramToolsController,
  type LegacyDiagramToolsOptions
} from '@graphspotlight/editing'

type Surface = Pick<DiagramToolsOptions, 'renderer' | 'container'>

export function checkModernConsumer(surface: Surface) {
  const options: DiagramToolsOptions = {
    ...surface,
    rectangles: {},
    onCancel({ reason }) {
      switch (reason) {
        case 'escape':
        case 'pointer-cancel':
        case 'disabled':
        case 'source-change':
          return
        default: {
          const exhaustive: never = reason
          return exhaustive
        }
      }
    }
  }
  const controller = createDiagramTools(options)
  const size = { width: 120, height: 60 }
  const args: Parameters<DiagramToolsController['resizeRectangle']> = [
    'card',
    size,
    'ne'
  ]
  const throughFactory: Parameters<
    ReturnType<typeof createDiagramTools>['resizeRectangle']
  > = ['card', size]
  controller.resizeRectangle(...args)
  controller.resizeRectangle(...throughFactory)
  // @ts-expect-error The modern controller takes an absolute size.
  controller.resizeRectangle('card', 'east', { x: 12, y: 0 })
  // @ts-expect-error Graph replacement uses source-change in modern mode.
  options.onCancel?.({ kind: 'resize', reason: 'graph-updated' })
  const mixed = { ...surface, rectangles: {}, resizeRectangles: true }
  // @ts-expect-error The two rectangle modes are mutually exclusive.
  createDiagramTools(mixed)
}

export function checkLegacyConsumer(surface: Surface) {
  const options: LegacyDiagramToolsOptions = {
    ...surface,
    resizeRectangles: { aspectRatio: 'initial' },
    onCancel({ reason }) {
      switch (reason) {
        case 'escape':
        case 'pointer-cancel':
        case 'disabled':
        case 'graph-updated':
          return
        default: {
          const exhaustive: never = reason
          return exhaustive
        }
      }
    }
  }
  const controller = createDiagramTools(options)
  const args: Parameters<LegacyDiagramToolsController['resizeRectangle']> = [
    'card',
    'east',
    { x: 12, y: 0 }
  ]
  controller.resizeRectangle(...args)
  // @ts-expect-error The legacy controller takes a named handle and delta.
  controller.resizeRectangle('card', { width: 120, height: 60 }, 'ne')
  // @ts-expect-error Graph replacement uses graph-updated in legacy mode.
  options.onCancel?.({ kind: 'resize', reason: 'source-change' })
}
