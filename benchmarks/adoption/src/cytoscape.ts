import cytoscape from 'cytoscape'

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
    name: 'cytoscape',
    version: 'cytoscape 3.35.0',
    renderer: 'Canvas 2D',
    settings: [
      'curve-style: haystack (straight edges, Cytoscape performance guide)',
      'no labels; layout: preset; other renderer options default',
      'node width/height = 2 x Graphora radius, colors/opacity copied'
    ]
  },
  async (text, context) => {
    if (context.layout !== 'preset')
      throw new Error('Cytoscape comparison uses preset positions only.')
    const measurements: Measurements = {}
    const startedAt = performance.now()

    context.mark('parse')
    const [raw, parseMs] = timed(() => JSON.parse(text) as AdoptionGraph)
    measurements.parseMs = parseMs
    context.checkBudget()

    context.mark('normalize')
    const [elements, convertMs] = timed(() => [
      ...raw.nodes.map((node) => {
        const style = nodeStyle(node)
        return {
          group: 'nodes' as const,
          data: {
            id: String(node.id),
            size: style.radius * 2,
            color: rgba(style.fill, style.opacity)
          },
          position: { x: node.position!.x, y: node.position!.y }
        }
      }),
      ...(raw.edges ?? []).map((edge) => {
        const style = edgeStyle(edge)
        return {
          group: 'edges' as const,
          data: {
            id: String(edge.id),
            source: String(edge.source),
            target: String(edge.target),
            width: style.strokeWidth,
            color: rgba(style.stroke, style.opacity)
          }
        }
      })
    ])
    measurements.convertMs = convertMs
    context.checkBudget()

    context.mark('mount')
    const [cy, mountMs] = timed(() =>
      cytoscape({
        container: context.container,
        layout: { name: 'preset' },
        style: [
          {
            selector: 'node',
            style: {
              width: 'data(size)',
              height: 'data(size)',
              'background-color': 'data(color)',
              'border-width': 0
            }
          },
          {
            selector: 'edge',
            style: {
              width: 'data(width)',
              'line-color': 'data(color)',
              'curve-style': 'haystack'
            }
          }
        ]
      })
    )
    measurements.mountMs = mountMs
    context.mark('import')
    measurements.importMs = timed(() => cy.add(elements))[1]
    context.mark('fit')
    measurements.fitMs = timed(() => cy.fit(undefined, 24))[1]
    context.checkBudget()

    context.mark('first-draw')
    const firstDrawStartedAt = performance.now()
    await afterTwoAnimationFrames()
    measurements.firstDrawBoundaryMs = performance.now() - firstDrawStartedAt
    measurements.timeToFirstDrawMs = performance.now() - startedAt
    context.checkBudget()

    const fittedPan = { ...cy.pan() }
    const fittedZoom = cy.zoom()
    const width = context.container.clientWidth
    const height = context.container.clientHeight
    context.mark('pan')
    const onRender = (callback: () => void): (() => void) => {
      cy.on('render', callback)
      return () => cy.off('render', callback)
    }
    recordViewportChange(
      measurements,
      'pan',
      await measureViewportChange(
        () => cy.panBy({ x: -24, y: 16 }),
        onRender,
        context
      )
    )
    cy.viewport({ zoom: fittedZoom, pan: fittedPan })
    await afterTwoAnimationFrames()
    context.mark('zoom')
    recordViewportChange(
      measurements,
      'zoom',
      await measureViewportChange(
        () =>
          cy.zoom({
            level: fittedZoom * 1.12,
            renderedPosition: { x: width / 2, y: height / 2 }
          }),
        onRender,
        context
      )
    )
    cy.viewport({ zoom: fittedZoom, pan: fittedPan })
    await afterTwoAnimationFrames()

    return {
      measurements,
      unavailable: [
        {
          metric: 'pickHitMs',
          reason:
            'Cytoscape exposes point hit-testing only through its internal renderer (findNearestElement).'
        },
        {
          metric: 'layoutTotalMs',
          reason: 'Layout is outside the cross-library comparison.'
        }
      ],
      dispose() {
        cy.destroy()
      }
    }
  }
)
