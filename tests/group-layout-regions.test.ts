import { createGraphEngine } from '@graphspotlight/engine'
import { describe, expect, it } from 'vitest'
import {
  graph,
  groupScene,
  makeLayout
} from '../examples/vanilla/group-layout-regions/src/scene.js'

describe('example region placement through the Engine layout entry point', () => {
  for (const mode of ['force', 'hierarchical'] as const) {
    it(`rejects an oversized body during ${mode} placement before publishing positions`, async () => {
      const engine = createGraphEngine({
        graph: {
          ...graph,
          nodes: (graph.nodes ?? []).map((node) => ({
            ...node,
            position: { x: 10, y: 20 },
            ...(node.id === 'storage-4'
              ? {
                  attributes: {
                    'graphora:nodeSize': { width: 1000, height: 40 }
                  }
                }
              : {})
          }))
        }
      })
      const scene = groupScene(false)
      engine.setViewGroups({ groups: scene.groups })
      const source = engine.snapshot()
      try {
        await expect(
          engine.startLayout(makeLayout(mode, scene, true), {
            measureNodes: {}
          }).finished
        ).rejects.toThrow('The layout exceeds the region for Storage.')
        expect(engine.snapshot()).toStrictEqual(source)
      } finally {
        engine.destroy()
      }
    })
  }
})
