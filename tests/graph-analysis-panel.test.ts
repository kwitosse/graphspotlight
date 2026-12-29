// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphAnalysis,
  attachGraphFilter,
  attachGraphHistory,
  attachGraphStylePicker,
  attachGraphTable,
  createGraphEngine,
  groupViewNodeId,
  type GraphAnalysisAnswer,
  type GraphAnalysisChange,
  type GraphAnalysisHandle,
  type GraphAnalysisOptions,
  type GraphAnalysisQuestion,
  type GraphAnalysisTexts,
  type GraphEngine
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'

interface Service {
  readonly team: string
}
const services: RawGraph<Service> = {
  nodes: [
    ['web', 'Shop'],
    ['cart', 'Shop'],
    ['pay', 'Money'],
    ['bank', 'Money'],
    ['old', 'Nobody']
  ].map(([id, team], index) => ({
    id: id!,
    label: id!.toUpperCase(),
    data: { team: team! },
    position: { x: index * 90, y: (index % 2) * 90 }
  })),
  edges: [
    { id: 'web-cart', source: 'web', target: 'cart' },
    { id: 'web-pay', source: 'web', target: 'pay' },
    { id: 'pay-bank', source: 'pay', target: 'bank' }
  ]
}

/** Counts neighbors, and remembers which nodes it got. */
const seen: string[] = []
const degree: GraphAnalysisQuestion = {
  id: 'connections',
  label: 'Links',
  question: 'Who has many links?',
  run(graph) {
    seen.push(graph.nodes.map(({ key }) => key).join(' '))
    return {
      nodeValues: graph.nodes.map(({ id, key }) => [
        id,
        graph.edges.filter(
          ({ sourceKey, targetKey }) => sourceKey === key || targetKey === key
        ).length
      ]),
      meaning: 'Edges at a node.',
      certainty: 'exact'
    }
  }
}
const teams: GraphAnalysisQuestion<Service> = {
  id: 'teams',
  label: 'Teams',
  question: 'Who works together?',
  run: async ({ nodes }) => ({
    nodeGroups: ['Shop', 'Money', 'Nobody'].map((name) => ({
      name,
      nodeIds: nodes
        .filter(({ data }) => data?.team === name)
        .map(({ id }) => id)
    })),
    meaning: 'Same team.',
    certainty: 'estimated',
    sampled: 3
  })
}
const lines: GraphAnalysisQuestion = {
  id: 'lines',
  label: 'Lines',
  question: 'Which edges matter?',
  run: ({ edges }) => ({
    edgeValues: edges.map(({ id }, index) => [id, index]),
    meaning: 'Later edges.',
    certainty: 'partial',
    formatValue: (value) => `${value} ms`
  })
}
let release: ((answer: GraphAnalysisAnswer) => void) | null = null
let aborted = 0
const slow: GraphAnalysisQuestion = {
  id: 'slow',
  label: 'Slow',
  question: 'What takes long?',
  run: (_graph, { signal }) =>
    new Promise((resolve, reject) => {
      release = resolve
      signal.addEventListener('abort', () => {
        aborted++
        reject(signal.reason as Error)
      })
    })
}
const questions = [degree, teams, lines, slow]

