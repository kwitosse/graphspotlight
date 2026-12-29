import {
  Graph,
  GraphControls,
  GraphToolbar,
  type GraphItem,
  type GraphMenuEntry,
  type GraphRef,
  type GraphStyleRules,
  type GraphToolbarProps
} from '@graphspotlight/react'
import { createFjordTheme } from '@graphspotlight/renderer'
import { useMemo, useState } from 'react'

interface Helper {
  shift?: Shift
  lead?: boolean
}
type Shift = 'Morning' | 'Evening'
type Pair = readonly [string, string]

// Invented helpers at a street party, and who works with whom.
const names = ['Amal', 'Bo', 'Carla', 'Dev', 'Elif', 'Finn', 'Gus', 'Hana']
const team: Record<string, Helper> = Object.fromEntries(
  names.map((name) => [name, {}])
)
const together: readonly Pair[] = [
  ['Amal', 'Bo'],
  ['Amal', 'Carla'],
  ['Bo', 'Carla'],
  ['Carla', 'Dev'],
  ['Dev', 'Elif'],
  ['Elif', 'Finn'],
  ['Elif', 'Gus'],
  ['Gus', 'Hana']
]
const colors: Record<Shift, string> = { Morning: '#c2410c', Evening: '#6d28d9' }
const shifts = Object.keys(colors) as Shift[]
const styleRules: GraphStyleRules<Helper> = {
  nodes: [
    {
      id: 'shift',
      when: ({ data }) => data?.shift !== undefined,
      appearance: ({ data }) => ({ node: { fill: colors[data!.shift!] } })
    }
  ]
}

// Path data from an icon set such as @mdi/js.
const bin =
  'M19 4h-3.5l-1-1h-5l-1 1H5v2h14M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12z'
const link =
  'M3.9 12A3.1 3.1 0 0 1 7 8.9h4V7H7a5 5 0 0 0 0 10h4v-1.9H7A3.1 3.1 0 0 1 3.9 12M8 13h8v-2H8zm9-6h-4v1.9h4a3.1 3.1 0 0 1 0 6.2h-4V17h4a5 5 0 0 0 0-10'

