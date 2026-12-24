import cytoscape from 'cytoscape'

import { nextFrame, type Mount } from './page'

export const mountCytoscape =
  (webgl: boolean): Mount =>
  ({ host, graph, camera }) =>
    new Promise((resolve) => {
      const width = host.clientWidth
      const height = host.clientHeight
      const toViewport = (value: typeof camera) => ({
        zoom: value.zoom,
        pan: {
          x: width / 2 - value.x * value.zoom,
          y: height / 2 - value.y * value.zoom
        }
      })
      const cy = cytoscape({
        container: host,
        elements: [
          ...graph.nodes.map((node) => ({
            group: 'nodes' as const,
            data: { id: node.id, size: node.radius * 2, color: node.color },
            position: { x: node.x, y: node.y }
          })),
          ...graph.edges.map((edge) => ({
            group: 'edges' as const,
            data: {
              id: edge.id,
              source: edge.source,
              target: edge.target,
              width: edge.width
            }
          }))
        ],
        layout: { name: 'preset', fit: false },
        ...toViewport(camera),
        style: [
          {
            selector: 'node',
            style: {
              width: 'data(size)',
              height: 'data(size)',
              'background-color': 'data(color)'
            }
          },
          {
            selector: 'edge',
            style: {
              width: 'data(width)',
              'line-color': 'rgb(100, 116, 139)',
              'line-opacity': 0.5,
              // The fast straight edge from the Cytoscape performance notes.
              'curve-style': 'haystack'
            }
          }
        ],
        // The renderer option is a preview and missing from the types.
        ...{ renderer: { name: 'canvas', webgl } }
      })
      const drawn = webgl
        ? // The WebGL preview draws in the next frame and sends no event.
          nextFrame()
        : new Promise((done) => cy.one('render', done))
      void drawn.then(() =>
        resolve({
          getCamera: () => {
            const { x, y } = cy.pan()
            const zoom = cy.zoom()
            return {
              x: (width / 2 - x) / zoom,
              y: (height / 2 - y) / zoom,
              zoom
            }
          },
          setCamera: (next) => void cy.viewport(toViewport(next)),
          onRender: (callback) => {
            if (webgl) return undefined
            cy.on('render', callback)
            return () => void cy.off('render', callback)
          }
        })
      )
    })
