import {
  Graph,
  type GraphRef,
  type GraphRendererFactory
} from '@graphspotlight/react'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'

import type { Mount } from './page'

export const mountGraphSpotlight =
  (rendererFactory: GraphRendererFactory<unknown, unknown>): Mount =>
  ({ host, graph, camera }) =>
    new Promise((resolve, reject) => {
      const data = {
        nodes: graph.nodes.map((node) => ({
          id: node.id,
          position: { x: node.x, y: node.y },
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              fill: node.color,
              radius: node.radius,
              strokeWidth: 0
            }
          }
        })),
        edges: graph.edges.map((edge) => ({
          id: edge.id,
          source: edge.source,
          target: edge.target,
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              stroke: edge.color,
              strokeWidth: edge.width,
              arrow: { end: false }
            }
          }
        }))
      }
      const ready = (api: GraphRef): void => {
        const engine = api.getEngine()!
        const adapter = {
          getCamera: () => {
            const { center, zoom } = engine.getViewport()
            return { x: center.x, y: center.y, zoom }
          },
          setCamera: ({ x, y, zoom }: typeof camera) => {
            engine.setViewport({ center: { x, y }, zoom })
          },
          onRender: (callback: () => void) =>
            engine.onLifecycle('render:after', callback)
        }
        // `onReady` runs after the first synchronous draw.
        resolve(adapter)
      }
      createRoot(host).render(
        createElement(Graph, {
          graph: data,
          rendererFactory,
          defaultViewport: {
            center: { x: camera.x, y: camera.y },
            zoom: camera.zoom,
            // The default limits stop before the test's zoom range ends.
            minZoom: 0.001,
            maxZoom: 100
          },
          style: { width: '100%', height: '100%' },
          onReady: ready,
          onError: reject
        })
      )
    })