/** A component, for example of lucide-react. */
const Star = ({ filled }: { filled: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="2"
  >
    <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z" />
  </svg>
)

/** Your own content comes before the buttons. */
const count: GraphToolbarProps<Helper>['children'] = ({ length }) =>
  length > 1 && <strong style={{ padding: '0 6px' }}>{length} selected</strong>

const keyOf = ([a, b]: Pair) => [a, b].sort().join(' and ')

export function StreetParty() {
  const [helpers, setHelpers] = useState(team)
  const [pairs, setPairs] = useState(together)
  const [note, setNote] = useState('')
  const [chosen, setChosen] = useState(0)

  const graph = useMemo(
    () => ({
      nodes: Object.entries(helpers).map(([id, data]) => ({
        id,
        label: `${data.lead ? '★ ' : ''}${id}`,
        data
      })),
      edges: pairs.map((pair) => ({
        id: keyOf(pair),
        source: pair[0],
        target: pair[1]
      }))
    }),
    [helpers, pairs]
  )

  const change = (ids: string[], data: Helper) => {
    setHelpers((all) => ({
      ...all,
      ...Object.fromEntries(ids.map((id) => [id, { ...all[id], ...data }]))
    }))
    setNote(`${ids.join(', ')}: ${Object.values(data).join(', ')}`)
  }
  const remove = (ids: string[], edgeIds: string[]) => {
    setHelpers((all) =>
      Object.fromEntries(
        Object.entries(all).filter(([id]) => !ids.includes(id))
      )
    )
    setPairs((all) =>
      all.filter(
        (pair) =>
          !edgeIds.includes(keyOf(pair)) && !pair.some((id) => ids.includes(id))
      )
    )
    setNote(`Removed ${[...ids, ...edgeIds].join(', ')}`)
  }

  const buttons = (items: readonly GraphItem<Helper>[]): GraphMenuEntry[] => {
    const ids = items.flatMap((item) =>
      item.type === 'node' ? [String(item.node.id)] : []
    )
    const edgeIds = items.flatMap((item) =>
      item.type === 'edge' ? [String(item.edge.id)] : []
    )
    const lead = ids.length > 0 && ids.every((id) => helpers[id]?.lead)
    const isNew = (pair: Pair) =>
      !pairs.some((other) => keyOf(other) === keyOf(pair))
    const missing = ids
      .flatMap((a, index) => ids.slice(index + 1).map((b): Pair => [a, b]))
      .filter(isNew)
    return [
      ...(ids.length > 0
        ? ([
            {
              label: 'Shift',
              items: shifts.map((shift) => ({
                label: shift,
                checked: ids.every((id) => helpers[id]?.shift === shift),
                onSelect: () => change(ids, { shift })
              }))
            },
            {
              label: 'Team lead',
              icon: <Star filled={lead} />,
              shortcut: 'L',
              checked: lead,
              onSelect: () => change(ids, { lead: !lead })
            },
            {
              label: 'Connect',
              icon: link,
              disabled: missing.length === 0,
              description:
                missing.length > 0
                  ? undefined
                  : ids.length > 1
                    ? 'They already work together'
                    : 'Select two or more helpers',
              onSelect: () => {
                setPairs((all) => [...all, ...missing])
                setNote(`Connected ${ids.join(', ')}`)
              }
            },
            'separator'
          ] satisfies GraphMenuEntry[])
        : []),
      {
        label: 'Remove',
        icon: bin,
        shortcut: 'Delete',
        danger: true,
        onSelect: () => remove(ids, edgeIds)
      }
    ]
  }

  return (
    <>
      <Graph
        graph={graph}
        graphUpdatePolicy="preserve"
        styleRules={styleRules}
        interactive={{
          regionSelection: { activation: 'shift', shape: 'rectangle' }
        }}
        ariaLabel="Helpers at a street party"
        style={{ width: '100%', height: 460 }}
      >
        <GraphControls />
        <GraphToolbar
          items={buttons}
          onItemsChange={({ length }) => setChosen(length)}
        >
          {count}
        </GraphToolbar>
      </Graph>
      <output aria-label="Last change">{note}</output>{' '}
      <output aria-label="Selected">{chosen} selected</output>
    </>
  )
}

const { theme: dark } = createFjordTheme('dark')
const stage = {
  nodes: ['Bühne', 'Strom', 'Grill'].map((id) => ({ id, label: id })),
  edges: [
    { id: 'Kabel', source: 'Strom', target: 'Bühne' },
    { id: 'Verlängerung', source: 'Strom', target: 'Grill' }
  ]
}
const german: GraphToolbarProps = {
  side: 'bottom',
  labels: {
    toolbar: (items) => `Aktionen für ${items.length} Elemente`,
    back: 'Zurück',
    loading: 'Wird geladen …',
    failed: 'Nicht geladen',
    empty: 'Nichts zur Auswahl'
  }
}

/** The toolbar can also belong to items that nobody has selected. */
export function PartyStage() {
  const [open, setOpen] = useState(true)
  const [view, setView] = useState<GraphRef | null>(null)
  return (
    <div style={{ position: 'relative' }}>
      <Graph
        graph={stage}
        theme={dark}
        onReady={setView}
        ariaLabel="Aufbau"
        style={{ width: '100%', height: 320 }}
      />
      {/* Outside the graph, it needs its view and an element around both. */}
      <GraphToolbar
        {...german}
        view={view}
        className="stage-toolbar"
        nodeIds={open ? ['Bühne', 'Strom'] : []}
        edgeIds={open ? ['Kabel'] : []}
        items={() => [
          { label: 'Geprüft', onSelect: () => setOpen(false) },
          { label: 'Sperren', danger: true, onSelect: () => setOpen(false) }
        ]}
      />
    </div>
  )
}