class Recorder extends CanvasGraphRenderer<Service> {
  last: RenderSnapshot<Service> | null = null
  override render(snapshot: RenderSnapshot<Service>): void {
    this.last = snapshot
  }
}
let renderer: Recorder
let engine: GraphEngine<Service>
let host: HTMLElement
let element: HTMLElement
let changes: GraphAnalysisChange[]
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'performance']
  })
  seen.length = aborted = 0
  release = null
  changes = []
  host = document.createElement('div')
  Object.defineProperties(host, {
    clientWidth: { value: 800 },
    clientHeight: { value: 600 }
  })
  element = document.createElement('div')
  document.body.append(host, element)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      new Proxy(
        {},
        {
          get: (_, key) =>
            key === 'measureText' ? () => ({ width: 9 }) : () => undefined,
          set: () => true
        }
      ) as never
  )
  renderer = new Recorder()
  engine = createGraphEngine({ graph: services, renderer })
  engine.mount(host)
})
afterEach(() => {
  engine.destroy()
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

const attach = (
  options: Partial<GraphAnalysisOptions<Service>> = {}
): GraphAnalysisHandle<Service> =>
  attachGraphAnalysis(element, engine, {
    questions,
    onAnswerChange: (change) => changes.push(change),
    ...options
  })
const settle = (milliseconds = 0) => vi.advanceTimersByTimeAsync(milliseconds)
const looks = () => {
  engine.render()
  const { nodes, edges } = renderer.last!
  return {
    fill: nodes.map(({ style }) => style.fill),
    radius: nodes.map(({ style }) => Math.round(style.radius)),
    width: edges.map(({ style }) => style.strokeWidth)
  }
}
const menu = () => element.querySelector('select')!
const pick = async (id: string) => {
  menu().value = id
  menu().dispatchEvent(new Event('change'))
  await settle()
}
const status = () => element.querySelector('[role="status"]')!.textContent
const rows = () =>
  [...element.querySelectorAll('li')].map((entry) =>
    [...entry.querySelectorAll('span')]
      .map(({ textContent }) => textContent)
      .join(' ')
  )
const press = (name: string) =>
  [...element.querySelectorAll<HTMLElement>('li button, div > button')]
    .filter((button) => !button.hasAttribute('aria-pressed'))
    .find((button) => button.textContent!.startsWith(name))!
    .click()

describe('attachGraphAnalysis', () => {
  it('answers with colors, sizes, a legend, a sentence and a list', async () => {
    const before = looks()
    const panel = attach()
    expect([...menu().options].map(({ text }) => text)).toEqual([
      'Ask about the graph …',
      'Who has many links?',
      'Who works together?',
      'Which edges matter?',
      'What takes long?'
    ])
    expect(status()).toBe('')
    expect(looks()).toEqual(before)

    await pick('connections')
    const after = looks()
    expect(new Set(after.fill).size).toBe(3)
    expect(after.radius[0]).toBeGreaterThan(after.radius[1]!)
    expect(status()).toBe('Edges at a node.Exact · All 5 nodes')
    expect(rows()).toEqual(['WEB 2', 'PAY 2', 'CART 1', 'BANK 1'])
    expect(element.querySelector('[aria-label="Color: Links"]')).not.toBeNull()
    // The colors say what the numbers mean, so the sizes need no legend.
    expect(element.querySelector('[aria-label="Size: Links"]')).toBeNull()
    expect(changes).toMatchObject([
      { questionId: 'connections', answer: { certainty: 'exact' } }
    ])
    expect(panel.getQuestion()).toBe('connections')

    await pick('')
    expect(looks()).toEqual(before)
    expect(status()).toBe('')
    expect(changes.at(-1)).toEqual({ questionId: null, answer: null })
  })

  it('shows groups, and leads to them', async () => {
    attach({ defaultQuestion: 'teams' })
    await settle()
    const { fill } = looks()
    expect(fill[0]).toBe(fill[1])
    expect(fill[2]).toBe(fill[3])
    expect(new Set(fill).size).toBe(3)
    expect(status()).toContain('Estimate from 3 nodes')
    expect(element.querySelector('summary')!.textContent).toBe('Largest groups')
    expect(rows()).toEqual(['Shop 2', 'Money 2'])
    press('Money')
    await settle(1000)
    expect(engine.getInteractionState().selectedNodeIds).toEqual([
      'pay',
      'bank'
    ])
  })

  it('shows numbers of edges, and leads to an edge', async () => {
    const onSelectionChange = vi.fn()
    attach({ onSelectionChange, defaultQuestion: 'lines' })
    await settle()
    const { width } = looks()
    expect(width[2]).toBeGreaterThan(width[0]!)
    expect(status()).toContain('Incomplete')
    expect(rows()).toEqual(['PAY → BANK 2 ms', 'WEB → PAY 1 ms'])
    press('PAY')
    expect(onSelectionChange).toHaveBeenCalledWith({
      selectedNodeIds: [],
      selectedEdgeIds: ['pay-bank']
    })
  })

  it('counts only what filters leave visible, and answers again', async () => {
    const filterElement = document.createElement('div')
    const filter = attachGraphFilter(filterElement, engine, {
      facets: [{ label: 'Team', nodeValue: ({ data }) => data?.team }]
    })
    filter.setHidden({ Team: ['Money'] })
    attach({ defaultQuestion: 'connections' })
    await settle()
    expect(seen).toEqual(['web cart old'])
    expect(status()).toContain('3 visible of 5 nodes')

    filter.setHidden({})
    engine.render()
    await settle(500)
    expect(seen).toEqual(['web cart old', 'web cart pay bank old'])
    expect(status()).toContain('All 5 nodes')
  })

  it('does not count faded nodes', async () => {
    const filter = attachGraphFilter(document.createElement('div'), engine, {
      others: 'fade',
      facets: [{ label: 'Team', nodeValue: ({ data }) => data?.team }]
    })
    filter.setHidden({ Team: ['Money'] })
    attach({ defaultQuestion: 'connections' })
    await settle()
    expect(seen).toEqual(['web cart old'])
  })

  it('keeps its answer when its own legend hides something', async () => {
    attach({ defaultQuestion: 'teams' })
    await settle()
    const shop = [...element.querySelectorAll('button')].find(
      (button) => button.textContent === 'Shop'
    )!
    shop.click()
    engine.render()
    expect(engine.viewSnapshot().nodes).toHaveLength(3)
    await settle(1000)
    expect(changes).toHaveLength(1)
    expect(status()).toContain('All 5 nodes')

    // The next question counts them, and shows them again.
    await pick('connections')
    expect(seen).toEqual(['web cart pay bank old'])
    expect(engine.viewSnapshot().nodes).toHaveLength(5)
  })

  it('follows new data, but not a move', async () => {
    attach({ defaultQuestion: 'connections' })
    await settle()
    engine.updateNodePosition('web', { x: 5, y: 5 })
    engine.render()
    await settle(1000)
    expect(seen).toHaveLength(1)
    engine.store.addEdge({ id: 'new', source: 'old', target: 'web' })
    engine.render()
    await settle(1000)
    expect(seen).toHaveLength(2)
    expect(rows()[0]).toBe('WEB 3')
  })

  it('works in the background, and can be stopped', async () => {
    const panel = attach({ defaultQuestion: 'connections' })
    await settle()
    const before = looks()
    await pick('slow')
    const stopButton = [...element.querySelectorAll('button')].find(
      ({ textContent }) => textContent === 'Stop'
    )!
    expect(stopButton.parentElement!.style.display).toBe('none')
    expect(rows()).toHaveLength(4)
    await settle(300)
    expect(stopButton.parentElement!.style.display).toBe('flex')
    // The list below the new question would be that of the old one.
    expect(rows()).toHaveLength(0)
    expect(panel.getQuestion()).toBe('slow')
    stopButton.click()
    await settle()
    expect(aborted).toBe(1)
    expect(status()).toBe('Stopped.')
    expect(panel.getQuestion()).toBe('connections')
    expect(menu().value).toBe('connections')
    expect(looks()).toEqual(before)

    // The same question again takes its time, and wins against an old one.
    await pick('slow')
    const first = release!
    await pick('teams')
    first({ nodeValues: [['web', 9]], meaning: 'Late.', certainty: 'exact' })
    await settle(300)
    expect(status()).toContain('Same team.')
  })

  it('asks before it repeats a long run', async () => {
    attach({ defaultQuestion: 'slow' })
    await settle(2000)
    const answer: GraphAnalysisAnswer = {
      nodeValues: [
        ['web', 1],
        ['pay', 5]
      ],
      meaning: 'It took long.',
      certainty: 'exact'
    }
    release!(answer)
    await settle(300)
    engine.store.removeNode('old')
    engine.render()
    await settle(1000)
    expect(status()).toContain('The graph has changed since then.')
    expect(changes).toHaveLength(1)
    press('Ask again')
    release!(answer)
    await settle()
    expect(changes).toHaveLength(2)
    expect(status()).toContain('All 4 nodes')
  })

  it('says when nothing stands out', async () => {
    const before = looks()
    attach({
      questions: [
        {
          ...degree,
          run: ({ nodes }) => ({
            nodeValues: nodes.map(({ id }) => [id, 1]),
            meaning: 'All one.',
            certainty: 'exact'
          })
        }
      ],
      defaultQuestion: 'connections'
    })
    await settle()
    expect(status()).toContain('nothing stands out')
    expect(looks()).toEqual(before)
  })

  it('reports a failure, and works afterwards', async () => {
    const onError = vi.fn()
    const failing = {
      ...lines,
      run: () => {
        throw new Error('No memory')
      }
    }
    attach({ questions: [degree, failing], onError })
    await pick('lines')
    expect(onError).toHaveBeenCalledWith(new Error('No memory'))
    expect(status()).toBe('The analysis failed.')
    expect(menu().value).toBe('')
    await pick('connections')
    expect(status()).toContain('Edges at a node.')
  })

  it('leaves the colors of a style picker, and is one of its fields', async () => {
    const own = document.createElement('div')
    const picker = attachGraphStylePicker(own, engine, {
      fields: [{ label: 'Team', nodeValue: ({ data }) => data?.team }],
      connections: true,
      defaultColorBy: 'Team'
    })
    const before = looks()
    const panel = attach({ defaultQuestion: 'connections' })
    await settle()
    expect(picker.getChoice()).toEqual({
      colorBy: 'Team',
      sizeBy: 'analysis:connections'
    })
    expect(looks().fill).toEqual(before.fill)
    expect(looks().radius).not.toEqual(before.radius)
    // Its legend is the one of the picker.
    expect(element.querySelector('[aria-label="Size: Links"]')).toBeNull()
    expect(own.querySelector('[aria-label="Size: Links"]')).not.toBeNull()

    // Groups need the colors, and give them back.
    await pick('teams')
    expect(picker.getChoice()).toEqual({
      colorBy: 'analysis:teams',
      sizeBy: null
    })
    picker.setChoice({ sizeBy: 'connections' })
    panel.ask(null)
    expect(picker.getChoice()).toEqual({
      colorBy: 'Team',
      sizeBy: 'connections'
    })
  })

  it('hands the legend over when a style picker comes or goes', async () => {
    attach({ defaultQuestion: 'connections' })
    await settle()
    const inside = () => element.querySelector('[aria-label="Color: Links"]')
    expect(inside()).not.toBeNull()
    const picker = attachGraphStylePicker(
      document.createElement('div'),
      engine,
      { fields: [] }
    )
    expect(inside()).toBeNull()
    expect(new Set(looks().fill).size).toBe(3)
    picker()
    expect(inside()).not.toBeNull()
    expect(new Set(looks().fill).size).toBe(3)
  })

  it('is a column of the table', async () => {
    const tableElement = document.createElement('div')
    document.body.append(tableElement)
    attachGraphTable(tableElement, engine)
    const headings = () =>
      [...tableElement.querySelectorAll('[role="columnheader"] button')].map(
        ({ textContent }) => textContent
      )
    expect(headings()).toEqual(['Name', 'Team'])
    const panel = attach({ defaultQuestion: 'connections' })
    await settle(300)
    expect(headings()).toEqual(['Name', 'Team', 'Links'])
    expect(
      tableElement.querySelector('[role="row"][aria-rowindex="2"]')!.textContent
    ).toBe('WEBShop2')
    panel.ask(null)
    await settle(300)
    expect(headings()).toEqual(['Name', 'Team'])
  })

  it('is a step of the history', async () => {
    const history = attachGraphHistory(document.createElement('div'), engine)
    const panel = attach()
    engine.render()
    await settle(500)
    await pick('connections')
    engine.render()
    await settle(500)
    await pick('teams')
    engine.render()
    await settle(500)
    await pick('')
    engine.render()
    await settle(500)
    expect(history.getState().steps.map(({ name }) => name)).toEqual([
      'Start',
      'Who has many links?',
      'Who works together?',
      'Closed the analysis'
    ])
    history.goTo(1)
    await settle(500)
    expect(panel.getQuestion()).toBe('connections')
    expect(status()).toContain('Edges at a node.')
    history.goTo(0)
    await settle(500)
    expect(panel.getQuestion()).toBeNull()
  })

  it('leads to the closed group around a node, or opens it', async () => {
    engine.setViewConfiguration([], {
      groups: [{ id: 'money', label: 'Money', nodeIds: ['pay', 'bank'] }],
      collapsedGroupIds: ['money']
    })
    attach({ defaultQuestion: 'connections', zoom: 2 })
    await settle()
    expect(seen).toEqual(['web cart pay bank old'])
    press('PAY')
    await settle(1000)
    expect(engine.getInteractionState().selectedNodeIds).toEqual([
      groupViewNodeId('money')
    ])
  })

  it('translates its texts, and checks the questions', async () => {
    const labels: GraphAnalysisTexts = {
      group: 'Analyse',
      choose: 'Frage stellen …',
      exact: 'Genau',
      scope: (counted, total) => `${counted} von ${total} Knoten`,
      top: (count) => `Die ersten ${count}`,
      color: 'Farbe'
    }
    const panel = attach({ defaultQuestion: 'connections' })
    await settle()
    panel.update({ questions, labels })
    expect(element.getAttribute('aria-label')).toBe('Analyse')
    expect(status()).toBe('Edges at a node.Genau · 5 von 5 Knoten')
    expect(element.querySelector('summary')!.textContent).toBe('Die ersten 4')
    expect(element.querySelector('[aria-label="Farbe: Links"]')).not.toBeNull()
    expect(seen).toHaveLength(1)

    expect(() => panel.update({ questions: [degree, degree] })).toThrow(
      '"connections" occurs twice'
    )
    panel.update({ questions: [teams] })
    expect(panel.getQuestion()).toBeNull()
    expect(() => attach()).toThrow('already has an analysis panel')
  })

  it('gives everything back', async () => {
    const before = looks()
    element.setAttribute('style', 'color: red;')
    const panel = attach({ defaultQuestion: 'connections' })
    await settle()
    panel()
    expect(element.childElementCount).toBe(0)
    expect(element.getAttribute('style')).toBe('color: red;')
    expect(looks()).toEqual(before)
    attach({ defaultQuestion: 'slow' })()
    expect(aborted).toBe(1)
  })
})
