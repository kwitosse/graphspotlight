import {
  connectSharedValues,
  getSharedValue,
  mergeNeighbors,
  sharedValueNodeId,
  type SharedValue
} from '@graphspotlight/core'
import {
  bridgeHiddenNodes,
  createGraphEngine,
  startInitialLayout
} from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

interface Dish {
  readonly needs: readonly string[]
}

// Invented dishes and what they need.
const dishes = {
  nodes: Object.entries({
    'Tomato soup': ['Tomato', 'Onion', 'Basil'],
    'Pasta bake': ['Pasta', 'Tomato', 'Cheese'],
    'Onion tart': ['Onion', 'Cheese', 'Flour'],
    Focaccia: ['Flour', 'Basil', 'Salt'],
    'Green salad': ['Cucumber', 'Dill']
  }).map(([id, needs]) => ({ id, label: id, data: { needs } as Dish }))
}

/** A dish with several ingredients gets an edge to each of them. */
const withIngredients = connectSharedValues<Dish>(dishes, {
  id: 'ingredient',
  nodeValue: ({ data }) => data?.needs,
  minNodes: 2,
  node: (value: SharedValue, users) => ({
    label: `${value} (${users.length})`
  }),
  edge: () => ({ label: 'needs' })
})

/** The ingredients go back into the dishes that need them. */
const merged = mergeNeighbors(withIngredients, {
  nodes: (node) => getSharedValue(node) !== undefined,
  into: ({ data }) => data !== undefined,
  merge: ({ label }, neighbors) => ({
    label: `${label}: ${neighbors
      .filter(({ edges }) => edges.length > 0)
      .map(({ node }) => getSharedValue(node)!.value)
      .join(', ')}`
  })
})

export function mountDishes(host: HTMLElement) {
  const engine = createGraphEngine<Dish>({
    renderer: new CanvasGraphRenderer(),
    styleRules: {
      nodes: [
        {
          id: 'ingredients',
          when: (node) => getSharedValue(node) !== undefined,
          // An ingredient that many dishes need is larger.
          appearance: (node) => ({
            node: {
              fill: '#059669',
              radius: 5 + 3 * getSharedValue(node)!.count
            }
          })
        }
      ]
    }
  })
  engine.mount(host)
  const show = (graph: typeof withIngredients) => {
    engine.setViewProjection(undefined)
    engine.setViewFilters([])
    engine.loadGraph(graph)
    startInitialLayout(engine)
  }
  show(withIngredients)
  return {
    destroy: () => engine.destroy(),
    showIngredients: () => show(withIngredients),
    showDishes: () => show(dishes as typeof withIngredients),
    merge: () => show(merged),
    /** The ID of a value is known without searching for its node. */
    selectTomato: () =>
      engine.setInteractionState({
        selectedNodeIds: [sharedValueNodeId('ingredient', 'Tomato')]
      }),
    connectDishes() {
      show(withIngredients)
      engine.setViewFilters([
        {
          id: 'dishes',
          kind: 'node-filter',
          predicate: (node) => getSharedValue(node) === undefined
        }
      ])
      engine.setViewProjection(bridgeHiddenNodes())
    },
    names: () =>
      engine
        .viewSnapshot()
        .nodes.map(({ label }) => label)
        .join(', '),
    connections: () => engine.viewSnapshot().edges.length
  }
}
