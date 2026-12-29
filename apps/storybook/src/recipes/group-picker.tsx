import {
  getGroupMenuItems,
  Graph,
  GraphContextMenu,
  GraphControls,
  GraphGroupPicker,
  GraphHistory,
  GraphPanel,
  GraphSearch,
  GraphStylePicker,
  type GraphGroupField,
  type GraphGroupingChoice,
  type GraphGroupMenuTexts,
  type GraphGroupPickerProps,
  type GraphRef
} from '@graphspotlight/react'
import { useState } from 'react'

interface Person {
  team: string
  city: string
}

// An invented company: name, team, city, works with.
const people = `
Ada|Design|Oslo|Ben,Cleo
Ben|Design|Oslo|Cleo,Emil
Cleo|Design|Rome|Dina
Dina|Design|Rome|Hugo
Emil|Product|Oslo|Finn,Gina
Finn|Product|Rome|Gina,Lena
Gina|Product|Rome|Hugo
Hugo|Product|Oslo|Ivy
Ivy|Engineering|Oslo|Jon,Kira,Mats
Jon|Engineering|Oslo|Kira
Kira|Engineering|Lyon|Lena,Mats
Lena|Engineering|Lyon|Mats
Mats|Engineering|Rome|Nora
Nora|Support|Lyon|Otto,Pia
Otto|Support|Lyon|Pia
Pia|Support|Oslo|Ada`

const rows = people
  .trim()
  .split('\n')
  .map((row) => row.split('|') as [string, string, string, string])
const graph = {
  nodes: rows.map(([id, team, city]) => ({
    id,
    label: id,
    data: { team, city } satisfies Person
  })),
  edges: rows.flatMap(([source, , , others]) =>
    others
      .split(',')
      .map((target) => ({ id: `${source}-${target}`, source, target }))
  )
}

// Keep the list outside the component. The style picker takes the same one.
const fields: GraphGroupField<Person>[] = [
  { label: 'Team', nodeValue: ({ data }) => data?.team },
  { label: 'City', nodeValue: ({ data }) => data?.city }
]
const selectRegions = { regionSelection: {} }

export function CompanyInGroups() {
  return (
    <Graph
      graph={graph}
      interactive={selectRegions}
      ariaLabel="Company"
      style={{ width: '100%', height: 620 }}
    >
      <GraphPanel
        position="top-left"
        style={{ display: 'grid', gap: 8, justifyItems: 'start' }}
      >
        <GraphSearch position="static" openGroups />
        <GraphHistory position="static" />
        <GraphGroupPicker position="static" fields={fields} />
      </GraphPanel>
      <GraphStylePicker
        position="bottom-right"
        fields={fields}
        defaultColorBy="Team"
      />
      <GraphContextMenu
        items={(target, engine) => getGroupMenuItems(engine, target)}
      />
      <GraphControls />
    </Graph>
  )
}

const menuTexts: GraphGroupMenuTexts = {
  groupSelected: (count) => `${count} gruppieren`,
  rename: (name) => `${name} umbenennen`,
  ungroup: (name) => `${name} auflösen`,
  newGroup: (count) => `Gruppe ${count}`,
  name: 'Name der Gruppe'
}
const germanFields: GraphGroupField<Person>[] = [
  { id: 'team', label: 'Team', nodeValue: ({ data }) => data?.team },
  {
    id: 'city',
    label: 'Stadt',
    nodeValue: ({ data }) => data?.city,
    formatValue: (value) => `Büro ${value}`
  }
]
const KEY = 'company-groups'

/** Next to the graph, in German. The browser remembers the choice. */
export function CompanyInGerman() {
  const [view, setView] = useState<GraphRef<Person> | null>(null)
  const [stored] = useState(() => {
    const text = localStorage.getItem(KEY)
    return text
      ? (JSON.parse(text) as GraphGroupingChoice)
      : { groupBy: ['city'] }
  })
  const picker: GraphGroupPickerProps<Person> = {
    // Only outside the graph. Inside, use `position` for the corner.
    view,
    className: 'groups',
    style: { width: 220 },
    fields: germanFields,
    defaultGrouping: stored,
    labels: {
      group: 'Gruppen',
      groupBy: 'Gruppieren',
      thenBy: 'Dann nach',
      none: 'Nicht',
      openAll: 'Alle öffnen',
      closeAll: 'Alle schließen',
      ownGroups: (count) => `${count} eigene`,
      ungroup: 'Auflösen',
      result: (count, closed) => `${count} Gruppen, ${closed} geschlossen`
    },
    onGroupingChange: (grouping) =>
      localStorage.setItem(KEY, JSON.stringify(grouping))
  }
  return (
    <div style={{ display: 'flex', gap: 16 }}>
      <Graph
        graph={graph}
        onReady={setView}
        ariaLabel="Firma"
        style={{ flex: 1, minWidth: 0, height: 460 }}
      >
        <GraphContextMenu
          items={(target, engine) =>
            getGroupMenuItems(engine, target, menuTexts)
          }
        />
      </Graph>
      <GraphGroupPicker {...picker} />
    </div>
  )
}
