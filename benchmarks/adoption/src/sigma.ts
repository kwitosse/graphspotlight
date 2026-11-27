import Graph from 'graphology'
import Sigma from 'sigma'

import { rgba } from './colors'
import {
  afterTwoAnimationFrames,
  measureViewportChange,
  recordViewportChange,
  runAdoptionPage,
  timed,
  type Measurements
} from './common'
import { edgeStyle, nodeStyle, type AdoptionGraph } from './fixture'

runAdoptionPage(
  {
    name: 'sigma',
    version: 'sigma 4.0.6 + graphology 0.26.0',
    renderer: 'WebGL2 (headless Chromium: software rasterizer)',
    settings: [
      'renderLabels: false (fixture has no labels)',
      'graphology Graph({ type: "directed" })',
      'node size = Graphora radius, colors/opacity copied as rgba'
    ]
  },
  async (text, context) => {
    if (context.layout !== 'preset')
      throw new Error('Sigma comparison uses preset positions only.')
    const measurements: Measurements = {}
    const startedAt = performance.now()

    context.mark('parse')
    const [raw, parseMs] = timed(() => JSON.parse(text) as AdoptionGraph)
    measurements.parseMs = parseMs
    context.checkBudget()

    context.mark('normalize')
    const [serialized, convertMs] = timed(() => ({
      attributes: {},
      nodes: raw.nodes.map((node) => {
        const style = nodeStyle(node)
        return {
          key: String(node.id),
          attributes: {
            x: node.position!.x,
            // Sigma's y axis points up; Graphora and Cytoscape point down.
            y: -node.position!.y,
            size: style.radius,
            color: rgba(style.fill, style.opacity)
          }
        }
      }),
      edges: (raw.edges ?? []).map((edge) => {
        const style = edgeStyle(edge)
        return {
          key: String(edge.id),
          source: String(edge.source),
          target: String(edge.target),
          attributes: {
            size: style.strokeWidth,
            color: rgba(style.stroke, style.opacity)
          }
        }
      })
    }))
    measurements.convertMs = convertMs
    const [graph, importMs] = timed(() => {
      const created = new Graph({ type: 'directed' })
      created.import(serialized)
      return created
    })
    measurements.importMs = importMs
    context.checkBudget()

    context.mark('mount')
    const [renderer, mountMs] = timed(
      () =>
        new Sigma(graph, context.container, {
          settings: { renderLabels: false, stagePadding: 24 }
        })
    )
    measurements.mountMs = mountMs
    context.checkBudget()

    context.mark('first-draw')
    const firstDrawStartedAt = performance.now()
    await afterTwoAnimationFrames()
    measurements.firstDrawBoundaryMs = performance.now() - firstDrawStartedAt
    measurements.timeToFirstDrawMs = performance.now() - startedAt
    context.checkBudget()

    const camera = renderer.getCamera()
    const fitted = camera.getState()
    const width = context.container.clientWidth
    const height = context.container.clientHeight
    context.mark('pan')
    const panned = renderer.viewportToFramedGraph({
      x: width / 2 + 24,
      y: height / 2 - 16
    })
    const onRender = (callback: () => void): (() => void) => {
      renderer.on('afterRender', callback)
      return () => renderer.off('afterRender', callback)
    }
    recordViewportChange(
      measurements,
      'pan',
      await measureViewportChange(
        () => camera.setState({ x: panned.x, y: panned.y }),
        onRender,
        context
      )
    )
    camera.setState(fitted)
    await afterTwoAnimationFrames()
    context.mark('zoom')
    recordViewportChange(
      measurements,
      'zoom',
      await measureViewportChange(
        () => camera.setState({ ratio: fitted.ratio / 1.12 }),
        onRender,
        context
      )
    )
    camera.setState(fitted)
    await afterTwoAnimationFrames()

    return {
      measurements,
      unavailable: [
        {
          metric: 'pickHitMs',
          reason:
            'Sigma 4 picks through a private GPU readback (getHitAtPosition); no public synchronous point query.'
        },
        {
          metric: 'layoutTotalMs',
          reason: 'Layout is outside the cross-library comparison.'
        }
      ],
      dispose() {
        renderer.kill()
        graph.clear()
      }
    }
  }
)
