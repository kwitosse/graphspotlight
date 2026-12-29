import {
  createConnectionsQuestion,
  createConnectorsQuestion,
  createCoreQuestion,
  createGroupsQuestion,
  createInfluenceQuestion,
  createLinksQuestion,
  createPartsQuestion,
  createWeakPointsQuestion
} from '@graphspotlight/analytics'
import {
  Graph,
  GraphAnalysis,
  GraphControls,
  GraphFilter,
  GraphHistory,
  GraphStylePicker,
  GraphTable,
  type GraphAnalysisChange,
  type GraphAnalysisProps,
  type GraphAnalysisQuestion,
  type GraphAnalysisRef,
  type GraphFilterFacet,
  type GraphRef,
  type GraphStyleField
} from '@graphspotlight/react'
import { createFjordTheme } from '@graphspotlight/renderer'
import { useRef, useState } from 'react'

interface Person {
  team: string
  years: number
}
interface Contact {
  /** Meetings in a month. */
  meetings: number
}

// An invented company: name, team, years at the company.
const people = `
Ada|Design|9
Ben|Design|2
Cleo|Design|4
Dina|Design|1
Emil|Design|6
Finn|Engineering|11
Gita|Engineering|3
Hugo|Engineering|5
Iris|Engineering|7
Jon|Engineering|1
Kaya|Engineering|2
Leo|Engineering|8
Mara|Sales|10
Nils|Sales|3
Olga|Sales|2
Paul|Sales|5
Rosa|Sales|1
Sven|Warehouse|12
Tara|Warehouse|4
Udo|Warehouse|6
Vera|Warehouse|2
Will|Office|15
Xenia|Kitchen|5
Yves|Kitchen|1`
// Who meets whom, and how often in a month.
const meetings = `
Ada-Ben 8, Ada-Cleo 6, Ada-Dina 5, Ada-Emil 7, Ben-Cleo 4, Dina-Emil 3
Finn-Gita 9, Finn-Hugo 7, Finn-Iris 8, Gita-Hugo 5, Hugo-Iris 6, Iris-Jon 4
Jon-Kaya 5, Kaya-Leo 6, Leo-Finn 3, Gita-Iris 4
Mara-Nils 7, Mara-Olga 5, Mara-Paul 6, Nils-Olga 3, Paul-Rosa 8
Sven-Tara 9, Sven-Udo 6, Tara-Vera 4, Udo-Vera 5
Ada-Will 4, Finn-Will 6, Mara-Will 5, Emil-Gita 1, Paul-Sven 2
Xenia-Yves 9`

const graph = {
  nodes: people
    .trim()
    .split('\n')
    .map((row) => {
      const [id, team, years] = row.split('|')
      return {
        id: id!,
        label: id!,
        data: { team: team!, years: Number(years) } satisfies Person
      }
    }),
  edges: [...meetings.matchAll(/(\w+)-(\w+) (\d+)/g)].map(
    ([, source, target, count]) => ({
      id: `${source}-${target}`,
      source: source!,
      target: target!,
      directed: false,
      data: { meetings: Number(count) } satisfies Contact
    })
  )
}
const facets: GraphFilterFacet<Person, Contact>[] = [
  { label: 'Team', nodeValue: ({ data }) => data?.team }
]

// Keep the list outside the component. Offer what your people need.
const questions = [
  createConnectionsQuestion(),
  createConnectorsQuestion(),
  createWeakPointsQuestion(),
  createLinksQuestion(),
  createGroupsQuestion(),
  createPartsQuestion(),
  createCoreQuestion(),
  createInfluenceQuestion()
]

/** All questions, with a filter and a way back. */
export function AskAboutCompany() {
  return (
    <Graph
      graph={graph}
      ariaLabel="Company"
      style={{ width: '100%', height: 620 }}
    >
      <GraphAnalysis questions={questions} defaultQuestion="connectors" />
      <GraphFilter facets={facets} />
      <GraphHistory position="bottom-right" />
      <GraphControls />
    </Graph>
  )
}

