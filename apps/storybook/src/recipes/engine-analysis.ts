import {
  createConnectionsQuestion,
  createPartsQuestion,
  createWeakPointsQuestion,
  type AnalysisAnswer,
  type AnalysisQuestion,
  type AnalysisQuestionTexts,
  type GroupQuestionOptions
} from '@graphspotlight/analytics'
import {
  attachGraphAnalysis,
  createGraphEngine,
  startInitialLayout,
  type GraphAnalysisAnswer,
  type GraphAnalysisHandle,
  type GraphAnalysisOptions,
  type GraphAnalysisQuestion,
  type GraphAnalysisTexts
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

// An invented water network. Each pipe joins two places.
const pipes = `
Spring-Tower, Tower-Mill, Tower-Market, Mill-Market, Market-Bridge
Bridge-Harbor, Bridge-School, Harbor-School, School-Farm, Old well-Orchard`

const partTexts: GroupQuestionOptions = {
  label: 'Networks',
  question: 'Does every place get water from the spring?',
  meaning: (networks) =>
    networks === 1
      ? 'Yes, all places are in one network.'
      : `No, there are ${networks} separate networks.`,
  groupName: (place) => `Network of ${place}`
}
const pointTexts: AnalysisQuestionTexts = {
  label: 'Places cut off',
  question: 'Which place must not fail?',
  meaning: 'The number says how many places lose their water without it.'
}
const places: AnalysisQuestion = createPartsQuestion(partTexts)

/** Counts for a while, to show the button that stops it. */
const slowly: GraphAnalysisQuestion = {
  id: 'slow',
  label: 'Letters',
  question: 'Which name is the longest? (takes a minute)',
  run: ({ nodes }, { signal }) =>
    new Promise<GraphAnalysisAnswer>((resolve, reject) => {
      const timer = setTimeout(
        () =>
          resolve({
            nodeValues: nodes.map(({ id }) => [id, String(id).length]),
            meaning: 'The number says how many letters a name has.',
            certainty: 'exact'
          }),
        60_000
      )
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(signal.reason)
      })
    })
}
/** What you could get from a server that gave up half way. */
const fromServer: AnalysisAnswer = {
  nodeValues: [
    ['Spring', 40],
    ['Tower', 38],
    ['Market', 21]
  ],
  meaning: 'The number says how many liters flow through a place each second.',
  certainty: 'partial',
  sampled: 3,
  formatValue: (liters) => `${liters} l`
}
const flow: AnalysisQuestion = {
  id: 'flow',
  label: 'Flow',
  question: 'Where does the most water flow?',
  run: async (_graph, options) => {
    options?.signal?.throwIfAborted()
    return fromServer
  }
}
const leaks: AnalysisQuestion = {
  id: 'leaks',
  label: 'Leaks',
  question: 'Which pipes lose the most water?',
  run: async (): Promise<AnalysisAnswer> => ({
    edgeValues: [
      ['Mill-Market', 9],
      ['School-Farm', 4]
    ],
    meaning: 'The number says how many liters a pipe loses each day.',
    certainty: 'exact'
  })
}
const districts: AnalysisQuestion = {
  id: 'districts',
  label: 'Districts',
  question: 'Who looks after which places?',
  run: async (): Promise<AnalysisAnswer> => ({
    nodeGroups: [
      { name: 'North crew', nodeIds: ['Spring', 'Tower', 'Mill', 'Market'] },
      { name: 'South crew', nodeIds: ['Bridge', 'Harbor', 'School', 'Farm'] }
    ],
    meaning: 'Each crew repairs the pipes of its places.',
    certainty: 'exact'
  })
}
/** Looks at the first places only, and says so. */
const guess: GraphAnalysisQuestion = {
  id: 'names',
  label: 'First letters',
  question: 'Which names start alike?',
  run: ({ nodes }): GraphAnalysisAnswer => {
    const some = nodes.slice(0, 6).map(({ id }) => String(id))
    return {
      nodeGroups: [
        { name: 'With M', nodeIds: some.filter((id) => id.startsWith('M')) },
        { name: 'With S', nodeIds: some.filter((id) => id.startsWith('S')) }
      ],
      meaning: 'Places of a group start with the same letter.',
      certainty: 'estimated',
      sampled: some.length
    }
  }
}
const german: GraphAnalysisTexts = {
  group: 'Auswertung',
  choose: 'Frage an das Netz …'
}

/** The panel behind the React component, for an app without React. */
export function mountWaterNetwork(
  surface: HTMLElement,
  element: HTMLElement,
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer()
  const edges = pipes.split(/[,\n]/).flatMap((pipe) => {
    const [source, target] = pipe.trim().split('-')
    return source && target
      ? [{ id: `${source}-${target}`, source, target, directed: false }]
      : []
  })
  const names = new Set(edges.flatMap(({ source, target }) => [source, target]))
  const engine = createGraphEngine({
    graph: { nodes: [...names].map((id) => ({ id, label: id })), edges },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    })
  })
  engine.mount(surface)
  startInitialLayout(engine)
  const input = attachGraphInput(surface, engine, renderer)

  const options: GraphAnalysisOptions = {
    questions: [
      createWeakPointsQuestion(pointTexts),
      places,
      createConnectionsQuestion(),
      flow,
      leaks,
      districts,
      guess,
      slowly
    ],
    // The app can apply the selection and the camera itself.
    onSelectionChange(selection) {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        ...selection
      })
      report(`Selected ${selection.selectedNodeIds.join(', ')}`)
    },
    onViewportChange: (viewport) => engine.setViewport(viewport),
    onAnswerChange: ({ questionId, answer }) =>
      report(answer ? `${questionId}: ${answer.meaning}` : 'No answer'),
    onError: (error) => report(String(error))
  }
  const analysis: GraphAnalysisHandle = attachGraphAnalysis(
    element,
    engine,
    options
  )
  analysis.ask('weak-points')
  return {
    ask: (question: string | null) => analysis.ask(question),
    current: () => analysis.getQuestion(),
    // The answer stays, because the questions keep their IDs.
    translate: () => analysis.update({ ...options, labels: german }),
    destroy() {
      analysis()
      input()
      engine.destroy()
    }
  }
}
