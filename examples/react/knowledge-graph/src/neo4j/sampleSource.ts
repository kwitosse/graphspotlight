import { sampleNodes, sampleRelationships } from '../data/sample'
import {
  NEIGHBOR_LIMIT,
  SEARCH_LIMIT,
  type KnowledgeRow,
  type KnowledgeSource
} from './source'
import type {
  DriverInteger,
  DriverNode,
  DriverRelationship
} from './driverTypes'

/** Answers from memory with the same shape of objects as the Neo4j driver. */
export function createSampleSource(delayMs = 250): KnowledgeSource {
  const toDriver = (properties: Record<string, string | number>) =>
    Object.fromEntries(
      Object.entries(properties).map(([key, value]) => [
        key,
        typeof value === 'number' ? integer(value) : value
      ])
    )
  const nodes = new Map<string, DriverNode>(
    sampleNodes.map(({ id, label, properties }) => [
      id,
      {
        elementId: `sample:node:${id}`,
        labels: [label],
        properties: toDriver(properties)
      }
    ])
  )
  const relationships = sampleRelationships.map(
    (item, index): DriverRelationship => ({
      elementId: `sample:relationship:${index}`,
      type: item.type,
      startNodeElementId: `sample:node:${item.from}`,
      endNodeElementId: `sample:node:${item.to}`,
      properties: toDriver(item.properties)
    })
  )
  const touching = (elementId: string) =>
    relationships.filter(
      (item) =>
        item.startNodeElementId === elementId ||
        item.endNodeElementId === elementId
    )
  const row = (
    node: DriverNode,
    links: DriverRelationship[] = []
  ): KnowledgeRow => ({
    node,
    relationships: links,
    degree: touching(node.elementId).length
  })
  const byDegree = (a: KnowledgeRow, b: KnowledgeRow) => b.degree - a.degree

  return {
    name: 'Sample data',
    async start(signal) {
      await wait(delayMs, signal)
      return [row(nodes.get('a17')!)]
    },
    async search(text, signal) {
      await wait(delayMs, signal)
      const needle = text.toLowerCase()
      return [...nodes.values()]
        .filter(({ properties }) =>
          String(properties.name ?? properties.title)
            .toLowerCase()
            .includes(needle)
        )
        .map((node) => row(node))
        .sort(byDegree)
        .slice(0, SEARCH_LIMIT)
    },
    async neighbors(elementId, signal) {
      await wait(delayMs, signal)
      const links = Map.groupBy(touching(elementId), (item) =>
        item.startNodeElementId === elementId
          ? item.endNodeElementId
          : item.startNodeElementId
      )
      return [...nodes.values()]
        .filter((node) => links.has(node.elementId))
        .map((node) => row(node, links.get(node.elementId)))
        .sort(byDegree)
        .slice(0, NEIGHBOR_LIMIT)
    }
  }
}

/** Stands in for the driver's Integer class. */
function integer(value: number): DriverInteger {
  return { inSafeRange: () => true, toNumber: () => value }
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(signal.reason)
    })
  })
}
