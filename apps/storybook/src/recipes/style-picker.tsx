import {
  Graph,
  GraphControls,
  GraphStylePicker,
  type GraphRef,
  type GraphStyleChoice,
  type GraphStyleField,
  type GraphStylePickerProps
} from '@graphspotlight/react'
import { createFjordTheme } from '@graphspotlight/renderer'
import { useState } from 'react'

interface Paper {
  field: string
  year: number
  citations: number
}
interface Reference {
  weight: number
}

// Invented papers: title, field, year, citations.
const papers = `
Deep nets|Learning|2012|9400
Attention|Learning|2017|8800
Dropout|Learning|2014|5200
Small models|Learning|2023|310
Word vectors|Language|2013|6100
Translation|Language|2015|4300
Summaries|Language|2019|920
Chat agents|Language|2022|2100
Object boxes|Vision|2015|7200
Segments|Vision|2016|3900
Depth maps|Vision|2020|640
Robot hands|Robotics|2018|760
Walking|Robotics|2021|280
Path plans|Robotics|2011|1500
Folding|Biology|2021|3600
Gene maps|Biology|2010|2700`

const nodes = papers
  .trim()
  .split('\n')
  .map((row) => {
    const [id, field, year, citations] = row.split('|')
    return {
      id: id!,
      label: id!,
      data: {
        field: field!,
        year: Number(year),
        citations: Number(citations)
      } satisfies Paper
    }
  })
// A paper refers to older ones.
const graph = {
  nodes,
  edges: nodes.flatMap((paper, index) =>
    nodes
      .filter(({ data }) => data.year < paper.data.year)
      .filter((_, other) => (index * 5 + other * 3) % 7 < 2)
      .map((older) => ({
        id: `${paper.id}-${older.id}`,
        source: paper.id,
        target: older.id,
        data: {
          weight: 1 + ((index + older.data.year) % 9)
        } satisfies Reference
      }))
  )
}

// Keep the list outside the component.
const fields: GraphStyleField<Paper, Reference>[] = [
  { label: 'Field', nodeValue: ({ data }) => data?.field },
  {
    label: 'Year',
    nodeValue: ({ data }) => data?.year,
    // Without a thousands separator.
    formatValue: (value) => (value === null ? 'Unknown' : String(value))
  },
  {
    label: 'Citations',
    nodeValue: ({ data }) => data?.citations,
    transform: 'log'
  },
  { label: 'Strength of the link', edgeValue: ({ data }) => data?.weight }
]

export function PaperMap() {
  return (
    <Graph
      graph={graph}
      ariaLabel="Papers"
      style={{ width: '100%', height: 600 }}
    >
      <GraphStylePicker
        position="top-right"
        fields={fields}
        connections
        defaultColorBy="Field"
        defaultSizeBy="Citations"
      />
      <GraphControls />
    </Graph>
  )
}

const { theme } = createFjordTheme('dark')
/** Next to a dark graph, with own colors and German texts. */
export function PaperMapInGerman() {
  const [view, setView] = useState<GraphRef<Paper, Reference> | null>(null)
  const [choice, setChoice] = useState<GraphStyleChoice>({
    colorBy: 'year',
    sizeBy: null
  })
  const picker: GraphStylePickerProps<Paper, Reference> = {
    // Only outside the graph. Inside, use `position` for the corner.
    view,
    className: 'appearance',
    style: { width: 200 },
    fields: germanFields,
    connections: true,
    defaultColorBy: 'year',
    colors: ['#2dd4bf', '#fbbf24', '#a78bfa', '#fb7185', '#60a5fa'],
    gradient: ['#c2620a', '#fef3c7'],
    labels: {
      group: 'Darstellung',
      color: 'Farbe',
      size: 'Größe',
      none: 'Keine',
      connections: 'Verbindungen',
      from: 'Von',
      to: 'Bis'
    },
    onChoiceChange: setChoice
  }
  return (
    <>
      <div style={{ display: 'flex', gap: 16 }}>
        <Graph
          graph={graph}
          onReady={setView}
          theme={theme}
          ariaLabel="Artikel"
          style={{ flex: 1, minWidth: 0, height: 420 }}
        />
        <GraphStylePicker {...picker} />
      </div>
      <output>
        Farbe: {choice.colorBy ?? 'keine'}, Größe: {choice.sizeBy ?? 'keine'}
      </output>
    </>
  )
}
const germanFields: GraphStyleField<Paper, Reference>[] = [
  { id: 'field', label: 'Fach', nodeValue: ({ data }) => data?.field },
  {
    id: 'year',
    label: 'Jahr',
    nodeValue: ({ data }) => data?.year,
    formatValue: String
  }
]
