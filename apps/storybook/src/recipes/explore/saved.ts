import { snapshotToRawGraph, type RawGraph } from '@graphspotlight/core'
import type { GraphRef } from '@graphspotlight/react'

export interface Saved<Data> {
  graph: RawGraph<Data>
  camera: { zoom: number; center: { x: number; y: number } }
}
const key = 'my-exploration'

export function save<Data>(view: GraphRef<Data> | null) {
  const engine = view?.getEngine()
  if (!engine) return
  const { zoom, center } = engine.getViewport()
  const saved: Saved<Data> = {
    // The graph of the engine also knows where each node is.
    graph: snapshotToRawGraph(engine.snapshot()),
    camera: { zoom, center }
  }
  localStorage.setItem(key, JSON.stringify(saved))
}

export function readSaved<Data>(): Saved<Data> | null {
  return JSON.parse(localStorage.getItem(key) ?? 'null')
}