/** Any function can answer, also one that asks a server. */
const timeTogether: GraphAnalysisQuestion<Person, Contact> = {
  id: 'time',
  label: 'Treffen im Monat',
  question: 'Wer trifft sich am häufigsten?',
  run: ({ edges }) => ({
    edgeValues: edges.map(({ id, data }) => [id, data?.meetings ?? 0]),
    meaning: 'Die Zahl sagt, wie oft sich zwei Personen im Monat treffen.',
    certainty: 'exact',
    formatValue: (value) => `${value}×`
  })
}
const germanQuestions: GraphAnalysisQuestion<Person, Contact>[] = [
  createConnectorsQuestion({
    label: 'Verbindende',
    question: 'Wer verbindet die anderen?',
    meaning:
      'Die Zahl sagt, wie viele aller kürzesten Wege über eine Person führen.',
    // Fewer are faster and less exact.
    samples: 12
  }),
  createGroupsQuestion<Contact>({
    label: 'Gruppen',
    question: 'Wer gehört zusammen?',
    meaning: (groups) => `${groups} Gruppen treffen sich vor allem unter sich.`,
    groupName: (person) => `Um ${person}`,
    weight: ({ data }) => data?.meetings ?? 1
  }),
  timeTogether
]
const fields: GraphStyleField<Person, Contact>[] = [
  { id: 'team', label: 'Team', nodeValue: ({ data }) => data?.team },
  { id: 'years', label: 'Jahre dabei', nodeValue: ({ data }) => data?.years }
]
const teams = [...new Set(graph.nodes.map(({ data }) => data.team))].map(
  (team) => ({
    id: team,
    label: team,
    nodeIds: graph.nodes.flatMap(({ id, data }) =>
      data.team === team ? [id] : []
    )
  })
)
const closed = ['Warehouse']
const labels: GraphAnalysisProps['labels'] = {
  group: 'Auswertung',
  choose: 'Frage an den Graphen …',
  working: 'Rechnet …',
  stop: 'Abbrechen',
  stopped: 'Abgebrochen.',
  failed: 'Die Auswertung ist fehlgeschlagen.',
  scope: (counted, total) =>
    counted === total
      ? `alle ${total} Personen`
      : `${counted} sichtbare von ${total} Personen`,
  exact: 'Genau',
  estimated: (sampled) =>
    sampled ? `Geschätzt aus ${sampled} Personen` : 'Geschätzt',
  partial: () => 'Unvollständig',
  outdated: 'Der Graph hat sich seitdem geändert.',
  again: 'Neu fragen',
  equal: 'Alle haben dieselbe Zahl.',
  top: (count) => `Die ersten ${count}`,
  groups: 'Größte Gruppen',
  others: 'Andere',
  noValue: 'Ohne Wert',
  color: 'Farbe',
  from: 'Von',
  to: 'Bis'
}

/** With a style picker, a table and closed groups, next to the graph. */
export function AskInGerman() {
  const [view, setView] = useState<GraphRef<Person, Contact> | null>(null)
  const [change, setChange] = useState<GraphAnalysisChange | null>(null)
  const analysis = useRef<GraphAnalysisRef>(null)
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ width: 288 }}>
          <GraphAnalysis<Person, Contact>
            ref={analysis}
            view={view}
            questions={germanQuestions}
            defaultQuestion="connectors"
            labels={labels}
            openGroups
            zoom={1.2}
            onAnswerChange={setChange}
            className="analysis"
            style={{ marginBottom: 12 }}
          />
          <GraphStylePicker
            view={view}
            fields={fields}
            defaultColorBy="team"
            labels={{ group: 'Darstellung', color: 'Farbe', size: 'Größe' }}
          />
        </div>
        <Graph
          graph={graph}
          groups={teams}
          defaultCollapsedGroupIds={closed}
          onReady={setView}
          ariaLabel="Firma"
          style={{ flex: '1 1 360px', minWidth: 0, height: 560 }}
        />
      </div>
      <GraphTable view={view} style={{ height: 260, margin: '12px 0' }} />
      <button type="button" onClick={() => analysis.current?.ask('groups')}>
        Wer gehört zusammen?
      </button>{' '}
      <button type="button" onClick={() => analysis.current?.ask(null)}>
        Antwort wegnehmen
      </button>{' '}
      <output aria-label="Letzte Antwort">
        {change?.answer
          ? `${analysis.current?.getQuestion()}: ${change.answer.certainty}`
          : 'keine'}
      </output>
    </>
  )
}

const { theme } = createFjordTheme('dark')
/** The list starts closed on a narrow graph. */
export function AskOnPhone() {
  return (
    <Graph
      graph={graph}
      theme={theme}
      ariaLabel="Company on a phone"
      style={{ width: 360, maxWidth: '100%', height: 560 }}
    >
      <GraphAnalysis
        position="bottom-left"
        questions={questions}
        defaultQuestion="weak-points"
      />
    </Graph>
  )
}
